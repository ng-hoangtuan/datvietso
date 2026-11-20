const express = require('express');
const { ObjectId } = require('mongodb');
const {
  ensureSeedPermissions,
  getUserEffectivePermissions,
  checkUserPermission,
  updateUserPermissions,
  DEFAULT_PERMISSIONS,
  DEFAULT_ROLES,
} = require('../services/permission');
const { requireAuth } = require('../middleware/auth');

module.exports = function permissionRoutes(db, io) {
  const router = express.Router();
  const usersColl = db.collection('users');
  const userPermColl = db.collection('userPermissions');
  const permColl = db.collection('permissions');
  const roleColl = db.collection('roles');

  // Khởi tạo seed ban đầu
  ensureSeedPermissions(db).catch(err => {
    console.error('[Permission] Lỗi seed quyền mặc định:', err.message);
  });

  // Middleware kiểm tra quyền IAM
  const requireIAMView = async (req, res, next) => {
    try {
      const u = req.user;
      if (!u) return res.status(401).json({ error: 'Chưa đăng nhập' });
      if (['SUPER_ADMIN', 'ADMIN'].includes(u.role)) return next();

      const hasView = await checkUserPermission(db, u.id, 'iam.view');
      if (!hasView) {
        return res.status(403).json({ error: 'Bạn không có quyền xem thông tin phân quyền (iam.view)' });
      }
      next();
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  };

  const requireIAMEdit = async (req, res, next) => {
    try {
      const u = req.user;
      if (!u) return res.status(401).json({ error: 'Chưa đăng nhập' });
      if (['SUPER_ADMIN', 'ADMIN'].includes(u.role)) return next();

      const hasEdit = await checkUserPermission(db, u.id, 'iam.edit');
      if (!hasEdit) {
        return res.status(403).json({ error: 'Bạn không có quyền điều chỉnh phân quyền nhân sự (iam.edit)' });
      }
      next();
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  };

  /**
   * 1. GET /api/permissions/my-permissions
   * Lấy quyền & phạm vi dữ liệu của tài khoản hiện tại
   */
  router.get('/my-permissions', requireAuth(db), async (req, res) => {
    try {
      const permInfo = await getUserEffectivePermissions(db, req.user.id);
      res.json({
        userId: req.user.id,
        role: req.user.role,
        roleTemplate: permInfo.roleTemplate,
        permissions: permInfo.permissions,
        dataScope: permInfo.dataScope,
        isSuperAdmin: permInfo.isSuperAdmin,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * 2. GET /api/permissions/matrix
   * Lấy danh mục quyền, vai trò mẫu và danh sách nhân sự
   */
  router.get('/matrix', requireAuth(db), requireIAMView, async (req, res) => {
    try {
      const permissions = await permColl.find({}).sort({ order: 1 }).toArray();
      const roles = await roleColl.find({}).toArray();

      // Danh sách nhân viên trong công ty
      const users = await usersColl
        .find({ status: { $ne: 'SUSPENDED' }, userType: { $ne: 'CUSTOMER' } })
        .project({
          fullName: 1,
          username: 1,
          email: 1,
          role: 1,
          avatar: 1,
          tags: 1,
          dataScope: 1,
          permissions: 1,
          roleTemplate: 1,
          employee: 1,
          status: 1,
        })
        .sort({ 'employee.employeeCode': 1, fullName: 1 })
        .toArray();

      // Nhóm permissions theo Module
      const modules = ['QLTS', 'LICENSE', 'CRM', 'CHAT', 'IAM'];
      const byModule = {};
      for (const m of modules) {
        byModule[m] = permissions.filter(p => p.module === m);
      }

      const formattedUsers = users.map(u => ({
        id: u._id.toString(),
        employeeCode: u.employee ? u.employee.employeeCode : (u.username || '—'),
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        department: u.employee && u.employee.department ? u.employee.department.name : (u.department || '—'),
        position: u.employee && u.employee.position ? u.employee.position.title : 'Nhân viên',
        avatar: u.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(u.fullName)}`,
        tags: u.tags || [],
        dataScope: u.dataScope || (u.role === 'SUPER_ADMIN' || u.role === 'ADMIN' ? 'ALL' : 'ASSIGNED'),
        permissions: u.permissions || (u.role === 'SUPER_ADMIN' ? DEFAULT_PERMISSIONS.map(p => p.code) : []),
        roleTemplate: u.roleTemplate || null,
        isSuperAdmin: u.role === 'SUPER_ADMIN',
      }));

      res.json({
        modules,
        byModule,
        permissions,
        roles,
        users: formattedUsers,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * 3. GET /api/permissions/user/:id
   * Chi tiết quyền và lịch sử thay đổi quyền của một user
   */
  router.get('/user/:id', requireAuth(db), requireIAMView, async (req, res) => {
    try {
      const targetId = req.params.id;
      if (!ObjectId.isValid(targetId)) {
        return res.status(400).json({ error: 'ID nhân sự không hợp lệ' });
      }

      const user = await usersColl.findOne({ _id: new ObjectId(targetId) });
      if (!user) return res.status(404).json({ error: 'Không tìm thấy người dùng' });

      const permInfo = await getUserEffectivePermissions(db, targetId);
      const permDoc = await userPermColl.findOne({ userId: new ObjectId(targetId) });

      res.json({
        userId: targetId,
        fullName: user.fullName,
        role: user.role,
        roleTemplate: permInfo.roleTemplate,
        dataScope: permInfo.dataScope,
        permissions: permInfo.permissions,
        isSuperAdmin: permInfo.isSuperAdmin,
        history: permDoc && permDoc.history ? permDoc.history : [],
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  /**
   * 4. POST /api/permissions/user/:id
   * Cập nhật quyền và Data Scope cho nhân sự
   */
  router.post('/user/:id', requireAuth(db), requireIAMEdit, async (req, res) => {
    try {
      const targetId = req.params.id;
      const { permissions, dataScope, roleTemplate, note } = req.body;

      const result = await updateUserPermissions(
        db,
        io,
        targetId,
        {
          permissions,
          dataScope,
          roleTemplate,
          note,
        },
        req.user
      );

      res.json(result);
    } catch (err) {
      console.error('[Permission] Lỗi cập nhật quyền:', err.message);
      res.status(400).json({ error: err.message });
    }
  });

  /**
   * 5. POST /api/permissions/apply-role
   * Áp dụng role template cho danh sách user
   */
  router.post('/apply-role', requireAuth(db), requireIAMEdit, async (req, res) => {
    try {
      const { userIds, roleCode } = req.body;
      if (!Array.isArray(userIds) || userIds.length === 0) {
        return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 tài khoản' });
      }

      const role = await roleColl.findOne({ code: roleCode });
      if (!role) {
        return res.status(400).json({ error: `Không tìm thấy nhóm quyền mẫu "${roleCode}"` });
      }

      const results = [];
      for (const uid of userIds) {
        try {
          const r = await updateUserPermissions(
            db,
            io,
            uid,
            {
              permissions: role.permissionCodes,
              dataScope: role.defaultDataScope,
              roleTemplate: role.code,
              note: `Áp dụng mẫu vai trò ${role.name}`,
            },
            req.user
          );
          results.push(r);
        } catch (e) {
          console.warn(`[Permission] Không thể áp dụng role cho ${uid}:`, e.message);
        }
      }

      res.json({
        success: true,
        message: `Đã áp dụng mẫu ${role.name} cho ${results.length}/${userIds.length} tài khoản`,
        results,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
};
