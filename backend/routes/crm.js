const express = require('express');
const { ObjectId, Decimal128 } = require('mongodb');

module.exports = function crmRoutes(db, io) {
  const router = express.Router();

  const custColl = db.collection('crmCustomers');
  const dealColl = db.collection('crmDeals');
  const actColl = db.collection('crmActivities');
  const leadColl = db.collection('crmLeads');
  const stageHistoryColl = db.collection('crmDealStageHistories');
  const boardColl = db.collection('kanbanBoards');
  const cardColl = db.collection('kanbanCards');
  const userColl = db.collection('users');

  // Lấy userId từ header Authorization
  function userIdFromRequest(req) {
    const header = req.headers.authorization;
    if (!header) return null;
    const parts = String(header).replace('Bearer ', '').split('_');
    const userId = parts[2];
    return userId && ObjectId.isValid(userId) ? userId : null;
  }

  // Auth middleware
  const auth = async (req, res, next) => {
    try {
      const userId = userIdFromRequest(req);
      if (userId && ObjectId.isValid(userId)) {
        const u = await userColl.findOne({ _id: new ObjectId(userId) });
        if (u) {
          req.user = { id: u._id, name: u.fullName, role: u.role, email: u.email || null, avatar: u.avatar || null };
          return next();
        }
      }
      const defaultUser = (await userColl.findOne({ role: 'SUPER_ADMIN' })) || (await userColl.findOne({}));
      if (defaultUser) {
        req.user = { id: defaultUser._id, name: defaultUser.fullName, role: defaultUser.role, email: defaultUser.email, avatar: defaultUser.avatar || null };
        return next();
      }
      return res.status(401).json({ error: 'Cần đăng nhập để thực hiện thao tác này' });
    } catch (err) {
      return next(err);
    }
  };

  // Helper chuẩn hóa Email và Số điện thoại (Docs/crm.md 4.1)
  function normalizeEmail(email) {
    if (!email || typeof email !== 'string') return null;
    const trimmed = email.trim().toLowerCase();
    return trimmed || null;
  }

  function normalizePhone(phone) {
    if (!phone || typeof phone !== 'string') return null;
    let digits = phone.replace(/\D/g, '');
    if (!digits) return null;
    if (digits.startsWith('84') && digits.length >= 10) {
      digits = '0' + digits.slice(2);
    }
    return digits;
  }

  // Khởi tạo bảng Kanban CRM mặc định nếu chưa có
  async function ensureDefaultCrmBoard() {
    try {
      let board = await boardColl.findOne({ title: { $regex: /CRM|Khách Hàng/i } });
      if (!board) {
        const now = new Date();
        const colTodo = new ObjectId();
        const colDoing = new ObjectId();
        const colReview = new ObjectId();
        const colDone = new ObjectId();

        const defaultBoardDoc = {
          title: 'Bảng Điều Phối Khách Hàng & Triển Khai CRM',
          description: 'Điều phối triển khai hợp đồng, kích hoạt license và chăm sóc khách hàng',
          color: '#7367F0',
          icon: 'ri-customer-service-2-line',
          departmentId: null,
          ownerId: null,
          isPrivate: false,
          columns: [
            { _id: colTodo, title: 'Mới tiếp nhận', color: '#7367F0', position: 1, wipLimit: 10 },
            { _id: colDoing, title: 'Đang xử lý', color: '#FF9F43', position: 2, wipLimit: 8 },
            { _id: colReview, title: 'Chờ đối soát', color: '#00CFE8', position: 3, wipLimit: 5 },
            { _id: colDone, title: 'Hoàn thành', color: '#28C76F', position: 4, wipLimit: 0 },
          ],
          tags: [
            { _id: new ObjectId(), name: 'Bản Quyền', color: '#7367F0' },
            { _id: new ObjectId(), name: 'Tư Vấn ERP', color: '#28C76F' },
            { _id: new ObjectId(), name: 'Hợp Đồng', color: '#FF9F43' },
            { _id: new ObjectId(), name: 'Khẩn Cấp', color: '#EA5455' },
          ],
          createdAt: now,
          updatedAt: now,
        };

        const res = await boardColl.insertOne(defaultBoardDoc);
        board = { ...defaultBoardDoc, _id: res.insertedId };
      }
      return board;
    } catch (err) {
      console.error('[CRM] Lỗi tạo board Kanban mặc định:', err);
      return null;
    }
  }

  // Nạp bộ dữ liệu mẫu phong phú và toàn diện cho CRM & Kanban
  async function populateRichSampleData(force = false) {
    try {
      const custCount = await custColl.countDocuments();
      if (force) {
        await custColl.deleteMany({});
        await dealColl.deleteMany({});
        await actColl.deleteMany({});
        await cardColl.deleteMany({});
        await leadColl.deleteMany({});
        await stageHistoryColl.deleteMany({});
      }

      const now = new Date();
      const adminUser = (await userColl.findOne({ role: 'SUPER_ADMIN' })) || (await userColl.findOne({}));
      const adminId = adminUser ? adminUser._id : new ObjectId();
      const adminName = adminUser ? adminUser.fullName : 'Nguyễn Quản Trị';

      if (custCount === 0 || force) {
        const board = await ensureDefaultCrmBoard();
        const colTodo = board.columns[0]._id;
        const colDoing = board.columns[1]._id;
        const colReview = board.columns[2]._id;
        const colDone = board.columns[3]._id;

        const c1Id = new ObjectId();
        const c2Id = new ObjectId();
        const c3Id = new ObjectId();
        const c4Id = new ObjectId();
        const c5Id = new ObjectId();
        const c6Id = new ObjectId();
        const c7Id = new ObjectId();

        const sampleCustomers = [
          {
            _id: c1Id,
            code: 'KH-001',
            companyName: 'Tập Đoàn Công Nghệ Số Sao Mai',
            contactName: 'Ông Trần Quốc Tuấn',
            email: 'tuantran@saomai-tech.vn',
            phone: '0912345678',
            taxCode: '0101234567',
            address: 'Tầng 18, Keangnam Landmark 72, Nam Từ Liêm, Hà Nội',
            website: 'https://saomai-tech.vn',
            industry: 'Công nghệ thông tin & Viễn thông',
            customerType: 'ENTERPRISE',
            customerTier: 'VIP',
            assignedTo: adminId,
            status: 'ACTIVE',
            contacts: [
              { _id: new ObjectId(), fullName: 'Trần Quốc Tuấn', position: 'Giám đốc Công nghệ (CTO)', phone: '0912345678', email: 'tuantran@saomai-tech.vn', isPrimary: true },
              { _id: new ObjectId(), fullName: 'Nguyễn Thị Hương', position: 'Trưởng phòng Mua hàng', phone: '0987654321', email: 'huong.nguyen@saomai-tech.vn', isPrimary: false },
            ],
            createdAt: new Date(Date.now() - 30 * 86400000),
            updatedAt: now,
          },
          {
            _id: c2Id,
            code: 'KH-002',
            companyName: 'Bất Động Sản An Gia Phát',
            contactName: 'Bà Lê Thúy Hằng',
            email: 'hang.le@angiaphatland.com.vn',
            phone: '0903456789',
            taxCode: '0309876543',
            address: 'Số 88 Nguyễn Thị Minh Khai, Quận 3, TP. Hồ Chí Minh',
            website: 'https://angiaphatland.com.vn',
            industry: 'Bất động sản & Xây dựng',
            customerType: 'ENTERPRISE',
            customerTier: 'GOLD',
            assignedTo: adminId,
            status: 'ACTIVE',
            contacts: [
              { _id: new ObjectId(), fullName: 'Lê Thúy Hằng', position: 'Phó Tổng Giám Đốc', phone: '0903456789', email: 'hang.le@angiaphatland.com.vn', isPrimary: true },
              { _id: new ObjectId(), fullName: 'Phạm Văn Long', position: 'Trưởng phòng IT', phone: '0933445566', email: 'long.pham@angiaphatland.com.vn', isPrimary: false },
            ],
            createdAt: new Date(Date.now() - 25 * 86400000),
            updatedAt: now,
          },
          {
            _id: c3Id,
            code: 'KH-003',
            companyName: 'Công Ty Cổ Phần Dược Phẩm Việt Á Châu',
            contactName: 'Dược sĩ Hoàng Minh Đức',
            email: 'duc.hoang@vietachau-pharma.com',
            phone: '0978112233',
            taxCode: '0108992211',
            address: 'Khu Công Nghiệp Tân Bình, Tân Phú, TP. Hồ Chí Minh',
            website: 'https://vietachau-pharma.com',
            industry: 'Y tế & Dược phẩm',
            customerType: 'SME',
            customerTier: 'SILVER',
            assignedTo: adminId,
            status: 'PROSPECT',
            contacts: [
              { _id: new ObjectId(), fullName: 'Hoàng Minh Đức', position: 'Trưởng Ban Dự Án Số Hóa', phone: '0978112233', email: 'duc.hoang@vietachau-pharma.com', isPrimary: true },
            ],
            createdAt: new Date(Date.now() - 20 * 86400000),
            updatedAt: now,
          },
          {
            _id: c4Id,
            code: 'KH-004',
            companyName: 'Ngân Hàng TMCP Việt Nam Thịnh Đạt',
            contactName: 'Ông Phạm Hải Long',
            email: 'long.pham@thinhdatbank.com.vn',
            phone: '0989667788',
            taxCode: '0100112233',
            address: 'Tháp Tài chính Bitexco, Số 2 Hải Triều, Bến Nghé, Quận 1, TP. HCM',
            website: 'https://thinhdatbank.com.vn',
            industry: 'Tài chính - Ngân hàng',
            customerType: 'ENTERPRISE',
            customerTier: 'VIP',
            assignedTo: adminId,
            status: 'ACTIVE',
            contacts: [
              { _id: new ObjectId(), fullName: 'Phạm Hải Long', position: 'Giám đốc Khối CNTT', phone: '0989667788', email: 'long.pham@thinhdatbank.com.vn', isPrimary: true },
              { _id: new ObjectId(), fullName: 'Vũ Thùy Linh', position: 'Chuyên viên An toàn thông tin', phone: '0912889900', email: 'linh.vu@thinhdatbank.com.vn', isPrimary: false },
            ],
            createdAt: new Date(Date.now() - 18 * 86400000),
            updatedAt: now,
          },
          {
            _id: c5Id,
            code: 'KH-005',
            companyName: 'Chuỗi Bán Lẻ Thực Phẩm Sạch VinEco Mart',
            contactName: 'Bà Đặng Kim Oanh',
            email: 'oanh.dang@vinecomart.vn',
            phone: '0934112244',
            taxCode: '0312456789',
            address: 'Số 12 Khu Đô Thị Sala, TP. Thủ Đức, TP. Hồ Chí Minh',
            website: 'https://vinecomart.vn',
            industry: 'Bán lẻ & Chuỗi siêu thị',
            customerType: 'ENTERPRISE',
            customerTier: 'GOLD',
            assignedTo: adminId,
            status: 'ACTIVE',
            contacts: [
              { _id: new ObjectId(), fullName: 'Đặng Kim Oanh', position: 'Giám đốc Vận hành chuỗi', phone: '0934112244', email: 'oanh.dang@vinecomart.vn', isPrimary: true },
              { _id: new ObjectId(), fullName: 'Trần Minh Quân', position: 'Trưởng phòng Chuỗi cung ứng', phone: '0977223355', email: 'quan.tran@vinecomart.vn', isPrimary: false },
            ],
            createdAt: new Date(Date.now() - 15 * 86400000),
            updatedAt: now,
          },
          {
            _id: c6Id,
            code: 'KH-006',
            companyName: 'Logistics Toàn Cầu Đại Dương Xanh',
            contactName: 'Ông Nguyễn Văn Bình',
            email: 'binh.nguyen@bluesealogistics.vn',
            phone: '0909556677',
            taxCode: '0201334455',
            address: 'Tòa nhà Green Port, Đường Lê Thánh Tông, Ngô Quyền, Hải Phòng',
            website: 'https://bluesealogistics.vn',
            industry: 'Vận tải & Logistics',
            customerType: 'SME',
            customerTier: 'SILVER',
            assignedTo: adminId,
            status: 'PROSPECT',
            contacts: [
              { _id: new ObjectId(), fullName: 'Nguyễn Văn Bình', position: 'Giám đốc Điều hành', phone: '0909556677', email: 'binh.nguyen@bluesealogistics.vn', isPrimary: true },
            ],
            createdAt: new Date(Date.now() - 10 * 86400000),
            updatedAt: now,
          },
          {
            _id: c7Id,
            code: 'KH-007',
            companyName: 'Bệnh Viện Đa Khoa Quốc Tế Tâm Trí',
            contactName: 'BS. CKII Vũ Mai Anh',
            email: 'maianh.vu@tamtri-hospital.vn',
            phone: '0918223344',
            taxCode: '0304556677',
            address: '178 Trần Hưng Đạo, Quận 5, TP. Hồ Chí Minh',
            website: 'https://tamtri-hospital.vn',
            industry: 'Y tế & Bệnh viện',
            customerType: 'ENTERPRISE',
            customerTier: 'VIP',
            assignedTo: adminId,
            status: 'ACTIVE',
            contacts: [
              { _id: new ObjectId(), fullName: 'Vũ Mai Anh', position: 'Trưởng Ban Trang Thiết Bị Y Tế', phone: '0918223344', email: 'maianh.vu@tamtri-hospital.vn', isPrimary: true },
            ],
            createdAt: new Date(Date.now() - 5 * 86400000),
            updatedAt: now,
          },
        ];

        await custColl.insertMany(sampleCustomers);

        // Seed sample Deals
        const d1Id = new ObjectId();
        const d2Id = new ObjectId();
        const d3Id = new ObjectId();
        const d4Id = new ObjectId();
        const d5Id = new ObjectId();
        const d6Id = new ObjectId();
        const d7Id = new ObjectId();
        const d8Id = new ObjectId();

        const sampleDeals = [
          {
            _id: d1Id,
            code: 'DEAL-001',
            customerId: c1Id,
            dealName: 'Hợp Đồng Cung Cấp Nền Tảng DatVietSo ERP Toàn Doanh Nghiệp',
            dealValue: Decimal128.fromString('350000000'),
            currency: 'VND',
            pipelineStage: 'NEGOTIATION',
            probability: 80,
            stageEnteredAt: new Date(Date.now() - 3 * 86400000),
            rottingDays: 7,
            expectedCloseDate: new Date(Date.now() + 15 * 86400000),
            assignedTo: adminId,
            note: 'Đã hoàn tất demo giải pháp, đang thương thảo chiết khấu triển khai phân hệ nhân sự',
            deletedAt: null,
            createdAt: new Date(Date.now() - 14 * 86400000),
            updatedAt: now,
          },
          {
            _id: d2Id,
            code: 'DEAL-002',
            customerId: c1Id,
            dealName: 'Gia hạn License Pool Microsoft 365 E5 (200 Users)',
            dealValue: Decimal128.fromString('240000000'),
            currency: 'VND',
            pipelineStage: 'PROPOSAL',
            probability: 70,
            stageEnteredAt: new Date(Date.now() - 5 * 86400000),
            rottingDays: 7,
            expectedCloseDate: new Date(Date.now() + 20 * 86400000),
            assignedTo: adminId,
            note: 'Báo giá gói Enterprise bảo mật nâng cao',
            deletedAt: null,
            createdAt: new Date(Date.now() - 10 * 86400000),
            updatedAt: now,
          },
          {
            _id: d3Id,
            code: 'DEAL-003',
            customerId: c2Id,
            dealName: 'Gói Bản Quyền License Windows Server & Máy Trạm (50 Users)',
            dealValue: Decimal128.fromString('180000000'),
            currency: 'VND',
            pipelineStage: 'PROPOSAL',
            probability: 60,
            stageEnteredAt: new Date(Date.now() - 4 * 86400000),
            rottingDays: 7,
            expectedCloseDate: new Date(Date.now() + 25 * 86400000),
            assignedTo: adminId,
            note: 'Khách hàng yêu cầu kiểm tra kỹ xuất xứ bản quyền và chính sách bảo hành',
            deletedAt: null,
            createdAt: new Date(Date.now() - 8 * 86400000),
            updatedAt: now,
          },
          {
            _id: d4Id,
            code: 'DEAL-004',
            customerId: c3Id,
            dealName: 'Phần Mềm Quản Lý Tồn Kho & Chuỗi Cung Ứng Dược',
            dealValue: Decimal128.fromString('120000000'),
            currency: 'VND',
            pipelineStage: 'DISCOVERY',
            probability: 40,
            stageEnteredAt: new Date(Date.now() - 11 * 86400000),
            rottingDays: 7,
            expectedCloseDate: new Date(Date.now() + 45 * 86400000),
            assignedTo: adminId,
            note: 'Đang gửi tài liệu khảo sát yêu cầu đặc thù ngành dược phẩm - cần follow up gấp',
            deletedAt: null,
            createdAt: new Date(Date.now() - 11 * 86400000),
            updatedAt: now,
          },
          {
            _id: d5Id,
            code: 'DEAL-005',
            customerId: c4Id,
            dealName: 'Triển Khai Hệ Thống Giám Sát Bản Quyền & Định Danh IAM Cấp Ngân Hàng',
            dealValue: Decimal128.fromString('850000000'),
            currency: 'VND',
            pipelineStage: 'NEGOTIATION',
            probability: 85,
            stageEnteredAt: new Date(Date.now() - 2 * 86400000),
            rottingDays: 7,
            expectedCloseDate: new Date(Date.now() + 10 * 86400000),
            assignedTo: adminId,
            note: 'Hồ sơ pháp lý và kiểm toán bảo mật đã được Hội đồng công nghệ thông qua',
            deletedAt: null,
            createdAt: new Date(Date.now() - 20 * 86400000),
            updatedAt: now,
          },
          {
            _id: d6Id,
            code: 'DEAL-006',
            customerId: c4Id,
            dealName: 'Gói Chứng Chỉ SSL EV & HSM Bảo Mật Cao Cấp',
            dealValue: Decimal128.fromString('190000000'),
            currency: 'VND',
            pipelineStage: 'WON',
            probability: 100,
            stageEnteredAt: new Date(Date.now() - 5 * 86400000),
            rottingDays: 7,
            expectedCloseDate: new Date(Date.now() - 5 * 86400000),
            actualCloseDate: new Date(Date.now() - 5 * 86400000),
            assignedTo: adminId,
            note: 'Đã hoàn tất thanh toán đợt 1',
            deletedAt: null,
            createdAt: new Date(Date.now() - 25 * 86400000),
            updatedAt: now,
          },
          {
            _id: d7Id,
            code: 'DEAL-007',
            customerId: c5Id,
            dealName: 'Hợp Đồng Cung Cấp License Máy POS & Đồng Bộ Dữ Liệu Thời Gian Thực',
            dealValue: Decimal128.fromString('270000000'),
            currency: 'VND',
            pipelineStage: 'WON',
            probability: 100,
            stageEnteredAt: new Date(Date.now() - 10 * 86400000),
            rottingDays: 7,
            expectedCloseDate: new Date(Date.now() - 10 * 86400000),
            actualCloseDate: new Date(Date.now() - 10 * 86400000),
            assignedTo: adminId,
            note: 'Bàn giao 35 bộ key bản quyền hệ thống siêu thị',
            deletedAt: null,
            createdAt: new Date(Date.now() - 30 * 86400000),
            updatedAt: now,
          },
          {
            _id: d8Id,
            code: 'DEAL-008',
            customerId: c7Id,
            dealName: 'Giải Pháp Tổng Đài VoIP Cloud & Ghi Âm Cuộc Gọi Chăm Sóc',
            dealValue: Decimal128.fromString('95000000'),
            currency: 'VND',
            pipelineStage: 'LOST',
            probability: 0,
            stageEnteredAt: new Date(Date.now() - 6 * 86400000),
            rottingDays: 7,
            lostReason: 'Khách hàng tạm hoãn kế hoạch chuyển đổi tổng đài sang năm 2027 do cắt giảm ngân sách',
            expectedCloseDate: new Date(Date.now() - 6 * 86400000),
            actualCloseDate: new Date(Date.now() - 6 * 86400000),
            assignedTo: adminId,
            note: 'Đã lưu lại hồ sơ để tiếp cận lại vào đầu quý 1 năm sau',
            deletedAt: null,
            createdAt: new Date(Date.now() - 15 * 86400000),
            updatedAt: now,
          },
        ];

        await dealColl.insertMany(sampleDeals);

        // Seed sample Deal Stage Histories (Lịch sử chuyển stage)
        const sampleHistories = [
          {
            dealId: d1Id,
            fromStage: 'DISCOVERY',
            toStage: 'PROPOSAL',
            changedBy: adminId,
            changedAt: new Date(Date.now() - 10 * 86400000),
            durationSeconds: 345600, // 4 ngày
            note: 'Khách hàng tiếp nhận báo giá sau khi hoàn thành buổi demo',
            createdAt: new Date(Date.now() - 10 * 86400000),
          },
          {
            dealId: d1Id,
            fromStage: 'PROPOSAL',
            toStage: 'NEGOTIATION',
            changedBy: adminId,
            changedAt: new Date(Date.now() - 3 * 86400000),
            durationSeconds: 604800, // 7 ngày
            note: 'Hai bên bước vào thương thảo điều khoản hợp đồng và thanh toán',
            createdAt: new Date(Date.now() - 3 * 86400000),
          },
          {
            dealId: d8Id,
            fromStage: 'PROPOSAL',
            toStage: 'LOST',
            changedBy: adminId,
            changedAt: new Date(Date.now() - 6 * 86400000),
            durationSeconds: 432000,
            note: 'Khách hàng cắt giảm ngân sách',
            createdAt: new Date(Date.now() - 6 * 86400000),
          },
        ];
        await stageHistoryColl.insertMany(sampleHistories);

        // Seed sample Kanban Cards
        const sampleCards = [
          {
            boardId: board._id,
            columnId: colTodo,
            customerId: c1Id,
            customerCode: 'KH-001',
            customerName: 'Tập Đoàn Công Nghệ Số Sao Mai',
            title: 'Khảo sát hạ tầng mạng & Máy chủ phục vụ cài đặt ERP',
            description: 'Liên hệ anh Tuấn CTO để nhận tài liệu cấu hình VPN và tài khoản máy chủ thử nghiệm',
            priority: 'HIGH',
            startDate: now,
            dueDate: new Date(Date.now() + 3 * 86400000),
            position: 1,
            isCompleted: false,
            assignees: [{ userId: adminId, name: adminName, avatar: '' }],
            checklists: [
              { _id: new ObjectId(), title: 'Lấy thông số CPU/RAM Server', isCompleted: true },
              { _id: new ObjectId(), title: 'Kiểm tra mở port 443 và 5000', isCompleted: false },
            ],
            createdAt: now,
            updatedAt: now,
          },
          {
            boardId: board._id,
            columnId: colTodo,
            customerId: c6Id,
            customerCode: 'KH-006',
            customerName: 'Logistics Toàn Cầu Đại Dương Xanh',
            title: 'Gửi báo giá phần mềm quản lý đội xe & GPS Container',
            description: 'Soạn phụ lục kỹ thuật kèm chính sách chiết khấu thanh toán trả trước 1 năm',
            priority: 'LOW',
            startDate: now,
            dueDate: new Date(Date.now() + 5 * 86400000),
            position: 2,
            isCompleted: false,
            assignees: [{ userId: adminId, name: adminName, avatar: '' }],
            checklists: [
              { _id: new ObjectId(), title: 'Lập bảng tính chi phí máy chủ', isCompleted: false },
            ],
            createdAt: now,
            updatedAt: now,
          },
          {
            boardId: board._id,
            columnId: colDoing,
            customerId: c2Id,
            customerCode: 'KH-002',
            customerName: 'Bất Động Sản An Gia Phát',
            title: 'Kích hoạt 50 License Windows Server & Đối soát Key Pool',
            description: 'Tiếp nhận key từ Admin, xuất biên bản bàn giao bản quyền cho chị Hằng',
            priority: 'URGENT',
            startDate: now,
            dueDate: new Date(Date.now() + 2 * 86400000),
            position: 1,
            isCompleted: false,
            assignees: [{ userId: adminId, name: adminName, avatar: '' }],
            checklists: [
              { _id: new ObjectId(), title: 'Xuất key từ Pool', isCompleted: true },
              { _id: new ObjectId(), title: 'Kích hoạt và kiểm tra tính hợp lệ', isCompleted: true },
              { _id: new ObjectId(), title: 'Ký biên bản nghiệm thu bản quyền', isCompleted: false },
            ],
            createdAt: now,
            updatedAt: now,
          },
          {
            boardId: board._id,
            columnId: colDoing,
            customerId: c7Id,
            customerCode: 'KH-007',
            customerName: 'Bệnh Viện Đa Khoa Quốc Tế Tâm Trí',
            title: 'Kiểm tra kết nối mạng PACS Server phòng chụp MRI & CT Scanner',
            description: 'Phối hợp với IT bệnh viện thiết lập đường truyền nội bộ tốc độ cao 10Gbps',
            priority: 'URGENT',
            startDate: now,
            dueDate: new Date(Date.now() + 1 * 86400000),
            position: 2,
            isCompleted: false,
            assignees: [{ userId: adminId, name: adminName, avatar: '' }],
            checklists: [
              { _id: new ObjectId(), title: 'Kiểm tra switch quang Cisco', isCompleted: true },
              { _id: new ObjectId(), title: 'Kiểm thử truyền ảnh DICOM chuẩn', isCompleted: false },
            ],
            createdAt: now,
            updatedAt: now,
          },
          {
            boardId: board._id,
            columnId: colDoing,
            customerId: c5Id,
            customerCode: 'KH-005',
            customerName: 'Chuỗi Bán Lẻ Thực Phẩm Sạch VinEco Mart',
            title: 'Cấu hình tự động đồng bộ tồn kho giữa 35 siêu thị',
            description: 'Thiết lập webhook đẩy số liệu realtime từ máy POS về trụ sở chính',
            priority: 'HIGH',
            startDate: now,
            dueDate: new Date(Date.now() + 4 * 86400000),
            position: 3,
            isCompleted: false,
            assignees: [{ userId: adminId, name: adminName, avatar: '' }],
            checklists: [
              { _id: new ObjectId(), title: 'Deploy microservice sync', isCompleted: true },
              { _id: new ObjectId(), title: 'Stress test 1000 giao dịch/giây', isCompleted: false },
            ],
            createdAt: now,
            updatedAt: now,
          },
          {
            boardId: board._id,
            columnId: colReview,
            customerId: c1Id,
            customerCode: 'KH-001',
            customerName: 'Tập Đoàn Công Nghệ Số Sao Mai',
            title: 'Bàn giao tài liệu hướng dẫn sử dụng DatVietSo v2.0',
            description: 'Gửi bản thảo tài liệu HDSD và video demo cho phòng Mua hàng duyệt',
            priority: 'MEDIUM',
            startDate: new Date(Date.now() - 5 * 86400000),
            dueDate: new Date(Date.now() + 1 * 86400000),
            position: 1,
            isCompleted: false,
            assignees: [{ userId: adminId, name: adminName, avatar: '' }],
            checklists: [
              { _id: new ObjectId(), title: 'Xuất file PDF HDSD', isCompleted: true },
              { _id: new ObjectId(), title: 'Lấy xác nhận từ phía khách', isCompleted: false },
            ],
            createdAt: now,
            updatedAt: now,
          },
          {
            boardId: board._id,
            columnId: colReview,
            customerId: c4Id,
            customerCode: 'KH-004',
            customerName: 'Ngân Hàng TMCP Việt Nam Thịnh Đạt',
            title: 'Nghiệm thu gói bản quyền mã hóa dữ liệu HSM',
            description: 'Chờ phòng An ninh mạng ngân hàng ký biên bản kiểm thử thâm nhập (Pentest)',
            priority: 'URGENT',
            startDate: new Date(Date.now() - 3 * 86400000),
            dueDate: new Date(Date.now() + 2 * 86400000),
            position: 2,
            isCompleted: false,
            assignees: [{ userId: adminId, name: adminName, avatar: '' }],
            checklists: [
              { _id: new ObjectId(), title: 'Bàn giao chứng chỉ số', isCompleted: true },
              { _id: new ObjectId(), title: 'Ký biên bản nghiệm thu bảo mật', isCompleted: false },
            ],
            createdAt: now,
            updatedAt: now,
          },
          {
            boardId: board._id,
            columnId: colDone,
            customerId: c5Id,
            customerCode: 'KH-005',
            customerName: 'Chuỗi Bán Lẻ Thực Phẩm Sạch VinEco Mart',
            title: 'Tập huấn sử dụng hệ thống cho 50 thu ngân trưởng',
            description: 'Hoàn tất đào tạo trực tuyến qua Google Meet và cấp tài liệu tóm tắt',
            priority: 'MEDIUM',
            startDate: new Date(Date.now() - 10 * 86400000),
            dueDate: new Date(Date.now() - 2 * 86400000),
            position: 1,
            isCompleted: true,
            completedAt: new Date(Date.now() - 2 * 86400000),
            assignees: [{ userId: adminId, name: adminName, avatar: '' }],
            checklists: [
              { _id: new ObjectId(), title: 'Gửi link Google Meet', isCompleted: true },
              { _id: new ObjectId(), title: 'Điểm danh và cấp tài liệu', isCompleted: true },
            ],
            createdAt: now,
            updatedAt: now,
          },
          {
            boardId: board._id,
            columnId: colDone,
            customerId: c1Id,
            customerCode: 'KH-001',
            customerName: 'Tập Đoàn Công Nghệ Số Sao Mai',
            title: 'Ký phụ lục hợp đồng hỗ trợ kỹ thuật 24/7',
            description: 'Đôi bên đã ký số hợp đồng SLA cam kết thời gian phản hồi dưới 15 phút',
            priority: 'LOW',
            startDate: new Date(Date.now() - 15 * 86400000),
            dueDate: new Date(Date.now() - 5 * 86400000),
            position: 2,
            isCompleted: true,
            completedAt: new Date(Date.now() - 5 * 86400000),
            assignees: [{ userId: adminId, name: adminName, avatar: '' }],
            checklists: [
              { _id: new ObjectId(), title: 'Ký số hợp đồng qua VNPT CA', isCompleted: true },
            ],
            createdAt: now,
            updatedAt: now,
          },
        ];

        await cardColl.insertMany(sampleCards);

        // Seed sample Activities
        const sampleActivities = [
          {
            customerId: c1Id,
            dealId: d1Id,
            activityType: 'MEETING',
            title: 'Họp thống nhất tiến độ triển khai ERP với CTO Trần Quốc Tuấn',
            description: 'Đôi bên thống nhất bắt đầu giai đoạn 1 từ ngày 01 tháng sau',
            scheduledAt: new Date(Date.now() - 2 * 86400000),
            completedAt: new Date(Date.now() - 2 * 86400000),
            performedBy: adminId,
            status: 'COMPLETED',
            outcome: 'Khách hàng đồng ý tiến độ và cử đầu mối phụ trách kỹ thuật bàn giao hệ thống',
            createdAt: now,
            updatedAt: now,
          },
          {
            customerId: c2Id,
            dealId: d3Id,
            activityType: 'CALL',
            title: 'Tư vấn lựa chọn gói License Pool phù hợp quy mô doanh nghiệp',
            description: 'Khách hàng dự định nâng cấp thêm 20 máy trạm vào quý tới',
            scheduledAt: new Date(Date.now() - 1 * 86400000),
            completedAt: new Date(Date.now() - 1 * 86400000),
            performedBy: adminId,
            status: 'COMPLETED',
            outcome: 'Đã gửi bảng tính giá chi tiết kèm ưu đãi giảm 10% khi kích hoạt theo năm',
            createdAt: now,
            updatedAt: now,
          },
          {
            customerId: c4Id,
            dealId: d5Id,
            activityType: 'MEETING',
            title: 'Thuyết trình giải pháp Quản trị danh tính IAM với Khối CNTT Ngân Hàng',
            description: 'Hội đồng công nghệ đánh giá cao tính năng phân quyền linh động PBAC',
            scheduledAt: new Date(Date.now() - 4 * 86400000),
            completedAt: new Date(Date.now() - 4 * 86400000),
            performedBy: adminId,
            status: 'COMPLETED',
            outcome: 'Thông qua vòng đánh giá kỹ thuật và bước vào thẩm định giá',
            createdAt: now,
            updatedAt: now,
          },
          {
            customerId: c3Id,
            dealId: d4Id,
            activityType: 'CALL',
            title: 'Gọi điện nhắc lịch phản hồi tài liệu khảo sát yêu cầu đặc thù',
            description: 'Deal đang ứ đọng quá 11 ngày ở Discovery, cần liên hệ thúc đẩy',
            dueDate: new Date(Date.now() + 1 * 86400000),
            scheduledAt: new Date(Date.now() + 1 * 86400000),
            performedBy: adminId,
            status: 'TODO',
            createdAt: now,
            updatedAt: now,
          },
          {
            customerId: c1Id,
            dealId: d1Id,
            activityType: 'NOTE',
            title: 'Soạn thảo dự thảo hợp đồng mua bán và cam kết SLA dịch vụ',
            description: 'Phòng pháp chế đang rà soát phụ lục bảo mật dữ liệu',
            dueDate: new Date(Date.now() + 2 * 86400000),
            scheduledAt: new Date(Date.now() + 2 * 86400000),
            performedBy: adminId,
            status: 'IN_PROGRESS',
            createdAt: now,
            updatedAt: now,
          },
          {
            customerId: c5Id,
            dealId: d7Id,
            activityType: 'NOTE',
            title: 'Khách hàng hoàn tất thanh toán hợp đồng License đợt 1',
            description: 'Kế toán đã nhận đủ 270.000.000 ₫ từ VinEco Mart',
            scheduledAt: null,
            completedAt: now,
            performedBy: adminId,
            status: 'COMPLETED',
            outcome: 'Đã xuất hóa đơn điện tử VAT và kích hoạt 35 license key',
            createdAt: now,
            updatedAt: now,
          },
        ];

        await actColl.insertMany(sampleActivities);
      }

      // Seed sample Leads (Khách hàng tiềm năng - Docs/crm.md)
      const leadCount = await leadColl.countDocuments();
      if (leadCount === 0 || force) {
        const lead1Id = new ObjectId();
        const lead2Id = new ObjectId();
        const lead3Id = new ObjectId();
        const lead4Id = new ObjectId();
        const lead5Id = new ObjectId();

        const sampleLeads = [
          {
            _id: lead1Id,
            code: 'LEAD-001',
            fullName: 'Nguyễn Minh Anh',
            company: 'Công Ty Cổ Phần Dệt May Nam Định',
            email: 'minhanh.nguyen@namdinhtextile.vn',
            phone: '0912998877',
            jobTitle: 'Trưởng Phòng CNTT',
            source: 'WEBSITE',
            estimatedBudget: Decimal128.fromString('150000000'),
            status: 'NEW',
            disqualifiedReason: null,
            assignedTo: adminId,
            isConverted: false,
            convertedAt: null,
            convertedCustomerId: null,
            convertedContactId: null,
            convertedDealId: null,
            note: 'Khách hàng để lại thông tin trên form web yêu cầu tư vấn gói License ERP và M365 cho 100 nhân sự',
            deletedAt: null,
            createdAt: new Date(Date.now() - 4 * 86400000),
            updatedAt: new Date(Date.now() - 4 * 86400000),
          },
          {
            _id: lead2Id,
            code: 'LEAD-002',
            fullName: 'Trần Hoàng Quân',
            company: 'Viện Công Nghệ & Tự Động Hóa AI',
            email: 'quan.tran@aitech-institute.edu.vn',
            phone: '0988776655',
            jobTitle: 'Phó Giám Đốc Trung Tâm Dữ Liệu',
            source: 'EVENT',
            estimatedBudget: Decimal128.fromString('320000000'),
            status: 'CONTACTED',
            disqualifiedReason: null,
            assignedTo: adminId,
            isConverted: false,
            convertedAt: null,
            convertedCustomerId: null,
            convertedContactId: null,
            convertedDealId: null,
            note: 'Gặp gỡ tại Hội thảo TechExpo 2026, quan tâm nền tảng IAM và máy chủ bản quyền',
            deletedAt: null,
            createdAt: new Date(Date.now() - 7 * 86400000),
            updatedAt: new Date(Date.now() - 2 * 86400000),
          },
          {
            _id: lead3Id,
            code: 'LEAD-003',
            fullName: 'Lê Thu Trang',
            company: 'Chuỗi Nhà Hàng Cơm Quê Mộc',
            email: 'trang.le@comquemoc.vn',
            phone: '0933554433',
            jobTitle: 'Giám Đốc Vận Hành',
            source: 'FACEBOOK',
            estimatedBudget: Decimal128.fromString('85000000'),
            status: 'QUALIFIED',
            disqualifiedReason: null,
            assignedTo: adminId,
            isConverted: false,
            convertedAt: null,
            convertedCustomerId: null,
            convertedContactId: null,
            convertedDealId: null,
            note: 'Đã xác thực nhu cầu và ngân sách, đủ điều kiện sẵn sàng chuyển đổi sang tạo Deal và ký kết hợp đồng',
            deletedAt: null,
            createdAt: new Date(Date.now() - 3 * 86400000),
            updatedAt: now,
          },
          {
            _id: lead4Id,
            code: 'LEAD-004',
            fullName: 'Đỗ Quốc Hùng',
            company: 'Trang Trí Nội Thất Hùng Phát',
            email: 'hung.do@hungphatdecor.com',
            phone: '0908112299',
            jobTitle: 'Chủ Doanh Nghiệp',
            source: 'COLD_CALL',
            estimatedBudget: Decimal128.fromString('30000000'),
            status: 'DISQUALIFIED',
            disqualifiedReason: 'Doanh nghiệp quy mô nhỏ dưới 5 nhân sự, chưa có ngân sách cho hệ thống quản trị chuyên sâu',
            assignedTo: adminId,
            isConverted: false,
            convertedAt: null,
            convertedCustomerId: null,
            convertedContactId: null,
            convertedDealId: null,
            note: 'Đã gọi điện tư vấn ngày 18/11, tạm thời lưu trữ thông tin chăm sóc lại sau 6 tháng',
            deletedAt: null,
            createdAt: new Date(Date.now() - 10 * 86400000),
            updatedAt: new Date(Date.now() - 5 * 86400000),
          },
          {
            _id: lead5Id,
            code: 'LEAD-005',
            fullName: 'Lê Thúy Hằng',
            company: 'Bất Động Sản An Gia Phát',
            email: 'hang.le@angiaphatland.com.vn',
            phone: '0903456789',
            jobTitle: 'Phó Tổng Giám Đốc',
            source: 'REFERRAL',
            estimatedBudget: Decimal128.fromString('180000000'),
            status: 'CONVERTED',
            disqualifiedReason: null,
            assignedTo: adminId,
            isConverted: true,
            convertedAt: new Date(Date.now() - 8 * 86400000),
            convertedCustomerId: c2Id,
            convertedContactId: null,
            convertedDealId: d3Id,
            note: 'Đã chuyển đổi thành công thành Khách hàng Doanh nghiệp KH-002 và Deal DEAL-003',
            deletedAt: null,
            createdAt: new Date(Date.now() - 15 * 86400000),
            updatedAt: new Date(Date.now() - 8 * 86400000),
          },
        ];
        await leadColl.insertMany(sampleLeads);

        // Seed Activity cho Lead
        await actColl.insertMany([
          {
            leadId: lead1Id,
            activityType: 'CALL',
            title: 'Cuộc gọi đầu tiên xác định quy mô máy tính của Dệt May Nam Định',
            description: 'Đã hẹn gửi email báo giá trước 17h chiều',
            dueDate: new Date(Date.now() + 1 * 86400000),
            scheduledAt: new Date(Date.now() + 1 * 86400000),
            performedBy: adminId,
            status: 'TODO',
            createdAt: now,
            updatedAt: now,
          },
          {
            leadId: lead2Id,
            activityType: 'MEETING',
            title: 'Họp trực tuyến trao đổi về nền tảng Identity và bảo mật bản quyền',
            description: 'Trao đổi qua Google Meet với anh Quân',
            scheduledAt: new Date(Date.now() - 2 * 86400000),
            completedAt: new Date(Date.now() - 2 * 86400000),
            performedBy: adminId,
            status: 'COMPLETED',
            outcome: 'Đã gửi tài liệu whitepaper kỹ thuật',
            createdAt: now,
            updatedAt: now,
          },
        ]);
      }
    } catch (err) {
      console.error('[CRM] Lỗi nạp dữ liệu mẫu phong phú:', err);
    }
  }

  // Tự động kiểm tra và đảm bảo có dữ liệu
  populateRichSampleData();

  // --------------------------------------------------------------------------
  // API RESET / NẠP LẠI DỮ LIỆU MẪU CRM
  // --------------------------------------------------------------------------
  router.post('/reset-seed', auth, async (req, res) => {
    try {
      await populateRichSampleData(true);
      io.emit('crm:reset_completed');
      res.json({ message: 'Nạp lại dữ liệu mẫu CRM & Kanban thành công!' });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi nạp dữ liệu mẫu', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 1. STATS: Thống kê tổng quan CRM & Kanban
  // --------------------------------------------------------------------------
  router.get('/stats', auth, async (req, res) => {
    try {
      const [
        totalCustomers,
        vipCustomers,
        activeCustomers,
        deals,
        totalTasks,
        doneTasks,
        totalLeads,
        newLeads,
        qualifiedLeads,
        convertedLeads,
      ] = await Promise.all([
        custColl.countDocuments(),
        custColl.countDocuments({ customerTier: 'VIP' }),
        custColl.countDocuments({ status: 'ACTIVE' }),
        dealColl.find({}).toArray(),
        cardColl.countDocuments(),
        cardColl.countDocuments({ isCompleted: true }),
        leadColl.countDocuments({ deletedAt: null }),
        leadColl.countDocuments({ deletedAt: null, status: 'NEW' }),
        leadColl.countDocuments({ deletedAt: null, status: 'QUALIFIED' }),
        leadColl.countDocuments({ deletedAt: null, status: 'CONVERTED' }),
      ]);

      let totalDealValue = 0;
      let wonDealValue = 0;
      let expectedPipelineValue = 0;
      for (const d of deals) {
        const val = Number(d.dealValue) || 0;
        totalDealValue += val;
        if (d.pipelineStage === 'WON') wonDealValue += val;
        if (d.pipelineStage && d.pipelineStage !== 'LOST') {
          expectedPipelineValue += (val * (d.probability || 0)) / 100;
        }
      }

      res.json({
        totalCustomers,
        vipCustomers,
        activeCustomers,
        totalDeals: deals.length,
        totalDealValue,
        wonDealValue,
        expectedPipelineValue,
        totalTasks,
        openTasks: totalTasks - doneTasks,
        doneTasks,
        totalLeads,
        newLeads,
        qualifiedLeads,
        convertedLeads,
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lấy thống kê CRM', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 2. KHÁCH HÀNG: Danh sách & Tìm kiếm
  // --------------------------------------------------------------------------
  router.get('/customers', auth, async (req, res) => {
    try {
      const { search, tier, status, assignedTo, page = 1, limit = 50 } = req.query;
      const query = {};

      if (search && String(search).trim()) {
        const regex = new RegExp(String(search).trim(), 'i');
        query.$or = [
          { code: regex },
          { companyName: regex },
          { contactName: regex },
          { email: regex },
          { phone: regex },
          { taxCode: regex },
        ];
      }

      if (tier && tier !== 'ALL') {
        query.customerTier = String(tier);
      }

      if (status && status !== 'ALL') {
        query.status = String(status);
      }

      if (assignedTo && ObjectId.isValid(assignedTo)) {
        query.assignedTo = new ObjectId(assignedTo);
      }

      const p = Math.max(1, parseInt(page, 10));
      const lim = Math.max(1, Math.min(100, parseInt(limit, 10)));
      const skip = (p - 1) * lim;

      const [customers, total] = await Promise.all([
        custColl.find(query).sort({ updatedAt: -1, createdAt: -1 }).skip(skip).limit(lim).toArray(),
        custColl.countDocuments(query),
      ]);

      // Populate assigned staff & count active deals, tasks
      const enriched = await Promise.all(
        customers.map(async (c) => {
          let assignedUser = null;
          if (c.assignedTo && ObjectId.isValid(c.assignedTo)) {
            const u = await userColl.findOne(
              { _id: new ObjectId(c.assignedTo) },
              { projection: { fullName: 1, email: 1, avatar: 1, role: 1 } }
            );
            if (u) assignedUser = u;
          }

          const [activeDealsCount, openTasksCount] = await Promise.all([
            dealColl.countDocuments({ customerId: c._id, pipelineStage: { $nin: ['WON', 'LOST'] } }),
            cardColl.countDocuments({ customerId: c._id, isCompleted: { $ne: true } }),
          ]);

          return {
            ...c,
            assignedUser,
            activeDealsCount,
            openTasksCount,
          };
        })
      );

      res.json({
        data: enriched,
        pagination: {
          page: p,
          limit: lim,
          total,
          totalPages: Math.ceil(total / lim),
        },
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải danh sách khách hàng', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 3. KHÁCH HÀNG: Chi tiết 1 khách hàng kèm Deals, Kanban Cards, Activities
  // --------------------------------------------------------------------------
  router.get('/customers/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID khách hàng không hợp lệ' });

      const customer = await custColl.findOne({ _id: new ObjectId(id) });
      if (!customer) return res.status(404).json({ error: 'Không tìm thấy khách hàng' });

      let assignedUser = null;
      if (customer.assignedTo && ObjectId.isValid(customer.assignedTo)) {
        assignedUser = await userColl.findOne(
          { _id: new ObjectId(customer.assignedTo) },
          { projection: { fullName: 1, email: 1, avatar: 1, role: 1 } }
        );
      }

      const [deals, cards, activities] = await Promise.all([
        dealColl.find({ customerId: customer._id }).sort({ createdAt: -1 }).toArray(),
        cardColl.find({ customerId: customer._id }).sort({ createdAt: -1 }).toArray(),
        actColl.find({ customerId: customer._id }).sort({ createdAt: -1 }).toArray(),
      ]);

      res.json({
        ...customer,
        assignedUser,
        deals,
        cards,
        activities,
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lấy chi tiết khách hàng', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 4. KHÁCH HÀNG: ĐỔ DỮ LIỆU SANG KANBAN (PUSH TO KANBAN)
  // --------------------------------------------------------------------------
  router.post('/customers/:id/push-to-kanban', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID khách hàng không hợp lệ' });

      const customer = await custColl.findOne({ _id: new ObjectId(id) });
      if (!customer) return res.status(404).json({ error: 'Không tìm thấy khách hàng' });

      const board = await ensureDefaultCrmBoard();
      const colId = req.body.columnId && ObjectId.isValid(req.body.columnId) ? new ObjectId(req.body.columnId) : board.columns[0]._id;

      const title = req.body.title || `Triển khai & Chăm sóc định kỳ: ${customer.companyName}`;
      const description = req.body.description || `Đổ dữ liệu từ CRM - Khách hàng: ${customer.companyName} (${customer.code}). Liên hệ: ${customer.contactName || '--'} - ĐT: ${customer.phone || '--'}. Địa chỉ: ${customer.address || '--'}`;
      const priority = req.body.priority || (customer.customerTier === 'VIP' ? 'URGENT' : customer.customerTier === 'GOLD' ? 'HIGH' : 'MEDIUM');

      const now = new Date();
      const countInCol = await cardColl.countDocuments({ boardId: board._id, columnId: colId });

      const newCard = {
        boardId: board._id,
        columnId: colId,
        customerId: customer._id,
        customerCode: customer.code,
        customerName: customer.companyName,
        title: title.trim(),
        description: description.trim(),
        priority,
        startDate: now,
        dueDate: req.body.dueDate ? new Date(req.body.dueDate) : new Date(Date.now() + 3 * 86400000),
        position: countInCol + 1,
        isCompleted: false,
        completedAt: null,
        assignees: Array.isArray(req.body.assignees) && req.body.assignees.length > 0
          ? req.body.assignees.map(a => ({
            userId: a.userId && ObjectId.isValid(a.userId) ? new ObjectId(a.userId) : new ObjectId(req.user.id),
            name: a.name || req.user.name,
            avatar: a.avatar || '',
          }))
          : [{ userId: new ObjectId(req.user.id), name: req.user.name, avatar: req.user.avatar || '' }],
        checklists: Array.isArray(req.body.checklists) && req.body.checklists.length > 0
          ? req.body.checklists.map((c, i) => ({
            _id: c._id && ObjectId.isValid(c._id) ? new ObjectId(c._id) : new ObjectId(),
            title: String(c.title || '').trim(),
            isCompleted: Boolean(c.isCompleted),
            position: typeof c.position === 'number' ? c.position : i + 1,
          }))
          : [
            { _id: new ObjectId(), title: 'Liên hệ xác nhận nhu cầu với đầu mối khách hàng', isCompleted: false, position: 1 },
            { _id: new ObjectId(), title: 'Kiểm tra license / tài sản cần bàn giao', isCompleted: false, position: 2 },
            { _id: new ObjectId(), title: 'Ký biên bản nghiệm thu và hoàn tất', isCompleted: false, position: 3 },
          ],
        createdBy: new ObjectId(req.user.id),
        createdAt: now,
        updatedAt: now,
      };

      const result = await cardColl.insertOne(newCard);
      const inserted = { ...newCard, _id: result.insertedId.toString() };

      // Ghi activity
      await actColl.insertOne({
        customerId: customer._id,
        activityType: 'TASK',
        title: `Đã giao việc tạo thẻ Kanban: ${inserted.title}`,
        description: `Thẻ việc được tạo bởi ${req.user.name} trên bảng Kanban CRM`,
        scheduledAt: inserted.dueDate,
        completedAt: null,
        performedBy: req.user.id && ObjectId.isValid(req.user.id) ? new ObjectId(req.user.id) : new ObjectId(),
        status: 'PENDING',
        createdAt: now,
        updatedAt: now,
      });

      io.emit('crm:kanban_card_created', inserted);
      res.status(201).json(inserted);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi đổ dữ liệu sang Kanban', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 5. KHÁCH HÀNG: Tạo mới
  // --------------------------------------------------------------------------
  router.post('/customers', auth, async (req, res) => {
    try {
      const {
        companyName,
        contactName,
        email,
        phone,
        taxCode,
        address,
        website,
        industry,
        customerType = 'ENTERPRISE',
        customerTier = 'STANDARD',
        assignedTo,
        status = 'ACTIVE',
        contacts = [],
      } = req.body;

      if (!companyName || !companyName.trim()) {
        return res.status(400).json({ error: 'Tên công ty / khách hàng không được để trống' });
      }

      const cleanEmail = normalizeEmail(email);
      const cleanPhone = normalizePhone(phone);
      const cleanTax = taxCode ? taxCode.trim() : null;

      // Chống trùng lặp Mã số thuế (Docs/crm.md 4.1)
      if (cleanTax) {
        const existingTax = await custColl.findOne({ taxCode: cleanTax });
        if (existingTax) {
          return res.status(409).json({ error: 'Mã số thuế này đã tồn tại trên một khách hàng khác' });
        }
      }

      let code = req.body.code ? req.body.code.trim().toUpperCase() : null;
      if (!code) {
        const count = await custColl.countDocuments();
        code = `KH-${String(count + 1).padStart(3, '0')}`;
      }

      const existing = await custColl.findOne({ code });
      if (existing) {
        code = `KH-${Date.now().toString().slice(-4)}`;
      }

      const now = new Date();
      const newCustomer = {
        code,
        companyName: companyName.trim(),
        contactName: contactName ? contactName.trim() : null,
        email: cleanEmail,
        phone: cleanPhone,
        taxCode: cleanTax,
        address: address ? address.trim() : null,
        website: website ? website.trim() : null,
        industry: industry ? industry.trim() : null,
        customerType: ['ENTERPRISE', 'SME', 'INDIVIDUAL'].includes(customerType) ? customerType : 'ENTERPRISE',
        customerTier: ['STANDARD', 'SILVER', 'GOLD', 'VIP'].includes(customerTier) ? customerTier : 'STANDARD',
        assignedTo: assignedTo && ObjectId.isValid(assignedTo) ? new ObjectId(assignedTo) : req.user.id,
        status: ['PROSPECT', 'ACTIVE', 'INACTIVE'].includes(status) ? status : 'ACTIVE',
        contacts: Array.isArray(contacts)
          ? contacts.map((c) => ({
            _id: c._id && ObjectId.isValid(c._id) ? new ObjectId(c._id) : new ObjectId(),
            fullName: c.fullName || '',
            position: c.position || '',
            phone: c.phone || '',
            email: c.email || '',
            isPrimary: !!c.isPrimary,
          }))
          : [],
        createdAt: now,
        updatedAt: now,
      };

      const result = await custColl.insertOne(newCustomer);
      const inserted = { ...newCustomer, _id: result.insertedId.toString() };

      await actColl.insertOne({
        customerId: inserted._id,
        activityType: 'NOTE',
        title: 'Khởi tạo hồ sơ khách hàng',
        description: `Nhân sự ${req.user.name} đã thêm khách hàng ${inserted.companyName} (${inserted.code})`,
        scheduledAt: null,
        completedAt: now,
        performedBy: req.user.id,
        status: 'COMPLETED',
        createdAt: now,
        updatedAt: now,
      });

      io.emit('crm:customer_created', inserted);
      res.status(201).json(inserted);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo khách hàng', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 6. KHÁCH HÀNG: Cập nhật
  // --------------------------------------------------------------------------
  router.put('/customers/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID khách hàng không hợp lệ' });

      const updates = { ...req.body };
      delete updates._id;
      delete updates.createdAt;
      updates.updatedAt = new Date();

      if (updates.assignedTo && ObjectId.isValid(updates.assignedTo)) {
        updates.assignedTo = new ObjectId(updates.assignedTo);
      }

      if (updates.taxCode !== undefined) {
        updates.taxCode = updates.taxCode ? updates.taxCode.trim() : null;
        if (updates.taxCode) {
          const dupTax = await custColl.findOne({ _id: { $ne: new ObjectId(id) }, taxCode: updates.taxCode });
          if (dupTax) {
            return res.status(409).json({ error: 'Mã số thuế này đã tồn tại trên một khách hàng khác' });
          }
        }
      }

      if (Array.isArray(updates.contacts)) {
        updates.contacts = updates.contacts.map((c) => ({
          _id: c._id && ObjectId.isValid(c._id) ? new ObjectId(c._id) : new ObjectId(),
          fullName: c.fullName || '',
          position: c.position || '',
          phone: c.phone || '',
          email: c.email || '',
          isPrimary: !!c.isPrimary,
        }));
      }

      const result = await custColl.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updates },
        { returnDocument: 'after' }
      );

      if (!result) return res.status(404).json({ error: 'Không tìm thấy khách hàng để cập nhật' });

      io.emit('crm:customer_updated', result);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật khách hàng', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 7. KHÁCH HÀNG: Xóa
  // --------------------------------------------------------------------------
  router.delete('/customers/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID không hợp lệ' });

      const deleted = await custColl.findOneAndDelete({ _id: new ObjectId(id) });
      if (!deleted) return res.status(404).json({ error: 'Khách hàng không tồn tại' });

      io.emit('crm:customer_deleted', { id });
      res.json({ message: 'Xóa khách hàng thành công', id });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi xóa khách hàng', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 8. KANBAN (SUB-FEATURE): Lấy toàn bộ Board & Thẻ việc CRM
  // --------------------------------------------------------------------------
  router.get('/kanban', auth, async (req, res) => {
    try {
      const { customerId, scope = 'all' } = req.query;
      const board = await ensureDefaultCrmBoard();
      if (!board) return res.status(500).json({ error: 'Không tải được bảng Kanban' });

      const cardQuery = { boardId: board._id };
      if (customerId && ObjectId.isValid(customerId)) {
        cardQuery.customerId = new ObjectId(customerId);
      }

      // Phân quyền xem Kanban: Admin hoặc người có quyền có thể xem ALL, nhân viên thường chỉ xem cá nhân
      const userRole = (req.user?.role || '').toUpperCase();
      const canViewAll = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'DEPT_MANAGER', 'HR_MANAGER'].includes(userRole);

      // Nếu không có quyền xem tất cả, HOẶC người dùng có quyền nhưng chủ động chọn xem cá nhân (scope=me)
      if (!canViewAll || scope === 'me') {
        const myUserId = req.user?.id ? new ObjectId(req.user.id) : null;
        if (myUserId) {
          cardQuery.$or = [
            { 'assignees.userId': myUserId },
            { 'assignees.userId': String(myUserId) },
            { createdBy: myUserId },
            { createdBy: String(myUserId) },
          ];
        }
      }

      const cards = await cardColl.find(cardQuery).sort({ position: 1, createdAt: 1 }).toArray();

      res.json({
        board,
        columns: board.columns || [],
        tags: board.tags || [],
        cards,
        canViewAll,
        currentScope: canViewAll ? scope : 'me',
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lấy bảng Kanban CRM', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 9. KANBAN: Tạo thẻ việc mới
  // --------------------------------------------------------------------------
  router.post('/kanban/cards', auth, async (req, res) => {
    try {
      const {
        title,
        description,
        priority = 'MEDIUM',
        customerId,
        columnId,
        dueDate,
        assignees = [],
        checklists = [],
      } = req.body;

      if (!title || !title.trim()) {
        return res.status(400).json({ error: 'Tiêu đề công việc không được để trống' });
      }

      const board = await ensureDefaultCrmBoard();
      let targetColId = columnId && ObjectId.isValid(columnId) ? new ObjectId(columnId) : null;
      if (!targetColId && board.columns && board.columns.length > 0) {
        targetColId = board.columns[0]._id;
      }

      let customer = null;
      if (customerId && ObjectId.isValid(customerId)) {
        customer = await custColl.findOne({ _id: new ObjectId(customerId) });
      }

      const now = new Date();
      const countInCol = await cardColl.countDocuments({ boardId: board._id, columnId: targetColId });

      const newCard = {
        boardId: board._id,
        columnId: targetColId,
        customerId: customer ? customer._id : null,
        customerCode: customer ? customer.code : null,
        customerName: customer ? customer.companyName : null,
        title: title.trim(),
        description: description ? description.trim() : '',
        priority: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(priority) ? priority : 'MEDIUM',
        startDate: now,
        dueDate: dueDate ? new Date(dueDate) : null,
        position: countInCol + 1,
        isCompleted: false,
        completedAt: null,
        assignees: Array.isArray(assignees) && assignees.length > 0
          ? assignees.map((a) => ({
            userId: a.userId && ObjectId.isValid(a.userId) ? new ObjectId(a.userId) : new ObjectId(req.user.id),
            name: a.name || req.user.name,
            avatar: a.avatar || '',
          }))
          : [{ userId: new ObjectId(req.user.id), name: req.user.name, avatar: req.user.avatar || '' }],
        checklists: Array.isArray(checklists)
          ? checklists.map((item, i) => ({
            _id: item._id && ObjectId.isValid(item._id) ? new ObjectId(item._id) : new ObjectId(),
            title: item.title || '',
            isCompleted: !!item.isCompleted,
            position: typeof item.position === 'number' ? item.position : i + 1,
          }))
          : [],
        createdBy: new ObjectId(req.user.id),
        createdAt: now,
        updatedAt: now,
      };

      const result = await cardColl.insertOne(newCard);
      const inserted = { ...newCard, _id: result.insertedId.toString() };

      if (customer) {
        await actColl.insertOne({
          customerId: customer._id,
          activityType: 'TASK',
          title: `Tạo công việc Kanban: ${inserted.title}`,
          description: `Giao cho nhân sự thực hiện (Ưu tiên: ${inserted.priority})`,
          scheduledAt: inserted.dueDate,
          completedAt: null,
          performedBy: req.user.id && ObjectId.isValid(req.user.id) ? new ObjectId(req.user.id) : new ObjectId(),
          status: 'PENDING',
          createdAt: now,
          updatedAt: now,
        });
      }

      io.emit('crm:kanban_card_created', inserted);
      res.status(201).json(inserted);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo thẻ Kanban', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 10. KANBAN: Kéo thả / Chuyển cột thẻ việc (Realtime)
  // --------------------------------------------------------------------------
  router.put('/kanban/cards/:id/move', auth, async (req, res) => {
    try {
      const { id } = req.params;
      const columnId = req.body.columnId || req.body.targetColumnId;
      const position = req.body.position !== undefined ? req.body.position : req.body.targetPosition;

      if (!ObjectId.isValid(id) || !columnId || !ObjectId.isValid(columnId)) {
        return res.status(400).json({ error: 'ID thẻ hoặc ID cột không hợp lệ' });
      }

      const board = await ensureDefaultCrmBoard();
      const colObjId = new ObjectId(columnId);
      const matchedCol = board.columns.find((c) => String(c._id) === String(columnId));
      const isDoneCol = matchedCol && /Hoàn thành|Done/i.test(matchedCol.title);

      const now = new Date();
      const updateData = {
        columnId: colObjId,
        updatedAt: now,
      };

      if (typeof position === 'number') {
        updateData.position = position;
      }

      if (isDoneCol) {
        updateData.isCompleted = true;
        updateData.completedAt = now;
      } else {
        updateData.isCompleted = false;
        updateData.completedAt = null;
      }

      const updated = await cardColl.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updateData },
        { returnDocument: 'after' }
      );

      if (!updated) return res.status(404).json({ error: 'Không tìm thấy thẻ công việc' });

      if (isDoneCol && updated.customerId) {
        await actColl.insertOne({
          customerId: updated.customerId,
          activityType: 'TASK',
          title: `Hoàn tất công việc: ${updated.title}`,
          description: `Công việc trên Kanban đã được hoàn tất bởi ${req.user.name}`,
          scheduledAt: null,
          completedAt: now,
          performedBy: req.user.id,
          status: 'COMPLETED',
          createdAt: now,
          updatedAt: now,
        });
      }

      io.emit('crm:kanban_card_moved', updated);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi di chuyển thẻ Kanban', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 11. KANBAN: Cập nhật nội dung thẻ việc
  // --------------------------------------------------------------------------
  router.put('/kanban/cards/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID thẻ không hợp lệ' });

      const updates = { ...req.body };
      delete updates._id;
      delete updates.createdAt;
      updates.updatedAt = new Date();

      if (updates.columnId && ObjectId.isValid(updates.columnId)) {
        updates.columnId = new ObjectId(updates.columnId);
      }
      if (updates.customerId && ObjectId.isValid(updates.customerId)) {
        updates.customerId = new ObjectId(updates.customerId);
      }
      if (updates.dueDate) {
        updates.dueDate = new Date(updates.dueDate);
      }

      const updated = await cardColl.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updates },
        { returnDocument: 'after' }
      );

      if (!updated) return res.status(404).json({ error: 'Không tìm thấy thẻ' });

      io.emit('crm:kanban_card_updated', updated);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật thẻ', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 12. KANBAN: Xóa thẻ việc
  // --------------------------------------------------------------------------
  router.delete('/kanban/cards/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID thẻ không hợp lệ' });

      const deleted = await cardColl.findOneAndDelete({ _id: new ObjectId(id) });
      if (!deleted) return res.status(404).json({ error: 'Thẻ không tồn tại' });

      io.emit('crm:kanban_card_deleted', { id });
      res.json({ message: 'Đã xóa thẻ', id });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi xóa thẻ Kanban', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 13. DEALS: Quản lý Cơ hội & Hợp đồng
  // --------------------------------------------------------------------------
  router.get('/deals', auth, async (req, res) => {
    try {
      const { customerId, stage } = req.query;
      const query = { deletedAt: null };
      if (customerId && ObjectId.isValid(customerId)) query.customerId = new ObjectId(customerId);
      if (stage && stage !== 'ALL') query.pipelineStage = stage;

      const deals = await dealColl.find(query).sort({ expectedCloseDate: 1, createdAt: -1 }).toArray();

      const now = Date.now();
      const enriched = await Promise.all(
        deals.map(async (d) => {
          let customerName = 'Khách hàng';
          let customerCode = '';
          if (d.customerId && ObjectId.isValid(d.customerId)) {
            const c = await custColl.findOne({ _id: new ObjectId(d.customerId) }, { projection: { companyName: 1, code: 1 } });
            if (c) {
              customerName = c.companyName;
              customerCode = c.code;
            }
          }

          const enteredAt = d.stageEnteredAt || d.createdAt || new Date();
          const daysInStage = Math.max(0, Math.floor((now - new Date(enteredAt).getTime()) / 86400000));
          const rottingDays = d.rottingDays || 7;
          const isRotting = ['DISCOVERY', 'PROPOSAL', 'NEGOTIATION'].includes(d.pipelineStage) && daysInStage >= rottingDays;

          return {
            ...d,
            customerName,
            customerCode,
            daysInStage,
            rottingDays,
            isRotting,
          };
        })
      );

      res.json(enriched);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lấy danh sách Deals', details: err.message });
    }
  });

  router.post('/deals', auth, async (req, res) => {
    try {
      const { customerId, dealName, dealValue = 0, pipelineStage = 'DISCOVERY', probability, expectedCloseDate, note } = req.body;
      if (!customerId || !ObjectId.isValid(customerId)) return res.status(400).json({ error: 'ID khách hàng không hợp lệ' });
      if (!dealName || !dealName.trim()) return res.status(400).json({ error: 'Tên hợp đồng/cơ hội không được để trống' });

      const now = new Date();
      let decimalVal = null;
      try {
        decimalVal = Decimal128.fromString(String(dealValue || 0));
      } catch (e) {
        decimalVal = Decimal128.fromString('0');
      }

      const count = await dealColl.countDocuments();
      let code = req.body.code ? req.body.code.trim().toUpperCase() : `DEAL-${String(count + 1).padStart(3, '0')}`;
      const existingCode = await dealColl.findOne({ code });
      if (existingCode) code = `DEAL-${Date.now().toString().slice(-4)}`;

      // Xác suất mặc định theo Stage
      let prob = probability !== undefined ? Number(probability) : 40;
      if (probability === undefined) {
        if (pipelineStage === 'DISCOVERY') prob = 40;
        else if (pipelineStage === 'PROPOSAL') prob = 60;
        else if (pipelineStage === 'NEGOTIATION') prob = 80;
        else if (pipelineStage === 'WON') prob = 100;
        else if (pipelineStage === 'LOST') prob = 0;
      }

      const newDeal = {
        code,
        customerId: new ObjectId(customerId),
        leadId: req.body.leadId && ObjectId.isValid(req.body.leadId) ? new ObjectId(req.body.leadId) : null,
        dealName: dealName.trim(),
        dealValue: decimalVal,
        currency: 'VND',
        pipelineStage,
        probability: prob,
        expectedCloseDate: expectedCloseDate ? new Date(expectedCloseDate) : null,
        actualCloseDate: pipelineStage === 'WON' ? now : null,
        assignedTo: req.body.assignedTo && ObjectId.isValid(req.body.assignedTo) ? new ObjectId(req.body.assignedTo) : new ObjectId(req.user.id),
        lostReason: pipelineStage === 'LOST' ? (req.body.lostReason || null) : null,
        note: note ? note.trim() : '',
        stageEnteredAt: now,
        rottingDays: 7,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      const result = await dealColl.insertOne(newDeal);
      const inserted = { ...newDeal, _id: result.insertedId };

      io.to('crm_room').emit('crm:deal_created', inserted);
      res.status(201).json(inserted);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo Deal', details: err.message });
    }
  });

  // Stage Gate Transition & Lịch sử chuyển Stage (Docs/crm.md 4.2 & 5.1)
  router.put('/deals/:id/stage', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Deal không hợp lệ' });

      const { stage, lostReason, note } = req.body;
      const ALLOWED_STAGES = ['DISCOVERY', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];
      if (!ALLOWED_STAGES.includes(stage)) {
        return res.status(400).json({ error: 'Giai đoạn (Stage) không hợp lệ: ' + stage });
      }

      const deal = await dealColl.findOne({ _id: new ObjectId(id) });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy Deal' });

      // Stage gate 1: Chuyển sang LOST bắt buộc phải có lý do thua (Docs/crm.md 4.2)
      if (stage === 'LOST') {
        if (!lostReason || !lostReason.trim()) {
          return res.status(400).json({ error: 'Khi chuyển sang Thất bại (LOST), bắt buộc phải nhập lý do thua (Lost Reason)' });
        }
      }

      const now = new Date();
      const prevStageTime = deal.stageEnteredAt || deal.createdAt || now;
      const durationSeconds = Math.max(0, Math.round((now.getTime() - new Date(prevStageTime).getTime()) / 1000));

      // Ghi lịch sử chuyển stage kèm duration_seconds ở cột trước đó (Docs/crm.md 4.2)
      await stageHistoryColl.insertOne({
        dealId: deal._id,
        fromStage: deal.pipelineStage,
        toStage: stage,
        durationSeconds,
        changedBy: new ObjectId(req.user.id),
        changedAt: now,
        note: (stage === 'LOST' ? lostReason : note) || null,
      });

      const updates = {
        pipelineStage: stage,
        stageEnteredAt: now,
        updatedAt: now,
      };

      // Xác suất & logic đóng deal WON / LOST
      if (stage === 'DISCOVERY') updates.probability = 40;
      else if (stage === 'PROPOSAL') updates.probability = 60;
      else if (stage === 'NEGOTIATION') updates.probability = 80;
      else if (stage === 'WON') {
        updates.probability = 100;
        updates.actualCloseDate = now;
        updates.lostReason = null;
        // Chuyển Customer từ PROSPECT sang ACTIVE/CUSTOMER (Docs/crm.md 3.1)
        if (deal.customerId) {
          await custColl.updateOne(
            { _id: new ObjectId(deal.customerId) },
            { $set: { status: 'ACTIVE', updatedAt: now } }
          );
        }
      } else if (stage === 'LOST') {
        updates.probability = 0;
        updates.lostReason = lostReason.trim();
      }

      const updatedDeal = await dealColl.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updates },
        { returnDocument: 'after' }
      );

      io.to('crm_room').emit('crm:deal_stage_changed', {
        dealId: id,
        fromStage: deal.pipelineStage,
        toStage: stage,
        deal: updatedDeal,
      });
      res.json(updatedDeal);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật giai đoạn Deal', details: err.message });
    }
  });

  // Lịch sử chuyển stage của Deal
  router.get('/deals/:id/histories', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Deal không hợp lệ' });
      const histories = await stageHistoryColl.find({ dealId: new ObjectId(id) }).sort({ changedAt: -1 }).toArray();
      res.json(histories);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lấy lịch sử chuyển giai đoạn', details: err.message });
    }
  });

  router.put('/deals/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Deal không hợp lệ' });

      const updates = { ...req.body };
      delete updates._id;
      delete updates.createdAt;
      updates.updatedAt = new Date();
      if (updates.dealValue !== undefined) {
        try {
          updates.dealValue = Decimal128.fromString(String(updates.dealValue || 0));
        } catch (e) {
          updates.dealValue = Decimal128.fromString('0');
        }
      }
      if (updates.assignedTo && ObjectId.isValid(updates.assignedTo)) {
        updates.assignedTo = new ObjectId(updates.assignedTo);
      }
      if (updates.customerId && ObjectId.isValid(updates.customerId)) {
        updates.customerId = new ObjectId(updates.customerId);
      }
      if (updates.expectedCloseDate) updates.expectedCloseDate = new Date(updates.expectedCloseDate);

      const result = await dealColl.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updates },
        { returnDocument: 'after' }
      );
      if (!result) return res.status(404).json({ error: 'Không tìm thấy Deal' });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật Deal', details: err.message });
    }
  });

  router.delete('/deals/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Deal không hợp lệ' });

      const result = await dealColl.deleteOne({ _id: new ObjectId(id) });
      if (result.deletedCount === 0) return res.status(404).json({ error: 'Không tìm thấy Deal' });

      io.to('crm_room').emit('crm:deal_deleted', { id });
      res.json({ message: 'Xóa Deal thành công', id });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi xóa Deal', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 14. LEADS: Quản lý Khách hàng tiềm năng (Docs/crm.md 3.1 & 4.1)
  // --------------------------------------------------------------------------
  router.get('/leads', auth, async (req, res) => {
    try {
      const { status, search, source, assignedTo } = req.query;
      const query = { deletedAt: null };

      if (status && status !== 'ALL') {
        query.status = status;
      }
      if (source && source !== 'ALL') {
        query.source = source;
      }
      if (assignedTo && ObjectId.isValid(assignedTo)) {
        query.assignedTo = new ObjectId(assignedTo);
      }
      if (search && search.trim()) {
        const regex = new RegExp(search.trim(), 'i');
        query.$or = [
          { fullName: regex },
          { company: regex },
          { email: regex },
          { phone: regex },
          { code: regex },
        ];
      }

      const leads = await leadColl.find(query).sort({ createdAt: -1 }).toArray();

      const enriched = await Promise.all(
        leads.map(async (l) => {
          let assignedUser = null;
          if (l.assignedTo && ObjectId.isValid(l.assignedTo)) {
            const u = await userColl.findOne({ _id: new ObjectId(l.assignedTo) }, { projection: { fullName: 1, email: 1, avatar: 1 } });
            if (u) assignedUser = u;
          }
          let convertedCustomer = null;
          if (l.convertedCustomerId && ObjectId.isValid(l.convertedCustomerId)) {
            const c = await custColl.findOne({ _id: new ObjectId(l.convertedCustomerId) }, { projection: { companyName: 1, code: 1 } });
            if (c) convertedCustomer = c;
          }
          return {
            ...l,
            assignedUser,
            convertedCustomer,
          };
        })
      );

      // Thống kê Leads theo trạng thái
      const [total, newCount, contactedCount, qualifiedCount, disqualifiedCount, convertedCount] = await Promise.all([
        leadColl.countDocuments({ deletedAt: null }),
        leadColl.countDocuments({ deletedAt: null, status: 'NEW' }),
        leadColl.countDocuments({ deletedAt: null, status: 'CONTACTED' }),
        leadColl.countDocuments({ deletedAt: null, status: 'QUALIFIED' }),
        leadColl.countDocuments({ deletedAt: null, status: 'DISQUALIFIED' }),
        leadColl.countDocuments({ deletedAt: null, status: 'CONVERTED' }),
      ]);

      res.json({
        leads: enriched,
        stats: {
          total,
          new: newCount,
          contacted: contactedCount,
          qualified: qualifiedCount,
          disqualified: disqualifiedCount,
          converted: convertedCount,
        },
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lấy danh sách Lead', details: err.message });
    }
  });

  router.post('/leads', auth, async (req, res) => {
    try {
      const {
        fullName,
        company,
        email,
        phone,
        jobTitle,
        source = 'OTHER',
        estimatedBudget = 0,
        assignedTo,
        note,
      } = req.body;

      if (!fullName || !fullName.trim()) {
        return res.status(400).json({ error: 'Họ và tên khách tiềm năng không được để trống' });
      }

      const cleanEmail = normalizeEmail(email);
      const cleanPhone = normalizePhone(phone);

      // Chống trùng lặp email hoặc phone trên Lead đang mở (deletedAt IS NULL AND isConverted = FALSE) (Docs/crm.md 4.1)
      if (cleanEmail) {
        const dupEmail = await leadColl.findOne({
          email: cleanEmail,
          deletedAt: null,
          isConverted: { $ne: true },
        });
        if (dupEmail) {
          return res.status(409).json({ error: `Khách hàng tiềm năng với email ${cleanEmail} đã tồn tại trong hệ thống (Mã: ${dupEmail.code || dupEmail._id})` });
        }
      }

      if (cleanPhone) {
        const dupPhone = await leadColl.findOne({
          phone: cleanPhone,
          deletedAt: null,
          isConverted: { $ne: true },
        });
        if (dupPhone) {
          return res.status(409).json({ error: `Khách hàng tiềm năng với số điện thoại ${cleanPhone} đã tồn tại trong hệ thống (Mã: ${dupPhone.code || dupPhone._id})` });
        }
      }

      const count = await leadColl.countDocuments();
      let code = req.body.code ? req.body.code.trim().toUpperCase() : `LEAD-${String(count + 1).padStart(3, '0')}`;
      const existingCode = await leadColl.findOne({ code });
      if (existingCode) code = `LEAD-${Date.now().toString().slice(-4)}`;

      let decimalBudget = null;
      try {
        decimalBudget = Decimal128.fromString(String(estimatedBudget || 0));
      } catch (e) {
        decimalBudget = Decimal128.fromString('0');
      }

      const now = new Date();
      const newLead = {
        code,
        fullName: fullName.trim(),
        company: company ? company.trim() : null,
        email: cleanEmail,
        phone: cleanPhone,
        jobTitle: jobTitle ? jobTitle.trim() : null,
        source: ['WEBSITE', 'FACEBOOK', 'GOOGLE_ADS', 'REFERRAL', 'EVENT', 'COLD_CALL', 'OTHER'].includes(source) ? source : 'OTHER',
        estimatedBudget: decimalBudget,
        status: 'NEW',
        disqualifiedReason: null,
        assignedTo: assignedTo && ObjectId.isValid(assignedTo) ? new ObjectId(assignedTo) : new ObjectId(req.user.id),
        isConverted: false,
        convertedAt: null,
        convertedCustomerId: null,
        convertedContactId: null,
        convertedDealId: null,
        note: note ? note.trim() : null,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      const result = await leadColl.insertOne(newLead);
      const inserted = { ...newLead, _id: result.insertedId };

      io.to('crm_room').emit('crm:lead_created', inserted);
      res.status(201).json(inserted);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo Lead', details: err.message });
    }
  });

  router.put('/leads/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Lead không hợp lệ' });

      const existing = await leadColl.findOne({ _id: new ObjectId(id) });
      if (!existing) return res.status(404).json({ error: 'Không tìm thấy Lead' });

      if (existing.isConverted) {
        return res.status(400).json({ error: 'Lead đã được chuyển đổi thành khách hàng, không thể chỉnh sửa trực tiếp' });
      }

      const updates = { ...req.body };
      delete updates._id;
      delete updates.createdAt;
      delete updates.isConverted;
      delete updates.convertedAt;
      delete updates.convertedCustomerId;
      updates.updatedAt = new Date();

      if (updates.email !== undefined) updates.email = normalizeEmail(updates.email);
      if (updates.phone !== undefined) updates.phone = normalizePhone(updates.phone);

      // Kiểm tra trùng lặp nếu email hoặc phone được đổi
      if (updates.email && updates.email !== existing.email) {
        const dup = await leadColl.findOne({
          _id: { $ne: existing._id },
          email: updates.email,
          deletedAt: null,
          isConverted: { $ne: true },
        });
        if (dup) return res.status(409).json({ error: `Email ${updates.email} đã được sử dụng bởi Lead khác` });
      }

      if (updates.phone && updates.phone !== existing.phone) {
        const dup = await leadColl.findOne({
          _id: { $ne: existing._id },
          phone: updates.phone,
          deletedAt: null,
          isConverted: { $ne: true },
        });
        if (dup) return res.status(409).json({ error: `Số điện thoại ${updates.phone} đã được sử dụng bởi Lead khác` });
      }

      if (updates.estimatedBudget !== undefined) {
        try {
          updates.estimatedBudget = Decimal128.fromString(String(updates.estimatedBudget || 0));
        } catch (e) {
          updates.estimatedBudget = Decimal128.fromString('0');
        }
      }

      if (updates.assignedTo && ObjectId.isValid(updates.assignedTo)) {
        updates.assignedTo = new ObjectId(updates.assignedTo);
      }

      const updated = await leadColl.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: updates },
        { returnDocument: 'after' }
      );

      io.to('crm_room').emit('crm:lead_updated', updated);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật Lead', details: err.message });
    }
  });

  // Đánh dấu Lead không đạt (Disqualify Lead - Docs/crm.md 3.1)
  router.post('/leads/:id/disqualify', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Lead không hợp lệ' });

      const { disqualifiedReason } = req.body;
      if (!disqualifiedReason || !disqualifiedReason.trim()) {
        return res.status(400).json({ error: 'Vui lòng nhập lý do không đạt yêu cầu (Disqualified Reason)' });
      }

      const lead = await leadColl.findOne({ _id: new ObjectId(id) });
      if (!lead) return res.status(404).json({ error: 'Không tìm thấy Lead' });

      if (lead.isConverted) {
        return res.status(400).json({ error: 'Lead đã được chuyển đổi, không thể đánh dấu không đạt' });
      }

      const now = new Date();
      const updated = await leadColl.findOneAndUpdate(
        { _id: new ObjectId(id) },
        {
          $set: {
            status: 'DISQUALIFIED',
            disqualifiedReason: disqualifiedReason.trim(),
            updatedAt: now,
          },
        },
        { returnDocument: 'after' }
      );

      // Ghi log Activity
      await actColl.insertOne({
        leadId: lead._id,
        customerId: null,
        dealId: null,
        activityType: 'NOTE',
        title: 'Đánh dấu Lead không đạt yêu cầu',
        description: disqualifiedReason.trim(),
        scheduledAt: null,
        completedAt: now,
        performedBy: new ObjectId(req.user.id),
        status: 'COMPLETED',
        outcome: disqualifiedReason.trim(),
        createdAt: now,
        updatedAt: now,
      });

      io.to('crm_room').emit('crm:lead_updated', updated);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi đánh dấu Lead không đạt', details: err.message });
    }
  });

  // Chuyển đổi Lead thành Customer + Contact + Deal (Convert Lead Flow - Docs/crm.md 3.1 & 4.2)
  router.post('/leads/:id/convert', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Lead không hợp lệ' });

      const lead = await leadColl.findOne({ _id: new ObjectId(id) });
      if (!lead) return res.status(404).json({ error: 'Không tìm thấy Lead' });

      // Chống convert lặp theo Docs/crm.md 4.2
      if (lead.isConverted) {
        return res.status(400).json({ error: 'Lead này đã được chuyển đổi trước đó, không thể chuyển đổi lặp lại' });
      }

      const {
        customerId,
        customerName,
        dealName,
        dealValue,
        expectedCloseDate,
      } = req.body;

      const now = new Date();
      let targetCustomer = null;

      // 1. Khách Hàng (Account)
      if (customerId && ObjectId.isValid(customerId)) {
        targetCustomer = await custColl.findOne({ _id: new ObjectId(customerId) });
      }

      if (!targetCustomer) {
        const countCust = await custColl.countDocuments();
        let codeCust = `KH-${String(countCust + 1).padStart(3, '0')}`;
        const existingCust = await custColl.findOne({ code: codeCust });
        if (existingCust) codeCust = `KH-${Date.now().toString().slice(-4)}`;

        const contactId = new ObjectId();
        const newCustDoc = {
          code: codeCust,
          companyName: (customerName || lead.company || lead.fullName).trim(),
          contactName: lead.fullName,
          email: lead.email,
          phone: lead.phone,
          taxCode: null,
          address: null,
          website: null,
          industry: null,
          customerType: lead.company ? 'ENTERPRISE' : 'INDIVIDUAL',
          customerTier: 'STANDARD',
          assignedTo: lead.assignedTo || new ObjectId(req.user.id),
          status: 'PROSPECT',
          contacts: [
            {
              _id: contactId,
              fullName: lead.fullName,
              position: lead.jobTitle || 'Đại diện liên hệ',
              phone: lead.phone,
              email: lead.email,
              isPrimary: true,
              createdAt: now,
              updatedAt: now,
            },
          ],
          createdAt: now,
          updatedAt: now,
        };

        const custRes = await custColl.insertOne(newCustDoc);
        targetCustomer = { ...newCustDoc, _id: custRes.insertedId };
      }

      // 2. Cơ Hội (Deal) ở giai đoạn đầu tiên DISCOVERY (Docs/crm.md 3.1)
      const countDeals = await dealColl.countDocuments();
      let codeDeal = `DEAL-${String(countDeals + 1).padStart(3, '0')}`;
      const existingDeal = await dealColl.findOne({ code: codeDeal });
      if (existingDeal) codeDeal = `DEAL-${Date.now().toString().slice(-4)}`;

      let val = null;
      try {
        val = Decimal128.fromString(String(dealValue !== undefined ? dealValue : (lead.estimatedBudget || 0)));
      } catch (e) {
        val = Decimal128.fromString('0');
      }

      const primaryContact = (targetCustomer.contacts && targetCustomer.contacts.length > 0)
        ? targetCustomer.contacts[0]
        : null;

      const newDealDoc = {
        code: codeDeal,
        customerId: targetCustomer._id,
        leadId: lead._id,
        dealName: (dealName || `Cơ hội: ${targetCustomer.companyName}`).trim(),
        dealValue: val,
        currency: 'VND',
        pipelineStage: 'DISCOVERY',
        probability: 40,
        expectedCloseDate: expectedCloseDate ? new Date(expectedCloseDate) : new Date(Date.now() + 30 * 86400000),
        actualCloseDate: null,
        assignedTo: lead.assignedTo || new ObjectId(req.user.id),
        lostReason: null,
        note: lead.note || `Chuyển đổi từ khách hàng tiềm năng ${lead.fullName}`,
        stageEnteredAt: now,
        rottingDays: 7,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      const dealRes = await dealColl.insertOne(newDealDoc);
      const targetDeal = { ...newDealDoc, _id: dealRes.insertedId };

      // 3. Cập nhật Lead: isConverted = true, status = 'CONVERTED' (Docs/crm.md 3.1 & 4.2)
      const updatedLead = await leadColl.findOneAndUpdate(
        { _id: lead._id },
        {
          $set: {
            isConverted: true,
            status: 'CONVERTED',
            convertedAt: now,
            convertedCustomerId: targetCustomer._id,
            convertedContactId: primaryContact ? primaryContact._id : null,
            convertedDealId: targetDeal._id,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' }
      );

      // 4. Lịch sử chuyển stage ban đầu
      await stageHistoryColl.insertOne({
        dealId: targetDeal._id,
        fromStage: null,
        toStage: 'DISCOVERY',
        durationSeconds: 0,
        changedBy: new ObjectId(req.user.id),
        changedAt: now,
        note: `Khởi tạo Deal từ việc chuyển đổi Lead ${lead.fullName}`,
      });

      // 5. Ghi nhận Activity
      await actColl.insertOne({
        leadId: lead._id,
        customerId: targetCustomer._id,
        dealId: targetDeal._id,
        activityType: 'NOTE',
        title: 'Chuyển đổi Lead thành công',
        description: `Đã tạo Khách hàng [${targetCustomer.companyName}] và Cơ hội [${targetDeal.dealName}]`,
        scheduledAt: null,
        completedAt: now,
        performedBy: new ObjectId(req.user.id),
        status: 'COMPLETED',
        outcome: 'Lead đã đủ điều kiện và được chuyển đổi thành công sang quy trình bán hàng',
        createdAt: now,
        updatedAt: now,
      });

      io.to('crm_room').emit('crm:lead_converted', { lead: updatedLead, customer: targetCustomer, deal: targetDeal });
      io.to('crm_room').emit('crm:customer_created', targetCustomer);
      io.to('crm_room').emit('crm:deal_created', targetDeal);

      res.json({
        message: 'Chuyển đổi Lead thành công!',
        lead: updatedLead,
        customer: targetCustomer,
        deal: targetDeal,
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi chuyển đổi Lead', details: err.message });
    }
  });

  router.delete('/leads/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Lead không hợp lệ' });

      // Soft delete theo Docs/crm.md 4.2
      const updated = await leadColl.findOneAndUpdate(
        { _id: new ObjectId(id) },
        { $set: { deletedAt: new Date(), updatedAt: new Date() } },
        { returnDocument: 'after' }
      );
      if (!updated) return res.status(404).json({ error: 'Không tìm thấy Lead' });

      io.to('crm_room').emit('crm:lead_deleted', { id });
      res.json({ message: 'Xóa Lead thành công', id });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi xóa Lead', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 15. ACTIVITIES: Nhật ký chăm sóc khách hàng
  // --------------------------------------------------------------------------
  router.get('/activities', auth, async (req, res) => {
    try {
      const { customerId, dealId, leadId } = req.query;
      const query = { deletedAt: null };
      if (customerId && ObjectId.isValid(customerId)) query.customerId = new ObjectId(customerId);
      if (dealId && ObjectId.isValid(dealId)) query.dealId = new ObjectId(dealId);
      if (leadId && ObjectId.isValid(leadId)) query.leadId = new ObjectId(leadId);

      const activities = await actColl.find(query).sort({ createdAt: -1 }).limit(100).toArray();
      res.json(activities);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lấy nhật ký tương tác', details: err.message });
    }
  });

  router.post('/activities', auth, async (req, res) => {
    try {
      const { customerId, dealId, leadId, activityType = 'NOTE', title, description, scheduledAt, dueDate } = req.body;
      if (!title || !title.trim()) return res.status(400).json({ error: 'Tiêu đề nhật ký không được để trống' });
      if (!customerId && !dealId && !leadId) {
        return res.status(400).json({ error: 'Hoạt động phải gắn với tối thiểu 1 đối tượng: Lead, Khách Hàng hoặc Deal (Docs/crm.md 2)' });
      }

      const now = new Date();
      const newAct = {
        customerId: customerId && ObjectId.isValid(customerId) ? new ObjectId(customerId) : null,
        dealId: dealId && ObjectId.isValid(dealId) ? new ObjectId(dealId) : null,
        leadId: leadId && ObjectId.isValid(leadId) ? new ObjectId(leadId) : null,
        activityType,
        title: title.trim(),
        description: description ? description.trim() : '',
        scheduledAt: scheduledAt ? new Date(scheduledAt) : (dueDate ? new Date(dueDate) : null),
        dueDate: dueDate ? new Date(dueDate) : null,
        completedAt: ['NOTE', 'CALL'].includes(activityType) ? now : null,
        performedBy: new ObjectId(req.user.id),
        status: ['NOTE', 'CALL'].includes(activityType) ? 'COMPLETED' : 'PENDING',
        outcome: null,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      const result = await actColl.insertOne(newAct);
      const inserted = { ...newAct, _id: result.insertedId };
      io.to('crm_room').emit('crm:activity_created', inserted);
      res.status(201).json(inserted);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi ghi nhật ký', details: err.message });
    }
  });

  router.put('/activities/:id/complete', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Activity không hợp lệ' });
      const { outcome } = req.body;
      const now = new Date();
      const updated = await actColl.findOneAndUpdate(
        { _id: new ObjectId(id) },
        {
          $set: {
            status: 'COMPLETED',
            outcome: outcome ? outcome.trim() : null,
            completedAt: now,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' }
      );
      if (!updated) return res.status(404).json({ error: 'Không tìm thấy Activity' });

      io.to('crm_room').emit('crm:activity_updated', updated);
      res.json(updated);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật hoàn thành activity', details: err.message });
    }
  });

  // --------------------------------------------------------------------------
  // 15. STAFF: Danh sách nhân sự phụ trách (dùng cho dropdown CRM/Kanban)
  // --------------------------------------------------------------------------
  router.get('/staff', auth, async (req, res) => {
    try {
      const staffList = await userColl
        .find(
          { status: { $ne: 'SUSPENDED' } },
          { projection: { fullName: 1, email: 1, role: 1, avatar: 1, 'employee.department': 1 } }
        )
        .sort({ fullName: 1 })
        .toArray();

      res.json(
        staffList.map((s) => ({
          id: s._id,
          name: s.fullName,
          email: s.email,
          role: s.role,
          avatar: s.avatar || '',
          department: s.employee?.department?.name || '',
        }))
      );
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải danh sách nhân viên', details: err.message });
    }
  });

  return router;
};
