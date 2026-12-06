const { ObjectId } = require('mongodb');

/**
 * Phân hệ Phân quyền linh động (PBAC & Data Scope) — Docs/tham-khao/permission.md
 */

// Danh mục toàn bộ 15 quyền hành động nhỏ nhất trong hệ thống
const DEFAULT_PERMISSIONS = [
  // Module: QLTS
  {
    code: 'qlts.view',
    name: 'Xem danh sách tài sản',
    module: 'QLTS',
    description: 'Mở trang QLTS và xem thông tin cơ bản',
    order: 10,
  },
  {
    code: 'qlts.create',
    name: 'Thêm mới tài sản',
    module: 'QLTS',
    description: 'Nhập tài sản/thiết bị/gói bản quyền mới vào hệ thống',
    order: 20,
  },
  {
    code: 'qlts.update',
    name: 'Chỉnh sửa tài sản',
    module: 'QLTS',
    description: 'Sửa thông tin cấu hình, trạng thái tài sản',
    order: 30,
  },
  {
    code: 'qlts.delete',
    name: 'Xóa tài sản',
    module: 'QLTS',
    description: 'Xóa bản ghi tài sản (ưu tiên xóa mềm - soft delete)',
    order: 40,
  },

  // Module: Pool Key & License
  {
    code: 'pool.view',
    name: 'Xem kho Key',
    module: 'LICENSE',
    description: 'Xem số lượng và tình trạng Key trong Pool',
    order: 50,
  },
  {
    code: 'pool.manage',
    name: 'Quản lý kho Key',
    module: 'LICENSE',
    description: 'Nhập Key mới vào Pool, thu hồi Key về Pool',
    order: 60,
  },
  {
    code: 'license.assign_staff',
    name: 'Điều phối nhân sự xử lý',
    module: 'LICENSE',
    description: 'Chọn IT Member phụ trách khách hàng (IT Lead / Admin)',
    order: 70,
  },
  {
    code: 'license.allocate_key',
    name: 'Cấp Key từ Pool',
    module: 'LICENSE',
    description: 'Chọn Key trong Pool giao cho IT Member (Admin)',
    order: 80,
  },
  {
    code: 'license.execute',
    name: 'Đăng ký Key cho khách',
    module: 'LICENSE',
    description: 'Nhận Key được cấp và kích hoạt cho khách (IT Member)',
    order: 90,
  },
  {
    code: 'license.renew_revoke',
    name: 'Gia hạn / Thu hồi License',
    module: 'LICENSE',
    description: 'Thực hiện gia hạn hoặc thu hồi bản quyền của khách',
    order: 100,
  },

  // Module: CRM & Kanban
  {
    code: 'crm.view',
    name: 'Xem danh sách khách hàng',
    module: 'CRM',
    description: 'Truy cập module CRM và bảng Kanban của khách hàng',
    order: 110,
  },
  {
    code: 'crm.manage',
    name: 'Thêm / Sửa khách hàng',
    module: 'CRM',
    description: 'Tạo mới hoặc cập nhật hồ sơ khách hàng',
    order: 120,
  },

  // Module: Chat & Tag
  {
    code: 'chat.manage_tag',
    name: 'Quản lý Tag phòng ban',
    module: 'CHAT',
    description: 'Gắn/gỡ Tag phòng ban trên tài khoản nhân sự',
    order: 130,
  },

  // Module: Phân quyền (IAM)
  {
    code: 'iam.view',
    name: 'Xem Tab phân quyền',
    module: 'IAM',
    description: 'Xem nhân viên nào đang sở hữu quyền gì',
    order: 140,
  },
  {
    code: 'iam.edit',
    name: 'Cấp / Thu hồi quyền',
    module: 'IAM',
    description: 'Được phép thay đổi checkbox quyền của nhân sự khác',
    order: 150,
  },
];

// Các nhóm quyền mẫu (Template) áp dụng nhanh
const DEFAULT_ROLES = [
  {
    code: 'ADMIN',
    name: 'Quản trị viên (Admin)',
    description: 'Toàn quyền cấu hình, quản lý hệ thống, phê duyệt và cấp phát',
    defaultDataScope: 'ALL',
    permissionCodes: DEFAULT_PERMISSIONS.map(p => p.code),
  },
  {
    code: 'IT_LEAD',
    name: 'Trưởng nhóm IT (IT Lead)',
    description: 'Quản lý tài sản, điều phối nhân sự IT, quản lý tag phòng ban',
    defaultDataScope: 'DEPARTMENT',
    permissionCodes: [
      'qlts.view',
      'qlts.create',
      'qlts.update',
      'pool.view',
      'license.assign_staff',
      'license.allocate_key',
      'license.execute',
      'license.renew_revoke',
      'crm.view',
      'crm.manage',
      'chat.manage_tag',
      'iam.view',
    ],
  },
  {
    code: 'IT_MEMBER',
    name: 'Kỹ thuật viên IT (IT Member)',
    description: 'Kích hoạt key bản quyền cho khách hàng, xem việc được giao',
    defaultDataScope: 'ASSIGNED',
    permissionCodes: [
      'qlts.view',
      'pool.view',
      'license.execute',
      'crm.view',
    ],
  },
  {
    code: 'WAREHOUSE_STAFF',
    name: 'Nhân viên quản lý kho',
    description: 'Nhập xuất và bảo quản kho thiết bị, kho key license',
    defaultDataScope: 'DEPARTMENT',
    permissionCodes: [
      'qlts.view',
      'qlts.create',
      'qlts.update',
      'pool.view',
      'pool.manage',
    ],
  },
  {
    code: 'SALES_STAFF',
    name: 'Nhân viên kinh doanh',
    description: 'Xem khách hàng, tạo yêu cầu license và theo dõi hợp đồng',
    defaultDataScope: 'DEPARTMENT',
    permissionCodes: [
      'crm.view',
      'crm.manage',
      'pool.view',
      'qlts.view',
    ],
  },
];

