const express = require('express');
const { ObjectId, Decimal128 } = require('mongodb');

module.exports = function crmRoutes(db, io) {
  const router = express.Router();

  const custColl = db.collection('crmCustomers');
  const dealColl = db.collection('crmDeals');
  const actColl = db.collection('crmActivities');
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
      if (custCount > 0 && !force) {
        return;
      }

      if (force) {
        await custColl.deleteMany({});
        await dealColl.deleteMany({});
        await actColl.deleteMany({});
        await cardColl.deleteMany({});
      }

      const now = new Date();
      const adminUser = (await userColl.findOne({ role: 'SUPER_ADMIN' })) || (await userColl.findOne({}));
      const adminId = adminUser ? adminUser._id : new ObjectId();
      const adminName = adminUser ? adminUser.fullName : 'Nguyễn Quản Trị';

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
      const sampleDeals = [
        {
          customerId: c1Id,
          dealName: 'Hợp Đồng Cung Cấp Nền Tảng DatVietSo ERP Toàn Doanh Nghiệp',
          dealValue: 350000000,
          currency: 'VND',
          pipelineStage: 'NEGOTIATION',
          probability: 80,
          expectedCloseDate: new Date(Date.now() + 15 * 86400000),
          assignedTo: adminId,
          note: 'Đã hoàn tất demo giải pháp, đang thương thảo chiết khấu triển khai phân hệ nhân sự',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c1Id,
          dealName: 'Gia hạn License Pool Microsoft 365 E5 (200 Users)',
          dealValue: 240000000,
          currency: 'VND',
          pipelineStage: 'PROPOSAL',
          probability: 70,
          expectedCloseDate: new Date(Date.now() + 20 * 86400000),
          assignedTo: adminId,
          note: 'Báo giá gói Enterprise bảo mật nâng cao',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c2Id,
          dealName: 'Gói Bản Quyền License Windows Server & Máy Trạm (50 Users)',
          dealValue: 180000000,
          currency: 'VND',
          pipelineStage: 'PROPOSAL',
          probability: 60,
          expectedCloseDate: new Date(Date.now() + 25 * 86400000),
          assignedTo: adminId,
          note: 'Khách hàng yêu cầu kiểm tra kỹ xuất xứ bản quyền và chính sách bảo hành',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c3Id,
          dealName: 'Phần Mềm Quản Lý Tồn Kho & Chuỗi Cung Ứng Dược',
          dealValue: 120000000,
          currency: 'VND',
          pipelineStage: 'DISCOVERY',
          probability: 40,
          expectedCloseDate: new Date(Date.now() + 45 * 86400000),
          assignedTo: adminId,
          note: 'Đang gửi tài liệu khảo sát yêu cầu đặc thù ngành dược phẩm',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c4Id,
          dealName: 'Triển Khai Hệ Thống Giám Sát Bản Quyền & Định Danh IAM Cấp Ngân Hàng',
          dealValue: 850000000,
          currency: 'VND',
          pipelineStage: 'NEGOTIATION',
          probability: 85,
          expectedCloseDate: new Date(Date.now() + 10 * 86400000),
          assignedTo: adminId,
          note: 'Hồ sơ pháp lý và kiểm toán bảo mật đã được Hội đồng công nghệ thông qua',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c4Id,
          dealName: 'Gói Chứng Chỉ SSL EV & HSM Bảo Mật Cao Cấp',
          dealValue: 190000000,
          currency: 'VND',
          pipelineStage: 'WON',
          probability: 100,
          expectedCloseDate: new Date(Date.now() - 5 * 86400000),
          actualCloseDate: new Date(Date.now() - 5 * 86400000),
          assignedTo: adminId,
          note: 'Đã hoàn tất thanh toán đợt 1',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c5Id,
          dealName: 'Hợp Đồng Cung Cấp License Máy POS & Đồng Bộ Dữ Liệu Thời Gian Thực',
          dealValue: 270000000,
          currency: 'VND',
          pipelineStage: 'WON',
          probability: 100,
          expectedCloseDate: new Date(Date.now() - 10 * 86400000),
          actualCloseDate: new Date(Date.now() - 10 * 86400000),
          assignedTo: adminId,
          note: 'Bàn giao 35 bộ key bản quyền hệ thống siêu thị',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c7Id,
          dealName: 'Hệ Thống Lưu Trữ Hình Ảnh Y Khoa PACS & Bàn Giao Thiết Bị Số',
          dealValue: 420000000,
          currency: 'VND',
          pipelineStage: 'PROPOSAL',
          probability: 65,
          expectedCloseDate: new Date(Date.now() + 30 * 86400000),
          assignedTo: adminId,
          note: 'Chờ duyệt ngân sách trang thiết bị bệnh viện quý mới',
          createdAt: now,
          updatedAt: now,
        },
      ];

      await dealColl.insertMany(sampleDeals);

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
          activityType: 'MEETING',
          title: 'Họp thống nhất tiến độ triển khai ERP với CTO Trần Quốc Tuấn',
          description: 'Đôi bên thống nhất bắt đầu giai đoạn 1 từ ngày 01 tháng sau',
          scheduledAt: new Date(Date.now() - 2 * 86400000),
          completedAt: new Date(Date.now() - 2 * 86400000),
          performedBy: adminId,
          status: 'COMPLETED',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c2Id,
          activityType: 'CALL',
          title: 'Tư vấn lựa chọn gói License Pool phù hợp quy mô doanh nghiệp',
          description: 'Khách hàng dự định nâng cấp thêm 20 máy trạm vào quý tới',
          scheduledAt: new Date(Date.now() - 1 * 86400000),
          completedAt: new Date(Date.now() - 1 * 86400000),
          performedBy: adminId,
          status: 'COMPLETED',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c4Id,
          activityType: 'MEETING',
          title: 'Thuyết trình giải pháp Quản trị danh tính IAM với Khối CNTT Ngân Hàng',
          description: 'Hội đồng công nghệ đánh giá cao tính năng phân quyền linh động PBAC',
          scheduledAt: new Date(Date.now() - 4 * 86400000),
          completedAt: new Date(Date.now() - 4 * 86400000),
          performedBy: adminId,
          status: 'COMPLETED',
          createdAt: now,
          updatedAt: now,
        },
        {
          customerId: c5Id,
          activityType: 'NOTE',
          title: 'Khách hàng hoàn tất thanh toán hợp đồng License đợt 1',
          description: 'Kế toán đã nhận đủ 270.000.000 ₫ từ VinEco Mart',
          scheduledAt: null,
          completedAt: now,
          performedBy: adminId,
          status: 'COMPLETED',
          createdAt: now,
          updatedAt: now,
        },
      ];

      await actColl.insertMany(sampleActivities);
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
      const [totalCustomers, vipCustomers, activeCustomers, deals, totalTasks, doneTasks] = await Promise.all([
        custColl.countDocuments(),
        custColl.countDocuments({ customerTier: 'VIP' }),
        custColl.countDocuments({ status: 'ACTIVE' }),
        dealColl.find({}).toArray(),
        cardColl.countDocuments(),
        cardColl.countDocuments({ isCompleted: true }),
      ]);

      let totalDealValue = 0;
      let wonDealValue = 0;
      for (const d of deals) {
        const val = Number(d.dealValue) || 0;
        totalDealValue += val;
        if (d.pipelineStage === 'WON') wonDealValue += val;
      }

      res.json({
        totalCustomers,
        vipCustomers,
        activeCustomers,
        totalDeals: deals.length,
        totalDealValue,
        wonDealValue,
        totalTasks,
        openTasks: totalTasks - doneTasks,
        doneTasks,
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
        email: email ? email.trim() : null,
        phone: phone ? phone.trim() : null,
        taxCode: taxCode ? taxCode.trim() : null,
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
        customerId: result.insertedId,
        activityType: 'NOTE',
        title: 'Khởi tạo hồ sơ khách hàng',
        description: `Nhân sự ${req.user.name} đã thêm khách hàng ${inserted.companyName} (${inserted.code})`,
        scheduledAt: null,
        completedAt: now,
        performedBy: req.user.id && ObjectId.isValid(req.user.id) ? new ObjectId(req.user.id) : new ObjectId(),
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
      const { customerId } = req.query;
      const board = await ensureDefaultCrmBoard();
      if (!board) return res.status(500).json({ error: 'Không tải được bảng Kanban' });

      const cardQuery = { boardId: board._id };
      if (customerId && ObjectId.isValid(customerId)) {
        cardQuery.customerId = new ObjectId(customerId);
      }

      const cards = await cardColl.find(cardQuery).sort({ position: 1, createdAt: 1 }).toArray();

      res.json({
        board,
        columns: board.columns || [],
        tags: board.tags || [],
        cards,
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
      const query = {};
      if (customerId && ObjectId.isValid(customerId)) query.customerId = new ObjectId(customerId);
      if (stage && stage !== 'ALL') query.pipelineStage = stage;

      const deals = await dealColl.find(query).sort({ expectedCloseDate: 1, createdAt: -1 }).toArray();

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
          return { ...d, customerName, customerCode };
        })
      );

      res.json(enriched);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lấy danh sách Deals', details: err.message });
    }
  });

  router.post('/deals', auth, async (req, res) => {
    try {
      const { customerId, dealName, dealValue = 0, pipelineStage = 'DISCOVERY', probability = 50, expectedCloseDate, note } = req.body;
      if (!customerId || !ObjectId.isValid(customerId)) return res.status(400).json({ error: 'ID khách hàng không hợp lệ' });
      if (!dealName || !dealName.trim()) return res.status(400).json({ error: 'Tên hợp đồng/cơ hội không được để trống' });

      const now = new Date();
      let decimalVal = null;
      try {
        decimalVal = Decimal128.fromString(String(dealValue || 0));
      } catch (e) {
        decimalVal = Decimal128.fromString('0');
      }

      const newDeal = {
        customerId: new ObjectId(customerId),
        dealName: dealName.trim(),
        dealValue: decimalVal,
        currency: 'VND',
        pipelineStage,
        probability: Number(probability) || 50,
        expectedCloseDate: expectedCloseDate ? new Date(expectedCloseDate) : null,
        assignedTo: new ObjectId(req.user.id),
        note: note ? note.trim() : '',
        createdAt: now,
        updatedAt: now,
      };

      const result = await dealColl.insertOne(newDeal);
      res.status(201).json({ ...newDeal, _id: result.insertedId });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo Deal', details: err.message });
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
  // 14. ACTIVITIES: Nhật ký chăm sóc khách hàng
  // --------------------------------------------------------------------------
  router.get('/activities', auth, async (req, res) => {
    try {
      const { customerId } = req.query;
      const query = {};
      if (customerId && ObjectId.isValid(customerId)) query.customerId = new ObjectId(customerId);

      const activities = await actColl.find(query).sort({ createdAt: -1 }).limit(100).toArray();
      res.json(activities);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lấy nhật ký tương tác', details: err.message });
    }
  });

  router.post('/activities', auth, async (req, res) => {
    try {
      const { customerId, activityType = 'NOTE', title, description, scheduledAt } = req.body;
      if (!customerId || !ObjectId.isValid(customerId)) return res.status(400).json({ error: 'ID khách hàng không hợp lệ' });
      if (!title || !title.trim()) return res.status(400).json({ error: 'Tiêu đề nhật ký không được để trống' });

      const now = new Date();
      const newAct = {
        customerId: new ObjectId(customerId),
        activityType,
        title: title.trim(),
        description: description ? description.trim() : '',
        scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
        completedAt: ['NOTE', 'CALL'].includes(activityType) ? now : null,
        performedBy: req.user.id,
        status: ['NOTE', 'CALL'].includes(activityType) ? 'COMPLETED' : 'PENDING',
        createdAt: now,
        updatedAt: now,
      };

      const result = await actColl.insertOne(newAct);
      res.status(201).json({ ...newAct, _id: result.insertedId });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi ghi nhật ký', details: err.message });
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
