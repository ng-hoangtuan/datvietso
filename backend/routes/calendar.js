const express = require('express');
const { ObjectId } = require('mongodb');

module.exports = function calendarRoutes(db, io) {
  const router = express.Router();
  const eventColl = db.collection('calendarEvents');
  const catColl = db.collection('calendarCategories');
  const userColl = db.collection('users');
  const licReqColl = db.collection('licenseRequests');
  const crmCustColl = db.collection('crmCustomers');
  const kanbanCardColl = db.collection('kanbanCards');

  // Lấy userId từ header Authorization
  function userIdFromRequest(req) {
    const header = req.headers.authorization;
    if (!header) return null;
    const parts = String(header).replace('Bearer ', '').split('_');
    const userId = parts[2];
    return userId && ObjectId.isValid(userId) ? userId : null;
  }

  // Auth middleware linh hoạt
  const auth = async (req, res, next) => {
    try {
      const userId = userIdFromRequest(req);
      if (userId && ObjectId.isValid(userId)) {
        const u = await userColl.findOne({ _id: new ObjectId(userId) });
        if (u) {
          req.user = { id: u._id, name: u.fullName, role: u.role, email: u.email || null };
          return next();
        }
      }
      // Không còn nhánh "rơi về SUPER_ADMIN nếu token rỗng". Nhánh đó biến mọi
      // request ẩn danh thành tài khoản quản trị cao nhất, giống lỗi ở
      // routes/crm.js (kiểm thử 04.10). Giao diện lịch đã gửi Bearer token qua
      // tokenHeader() trong stores/useCalendarStore.ts, nên không ai cần nó.
      //
      // Vẫn nhận thêm x-user-id / actorId / userId vì một vài chỗ gọi của hệ
      // thống dùng quy ước đó thay vì header Authorization.
      const altId = req.headers['x-user-id'] || req.query.actorId || req.query.userId
        || (req.body && (req.body.actorId || req.body.userId));
      if (altId && ObjectId.isValid(String(altId))) {
        const u2 = await userColl.findOne({ _id: new ObjectId(String(altId)) });
        if (u2) {
          req.user = { id: u2._id, name: u2.fullName, role: u2.role, email: u2.email || null };
          return next();
        }
      }

      return res.status(401).json({ error: 'Cần đăng nhập để thực hiện thao tác này' });
    } catch (err) {
      return next(err);
    }
  };

  const DEFAULT_CATEGORIES = [
    { name: 'Cuộc Họp Nội Bộ', color: '#7367F0', description: 'Họp giao ban, retrospective, sprint planning' },
    { name: 'Triển khai Bản quyền', color: '#00CFE8', description: 'Bàn giao key, kích hoạt license, hỗ trợ kỹ thuật khách hàng' },
    { name: 'Gặp gỡ Đối tác', color: '#28C76F', description: 'Demo giải pháp, thương thảo hợp đồng, chăm sóc đối tác' },
    { name: 'Hạn chót & Dự án', color: '#EA5455', description: 'Các mốc release, hạn gia hạn license, deadline trọng điểm' },
    { name: 'Sự Kiện & Đào tạo', color: '#FF9F43', description: 'Workshop, teambuilding, đào tạo nhân viên mới, ngày lễ' },
  ];

  // Tự động seed danh mục nếu chưa có
  async function ensureDefaultCategories() {
    try {
      const count = await catColl.countDocuments();
      if (count === 0) {
        const now = new Date();
        const docs = DEFAULT_CATEGORIES.map(c => ({
          ...c,
          createdAt: now,
          updatedAt: now,
        }));
        await catColl.insertMany(docs);
        console.log('[Calendar] Đã seed 5 danh mục lịch mặc định');
      }
    } catch (err) {
      console.error('[Calendar] Lỗi kiểm tra danh mục:', err.message);
    }
  }

  ensureDefaultCategories();

  // 1. Danh sách danh mục
  router.get('/categories', auth, async (req, res) => {
    try {
      await ensureDefaultCategories();
      const categories = await catColl.find({}).sort({ name: 1 }).toArray();
      res.json(categories);
    } catch (err) {
      console.error('[Calendar] Lỗi lấy danh mục:', err);
      res.status(500).json({ error: 'Không thể lấy danh mục lịch' });
    }
  });

  // 2. Thêm danh mục mới
  router.post('/categories', auth, async (req, res) => {
    try {
      const { name, color, description } = req.body;
      if (!name || !color) {
        return res.status(400).json({ error: 'Tên và màu danh mục là bắt buộc' });
      }
      const now = new Date();
      const newCat = {
        name: name.trim(),
        color: color.trim(),
        description: description ? description.trim() : null,
        createdAt: now,
        updatedAt: now,
      };
      const result = await catColl.insertOne(newCat);
      newCat._id = result.insertedId;
      res.status(201).json(newCat);
    } catch (err) {
      console.error('[Calendar] Lỗi tạo danh mục:', err);
      res.status(500).json({ error: 'Không thể tạo danh mục lịch' });
    }
  });

  // 3. Danh sách người dùng để mời tham dự (Attendees)
  router.get('/attendees', auth, async (req, res) => {
    try {
      const users = await userColl.find(
        { status: 'ACTIVE' },
        { projection: { fullName: 1, email: 1, avatar: 1, role: 1, tags: 1, employee: 1 } }
      ).sort({ fullName: 1 }).toArray();

      const formatted = users.map(u => ({
        _id: u._id.toString(),
        fullName: u.fullName || 'Chưa đặt tên',
        email: u.email || '',
        avatar: u.avatar || '',
        role: u.role || '',
        employeeCode: u.employee?.employeeCode || '',
      }));

      res.json(formatted);
    } catch (err) {
      console.error('[Calendar] Lỗi lấy danh sách nhân viên:', err);
      res.status(500).json({ error: 'Không thể lấy danh sách nhân viên' });
    }
  });

  // 4. Danh sách các đối tượng liên kết nghiệp vụ (License, CRM, Kanban) cho form
  router.get('/related-options', auth, async (req, res) => {
    try {
      const { type } = req.query;
      let items = [];

      if (type === 'LICENSE') {
        const rows = await licReqColl.find({}).sort({ createdAt: -1 }).limit(40).toArray();
        items = rows.map(r => ({
          _id: r._id.toString(),
          title: `[${r.code}] ${r.customerName || 'Khách hàng'} - ${r.productName || r.note || 'Yêu cầu Bản quyền'}`,
        }));
      } else if (type === 'CRM_CUSTOMER') {
        const rows = await crmCustColl.find({}).sort({ companyName: 1 }).limit(40).toArray();
        items = rows.map(c => ({
          _id: c._id.toString(),
          title: `[${c.code}] ${c.companyName} (${c.contactName || c.phone || 'CRM'})`,
        }));
      } else if (type === 'KANBAN_CARD') {
        const rows = await kanbanCardColl.find({}).sort({ createdAt: -1 }).limit(40).toArray();
        items = rows.map(k => ({
          _id: k._id.toString(),
          title: k.title || 'Thẻ công việc',
        }));
      }

      res.json(items);
    } catch (err) {
      console.error('[Calendar] Lỗi lấy đối tượng liên kết:', err);
      res.status(500).json({ error: 'Không thể lấy danh sách đối tượng liên kết' });
    }
  });

  // 5. Lấy danh sách sự kiện (có lọc theo ngày, danh mục, tìm kiếm)
  router.get('/events', auth, async (req, res) => {
    try {
      const { start, end, categories, search } = req.query;
      const query = {};

      // Lọc theo khoảng thời gian nếu có truyền
      if (start && end) {
        const startDate = new Date(start);
        const endDate = new Date(end);
        query.startTime = { $lte: endDate };
        query.endTime = { $gte: startDate };
      } else if (start) {
        query.endTime = { $gte: new Date(start) };
      } else if (end) {
        query.startTime = { $lte: new Date(end) };
      }

      // Lọc theo danh mục
      if (categories) {
        const catList = Array.isArray(categories) ? categories : categories.split(',');
        const catObjectIds = catList.filter(id => ObjectId.isValid(id)).map(id => new ObjectId(id));
        const catNames = catList.filter(id => !ObjectId.isValid(id));
        
        query.$or = [];
        if (catObjectIds.length > 0) {
          query.$or.push({ categoryId: { $in: catObjectIds } });
        }
        if (catNames.length > 0) {
          query.$or.push({ 'category.name': { $in: catNames } });
        }
        if (query.$or.length === 0) {
          delete query.$or;
        }
      }

      // Lọc theo từ khóa tìm kiếm
      if (search && search.trim()) {
        const rgx = new RegExp(search.trim(), 'i');
        const textCond = {
          $or: [
            { title: rgx },
            { description: rgx },
            { location: rgx },
          ],
        };
        if (query.$or) {
          query.$and = [{ $or: query.$or }, textCond];
          delete query.$or;
        } else {
          query.$or = textCond.$or;
        }
      }

      const events = await eventColl.find(query).sort({ startTime: 1 }).toArray();

      // Đảm bảo _id và categoryId đều có dạng string tiện cho frontend so khớp
      const formatted = events.map(e => ({
        ...e,
        _id: e._id.toString(),
        categoryId: e.categoryId ? e.categoryId.toString() : null,
        relatedId: e.relatedId ? e.relatedId.toString() : null,
      }));

      res.json(formatted);
    } catch (err) {
      console.error('[Calendar] Lỗi lấy danh sách sự kiện:', err);
      res.status(500).json({ error: 'Không thể lấy danh sách sự kiện' });
    }
  });

  // 6. Thêm sự kiện mới
  router.post('/events', auth, async (req, res) => {
    try {
      const {
        title,
        description,
        categoryId,
        startTime,
        endTime,
        isAllDay,
        location,
        meetingUrl,
        recurrenceRule,
        relatedType,
        relatedId,
        attendees,
      } = req.body;

      if (!title || !startTime || !endTime) {
        return res.status(400).json({ error: 'Tiêu đề, thời gian bắt đầu và kết thúc là bắt buộc' });
      }

      const start = new Date(startTime);
      const end = new Date(endTime);
      const now = new Date();

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return res.status(400).json({ error: 'Thời gian bắt đầu hoặc kết thúc không hợp lệ' });
      }

      if (end <= start) {
        return res.status(400).json({ error: 'Thời gian kết thúc cuộc họp phải sau thời gian bắt đầu' });
      }

      // Không cho phép đặt lịch phòng họp trong quá khứ (dung sai 2 phút mạng)
      if (start.getTime() < now.getTime() - 2 * 60 * 1000) {
        return res.status(400).json({ error: 'Không thể đặt lịch phòng họp trong quá khứ. Vui lòng chọn thời gian từ hiện tại trở đi.' });
      }

      let categorySnapshot = null;
      let validCatId = null;
      if (categoryId && ObjectId.isValid(categoryId)) {
        validCatId = new ObjectId(categoryId);
        const cat = await catColl.findOne({ _id: validCatId });
        if (cat) {
          categorySnapshot = { name: cat.name, color: cat.color };
        }
      } else if (req.body.category && req.body.category.name) {
        categorySnapshot = {
          name: req.body.category.name,
          color: req.body.category.color || '#7367F0',
        };
      }

      const creatorId = req.user?._id
        ? new ObjectId(req.user._id)
        : (ObjectId.isValid(req.user?.id) ? new ObjectId(req.user.id) : null);

      const parsedAttendees = Array.isArray(attendees)
        ? attendees.map(a => ({
            userId: a.userId && ObjectId.isValid(a.userId) ? new ObjectId(a.userId) : null,
            name: a.name || '',
            email: a.email || '',
            status: a.status || 'PENDING',
            createdAt: new Date(),
          }))
        : [];

      const newEvent = {
        title: title.trim(),
        description: description ? description.trim() : null,
        categoryId: validCatId,
        category: categorySnapshot || { name: 'Chung', color: '#7367F0' },
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        isAllDay: Boolean(isAllDay),
        location: location ? location.trim() : null,
        meetingUrl: meetingUrl ? meetingUrl.trim() : null,
        recurrenceRule: recurrenceRule || 'NONE',
        recurrenceEnd: null,
        relatedType: relatedType || 'NONE',
        relatedId: relatedId && ObjectId.isValid(relatedId) ? new ObjectId(relatedId) : null,
        attendees: parsedAttendees,
        reminders: [],
        createdBy: creatorId,
        createdAt: now,
        updatedAt: now,
      };

      const result = await eventColl.insertOne(newEvent);
      newEvent._id = result.insertedId.toString();
      if (newEvent.categoryId) newEvent.categoryId = newEvent.categoryId.toString();
      if (newEvent.relatedId) newEvent.relatedId = newEvent.relatedId.toString();

      // Realtime notification
      if (io) {
        io.emit('calendar:event_created', newEvent);
      }

      res.status(201).json(newEvent);
    } catch (err) {
      console.error('[Calendar] Lỗi tạo sự kiện:', err);
      res.status(500).json({ error: 'Không thể tạo sự kiện lịch: ' + err.message });
    }
  });

  // 7. Cập nhật sự kiện
  router.put('/events/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ error: 'ID sự kiện không hợp lệ' });
      }

      const eventId = new ObjectId(id);
      const existing = await eventColl.findOne({ _id: eventId });
      if (!existing) {
        return res.status(404).json({ error: 'Không tìm thấy sự kiện' });
      }

      const {
        title,
        description,
        categoryId,
        startTime,
        endTime,
        isAllDay,
        location,
        meetingUrl,
        recurrenceRule,
        relatedType,
        relatedId,
        attendees,
      } = req.body;

      const updateFields = {
        updatedAt: new Date(),
      };

      if (title !== undefined) updateFields.title = title.trim();
      if (description !== undefined) updateFields.description = description ? description.trim() : null;
      if (startTime !== undefined) updateFields.startTime = new Date(startTime);
      if (endTime !== undefined) updateFields.endTime = new Date(endTime);
      if (isAllDay !== undefined) updateFields.isAllDay = Boolean(isAllDay);
      if (location !== undefined) updateFields.location = location ? location.trim() : null;
      if (meetingUrl !== undefined) updateFields.meetingUrl = meetingUrl ? meetingUrl.trim() : null;
      if (recurrenceRule !== undefined) updateFields.recurrenceRule = recurrenceRule;
      if (relatedType !== undefined) updateFields.relatedType = relatedType;
      if (relatedId !== undefined) {
        updateFields.relatedId = relatedId && ObjectId.isValid(relatedId) ? new ObjectId(relatedId) : null;
      }

      if (categoryId !== undefined) {
        if (categoryId && ObjectId.isValid(categoryId)) {
          const validCatId = new ObjectId(categoryId);
          updateFields.categoryId = validCatId;
          const cat = await catColl.findOne({ _id: validCatId });
          if (cat) {
            updateFields.category = { name: cat.name, color: cat.color };
          }
        } else {
          updateFields.categoryId = null;
        }
      }

      if (req.body.category && req.body.category.name) {
        updateFields.category = {
          name: req.body.category.name,
          color: req.body.category.color || '#7367F0',
        };
      }

      if (attendees !== undefined && Array.isArray(attendees)) {
        updateFields.attendees = attendees.map(a => ({
          userId: a.userId && ObjectId.isValid(a.userId) ? new ObjectId(a.userId) : null,
          name: a.name || '',
          email: a.email || '',
          status: a.status || 'PENDING',
        }));
      }

      await eventColl.updateOne({ _id: eventId }, { $set: updateFields });
      const updated = await eventColl.findOne({ _id: eventId });

      const formatted = {
        ...updated,
        _id: updated._id.toString(),
        categoryId: updated.categoryId ? updated.categoryId.toString() : null,
        relatedId: updated.relatedId ? updated.relatedId.toString() : null,
      };

      if (io) {
        io.emit('calendar:event_updated', formatted);
      }

      res.json(formatted);
    } catch (err) {
      console.error('[Calendar] Lỗi cập nhật sự kiện:', err);
      res.status(500).json({ error: 'Không thể cập nhật sự kiện: ' + err.message });
    }
  });

  // 8. Xóa sự kiện
  router.delete('/events/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) {
        return res.status(400).json({ error: 'ID sự kiện không hợp lệ' });
      }

      const eventId = new ObjectId(id);
      const result = await eventColl.deleteOne({ _id: eventId });
      if (result.deletedCount === 0) {
        return res.status(404).json({ error: 'Không tìm thấy sự kiện để xóa' });
      }

      if (io) {
        io.emit('calendar:event_deleted', { _id: id });
      }

      res.json({ success: true, message: 'Đã xóa sự kiện thành công', _id: id });
    } catch (err) {
      console.error('[Calendar] Lỗi xóa sự kiện:', err);
      res.status(500).json({ error: 'Không thể xóa sự kiện: ' + err.message });
    }
  });

  return router;
};