// In-memory cache để phân giải quyền tức thì, không làm chậm request
const userPermCache = new Map();

/**
 * Áp dụng quy tắc ràng buộc phụ thuộc (Dependency Check) - Docs/tham-khao/permission.md 2.5
 * Khi tick Update/Delete/Manage -> tự động tick kèm View tương ứng
 */
function enforceDependencies(permissionCodes) {
  const set = new Set(permissionCodes || []);

  if (set.has('qlts.create') || set.has('qlts.update') || set.has('qlts.delete')) {
    set.add('qlts.view');
  }
  if (
    set.has('pool.manage')
    || set.has('license.assign_staff')
    || set.has('license.allocate_key')
    || set.has('license.execute')
    || set.has('license.renew_revoke')
  ) {
    set.add('pool.view');
  }
  if (set.has('crm.manage')) {
    set.add('crm.view');
  }
  if (set.has('iam.edit')) {
    set.add('iam.view');
  }

  return Array.from(set);
}

/**
 * Xóa cache phân quyền của 1 user hoặc toàn bộ
 */
function invalidatePermissionCache(userId = null) {
  if (userId) {
    userPermCache.delete(String(userId));
  } else {
    userPermCache.clear();
  }
}

/**
 * Seed dữ liệu quyền mẫu và vai trò mẫu vào MongoDB nếu chưa có
 */
async function ensureSeedPermissions(db) {
  const permColl = db.collection('permissions');
  const roleColl = db.collection('roles');

  for (const p of DEFAULT_PERMISSIONS) {
    await permColl.updateOne(
      { code: p.code },
      {
        $set: {
          name: p.name,
          module: p.module,
          description: p.description,
          order: p.order,
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );
  }

  for (const r of DEFAULT_ROLES) {
    await roleColl.updateOne(
      { code: r.code },
      {
        $set: {
          name: r.name,
          description: r.description,
          defaultDataScope: r.defaultDataScope,
          permissionCodes: r.permissionCodes,
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true }
    );
  }
}

/**
 * Lấy quyền và Data Scope hiện tại của một user (có dùng cache)
 */
async function getUserEffectivePermissions(db, userId) {
  if (!userId) {
    return { permissions: [], dataScope: 'ASSIGNED', role: 'EMPLOYEE' };
  }
  const uid = String(userId);

  if (userPermCache.has(uid)) {
    return userPermCache.get(uid);
  }

  const usersColl = db.collection('users');
  let user = null;
  if (ObjectId.isValid(uid)) {
    user = await usersColl.findOne({ _id: new ObjectId(uid) });
  } else {
    user = await usersColl.findOne({ username: uid });
  }

  if (!user) {
    return { permissions: [], dataScope: 'ASSIGNED', role: 'EMPLOYEE' };
  }

  // Super Admin luôn có toàn quyền và Data Scope ALL
  if (user.role === 'SUPER_ADMIN') {
    const allCodes = DEFAULT_PERMISSIONS.map(p => p.code);
    const result = {
      userId: user._id.toString(),
      role: user.role,
      roleTemplate: user.roleTemplate || 'ADMIN',
      permissions: allCodes,
      dataScope: 'ALL',
      isSuperAdmin: true,
    };
    userPermCache.set(uid, result);
    return result;
  }

  // Lấy từ bảng userPermissions hoặc trực tiếp trên user
  const userPermColl = db.collection('userPermissions');
  const userPermDoc = await userPermColl.findOne({ userId: user._id });

  let effectivePermissions = [];
  let effectiveScope = 'ASSIGNED';

  if (userPermDoc && Array.isArray(userPermDoc.permissionCodes) && userPermDoc.permissionCodes.length > 0) {
    effectivePermissions = userPermDoc.permissionCodes;
    effectiveScope = userPermDoc.dataScope || 'ASSIGNED';
  } else if (Array.isArray(user.permissions) && user.permissions.length > 0) {
    effectivePermissions = user.permissions;
    effectiveScope = user.dataScope || 'ASSIGNED';
  } else {
    // Nếu chưa cấu hình, fallback theo role mặc định
    let matchRole = DEFAULT_ROLES.find(r => r.code === user.role);
    if (!matchRole) {
      if (user.role === 'ADMIN') matchRole = DEFAULT_ROLES.find(r => r.code === 'ADMIN');
      else if (user.role === 'IT_LEAD' || user.role === 'DEPT_MANAGER') matchRole = DEFAULT_ROLES.find(r => r.code === 'IT_LEAD');
      else if (user.role === 'IT_MEMBER' || user.role === 'IT') matchRole = DEFAULT_ROLES.find(r => r.code === 'IT_MEMBER');
      else matchRole = DEFAULT_ROLES.find(r => r.code === 'SALES_STAFF');
    }

    if (matchRole) {
      effectivePermissions = matchRole.permissionCodes;
      effectiveScope = matchRole.defaultDataScope;
    }
  }

  const result = {
    userId: user._id.toString(),
    role: user.role,
    roleTemplate: user.roleTemplate || (userPermDoc ? userPermDoc.roleTemplate : null),
    permissions: enforceDependencies(effectivePermissions),
    dataScope: effectiveScope,
    isSuperAdmin: false,
  };

  userPermCache.set(uid, result);
  return result;
}

/**
 * Kiểm tra xem user có quyền nhất định không
 */
async function checkUserPermission(db, userId, permissionCode) {
  const { permissions, isSuperAdmin } = await getUserEffectivePermissions(db, userId);
  if (isSuperAdmin) return true;
  return permissions.includes(permissionCode);
}

/**
 * Cập nhật quyền và Data Scope cho user
 */
async function updateUserPermissions(db, io, targetUserId, payload, actor) {
  const usersColl = db.collection('users');
  const userPermColl = db.collection('userPermissions');

  const targetOid = new ObjectId(String(targetUserId));
  const targetUser = await usersColl.findOne({ _id: targetOid });
  if (!targetUser) {
    throw new Error('Không tìm thấy tài khoản nhân sự cần phân quyền');
  }

  let finalScope = payload.dataScope || 'ASSIGNED';
  let finalPermissions = enforceDependencies(payload.permissions || []);
  const roleTemplate = payload.roleTemplate || null;

  // Quy tắc bảo vệ tài khoản Super Admin (Docs/tham-khao/permission.md 2.5)
  if (targetUser.role === 'SUPER_ADMIN') {
    finalScope = 'ALL';
    if (!finalPermissions.includes('iam.edit')) {
      finalPermissions.push('iam.edit');
    }
    if (!finalPermissions.includes('iam.view')) {
      finalPermissions.push('iam.view');
    }
  }

  const now = new Date();
  const actorOid = actor && actor.id ? new ObjectId(String(actor.id)) : null;

  const historyEntry = {
    at: now,
    grantedBy: actorOid,
    grantedByName: actor ? (actor.name || actor.fullName) : 'Admin',
    changes: {
      dataScope: finalScope,
      roleTemplate,
      permissionsCount: finalPermissions.length,
      note: payload.note || 'Cập nhật phân quyền người dùng',
    },
  };

  // 1. Cập nhật collection userPermissions
  await userPermColl.updateOne(
    { userId: targetOid },
    {
      $set: {
        dataScope: finalScope,
        permissionCodes: finalPermissions,
        roleTemplate,
        grantedBy: actorOid,
        updatedAt: now,
      },
      $push: {
        history: {
          $each: [historyEntry],
          $slice: -50, // Lưu tối đa 50 lần thay đổi gần nhất
        },
      },
      $setOnInsert: {
        createdAt: now,
      },
    },
    { upsert: true }
  );

  // 2. Cập nhật snapshot trên user doc để query nhanh
  await usersColl.updateOne(
    { _id: targetOid },
    {
      $set: {
        dataScope: finalScope,
        permissions: finalPermissions,
        roleTemplate,
        updatedAt: now,
      },
    }
  );

  // 3. Cache Invalidation tức thì (Docs/tham-khao/permission.md 2.5)
  invalidatePermissionCache(targetUserId);

  // 4. Phát socket event tới client để frontend cập nhật quyền ngay mà không cần logout
  if (io) {
    io.emit(`permission:updated:${targetUserId}`, {
      userId: targetUserId,
      permissions: finalPermissions,
      dataScope: finalScope,
      roleTemplate,
      updatedAt: now,
    });
    io.emit('permission:changed', {
      userId: targetUserId,
      updatedBy: actor ? actor.name : 'Admin',
    });
  }

  return {
    success: true,
    userId: targetUserId,
    permissions: finalPermissions,
    dataScope: finalScope,
    roleTemplate,
  };
}

module.exports = {
  DEFAULT_PERMISSIONS,
  DEFAULT_ROLES,
  enforceDependencies,
  invalidatePermissionCache,
  ensureSeedPermissions,
  getUserEffectivePermissions,
  checkUserPermission,
  updateUserPermissions,
};
