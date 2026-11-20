const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { MongoClient, ObjectId, Decimal128 } = require('mongodb');

async function main() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/datvietso?replicaSet=rs0&directConnection=true';
  console.log('🔄 Đang kết nối MongoDB:', uri.replace(/\/\/.*@/, '//***@'));

  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db();

  console.log('✅ Đã kết nối thành công MongoDB DatVietSo!');

  const custColl = db.collection('crmCustomers');
  const dealColl = db.collection('crmDeals');
  const actColl = db.collection('crmActivities');
  const boardColl = db.collection('kanbanBoards');
  const cardColl = db.collection('kanbanCards');
  const userColl = db.collection('users');

  // 1. Tìm hoặc tạo user phụ trách
  const adminUser = (await userColl.findOne({ role: { $in: ['SUPER_ADMIN', 'ADMIN'] } })) || (await userColl.findOne({}));
  const adminId = adminUser ? adminUser._id : new ObjectId();
  const adminName = adminUser ? adminUser.fullName : 'Nguyễn Quản Trị';

  // 2. Tìm hoặc tạo board Kanban CRM mặc định
  let board = await boardColl.findOne({ title: { $regex: /CRM|Khách Hàng/i } });
  if (!board) {
    const colTodo = new ObjectId();
    const colDoing = new ObjectId();
    const colReview = new ObjectId();
    const colDone = new ObjectId();

    const newBoard = {
      title: 'Bảng Điều Phối Khách Hàng & Triển Khai CRM',
      description: 'Điều phối triển khai hợp đồng, kích hoạt license và chăm sóc khách hàng',
      color: '#7367F0',
      icon: 'ri-customer-service-2-line',
      departmentId: null,
      ownerId: adminId,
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
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const res = await boardColl.insertOne(newBoard);
    board = { ...newBoard, _id: res.insertedId };
  }

  const colTodo = board.columns[0]._id;
  const colDoing = board.columns[1]._id;
  const colReview = board.columns[2]._id;
  const colDone = board.columns[3]._id;

  // 3. Xóa dữ liệu CRM cũ để làm mới hoàn toàn
  await Promise.all([
    custColl.deleteMany({}),
    dealColl.deleteMany({}),
    actColl.deleteMany({}),
    cardColl.deleteMany({ boardId: board._id }),
  ]);
  console.log('🧹 Đã dọn dẹp các bản ghi CRM cũ.');

  const now = new Date();
  const c1Id = new ObjectId();
  const c2Id = new ObjectId();
  const c3Id = new ObjectId();
  const c4Id = new ObjectId();
  const c5Id = new ObjectId();
  const c6Id = new ObjectId();
  const c7Id = new ObjectId();

  // 4. Danh sách 7 khách hàng doanh nghiệp chuẩn
  const customers = [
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

  await custColl.insertMany(customers);
  console.log(`✅ Đã nạp ${customers.length} khách hàng doanh nghiệp vào MongoDB.`);

  // 5. Thêm các cơ hội / hợp đồng (Deals) - dùng Decimal128 theo chuẩn schema
  const deals = [
    {
      customerId: c1Id,
      leadId: null,
      dealName: 'Hợp Đồng Cung Cấp Nền Tảng DatVietSo ERP Toàn Doanh Nghiệp',
      dealValue: Decimal128.fromString('350000000'),
      currency: 'VND',
      pipelineStage: 'NEGOTIATION',
      probability: 80,
      expectedCloseDate: new Date(Date.now() + 15 * 86400000),
      actualCloseDate: null,
      assignedTo: adminId,
      lostReason: null,
      note: 'Đã hoàn tất demo giải pháp, đang thương thảo chiết khấu triển khai phân hệ nhân sự',
      createdAt: now,
      updatedAt: now,
    },
    {
      customerId: c1Id,
      leadId: null,
      dealName: 'Gia hạn License Pool Microsoft 365 E5 (200 Users)',
      dealValue: Decimal128.fromString('240000000'),
      currency: 'VND',
      pipelineStage: 'PROPOSAL',
      probability: 70,
      expectedCloseDate: new Date(Date.now() + 20 * 86400000),
      actualCloseDate: null,
      assignedTo: adminId,
      lostReason: null,
      note: 'Báo giá gói Enterprise bảo mật nâng cao',
      createdAt: now,
      updatedAt: now,
    },
    {
      customerId: c2Id,
      leadId: null,
      dealName: 'Gói Bản Quyền License Windows Server & Máy Trạm (50 Users)',
      dealValue: Decimal128.fromString('180000000'),
      currency: 'VND',
      pipelineStage: 'PROPOSAL',
      probability: 60,
      expectedCloseDate: new Date(Date.now() + 25 * 86400000),
      actualCloseDate: null,
      assignedTo: adminId,
      lostReason: null,
      note: 'Khách hàng yêu cầu kiểm tra kỹ xuất xứ bản quyền và chính sách bảo hành',
      createdAt: now,
      updatedAt: now,
    },
    {
      customerId: c3Id,
      leadId: null,
      dealName: 'Phần Mềm Quản Lý Tồn Kho & Chuỗi Cung Ứng Dược',
      dealValue: Decimal128.fromString('120000000'),
      currency: 'VND',
      pipelineStage: 'DISCOVERY',
      probability: 40,
      expectedCloseDate: new Date(Date.now() + 45 * 86400000),
      actualCloseDate: null,
      assignedTo: adminId,
      lostReason: null,
      note: 'Đang gửi tài liệu khảo sát yêu cầu đặc thù ngành dược phẩm',
      createdAt: now,
      updatedAt: now,
    },
    {
      customerId: c4Id,
      leadId: null,
      dealName: 'Triển Khai Hệ Thống Giám Sát Bản Quyền & Định Danh IAM Cấp Ngân Hàng',
      dealValue: Decimal128.fromString('850000000'),
      currency: 'VND',
      pipelineStage: 'NEGOTIATION',
      probability: 85,
      expectedCloseDate: new Date(Date.now() + 10 * 86400000),
      actualCloseDate: null,
      assignedTo: adminId,
      lostReason: null,
      note: 'Hồ sơ pháp lý và kiểm toán bảo mật đã được Hội đồng công nghệ thông qua',
      createdAt: now,
      updatedAt: now,
    },
    {
      customerId: c4Id,
      leadId: null,
      dealName: 'Gói Chứng Chỉ SSL EV & HSM Bảo Mật Cao Cấp',
      dealValue: Decimal128.fromString('190000000'),
      currency: 'VND',
      pipelineStage: 'WON',
      probability: 100,
      expectedCloseDate: new Date(Date.now() - 5 * 86400000),
      actualCloseDate: new Date(Date.now() - 5 * 86400000),
      assignedTo: adminId,
      lostReason: null,
      note: 'Đã hoàn tất thanh toán đợt 1',
      createdAt: now,
      updatedAt: now,
    },
    {
      customerId: c5Id,
      leadId: null,
      dealName: 'Hợp Đồng Cung Cấp License Máy POS & Đồng Bộ Dữ Liệu Thời Gian Thực',
      dealValue: Decimal128.fromString('270000000'),
      currency: 'VND',
      pipelineStage: 'WON',
      probability: 100,
      expectedCloseDate: new Date(Date.now() - 10 * 86400000),
      actualCloseDate: new Date(Date.now() - 10 * 86400000),
      assignedTo: adminId,
      lostReason: null,
      note: 'Bàn giao 35 bộ key bản quyền hệ thống siêu thị',
      createdAt: now,
      updatedAt: now,
    },
    {
      customerId: c7Id,
      leadId: null,
      dealName: 'Hệ Thống Lưu Trữ Hình Ảnh Y Khoa PACS & Bàn Giao Thiết Bị Số',
      dealValue: Decimal128.fromString('420000000'),
      currency: 'VND',
      pipelineStage: 'PROPOSAL',
      probability: 65,
      expectedCloseDate: new Date(Date.now() + 30 * 86400000),
      actualCloseDate: null,
      assignedTo: adminId,
      lostReason: null,
      note: 'Chờ duyệt ngân sách trang thiết bị bệnh viện quý mới',
      createdAt: now,
      updatedAt: now,
    },
  ];

  await dealColl.insertMany(deals);
  console.log(`✅ Đã nạp ${deals.length} hợp đồng Deals vào MongoDB.`);

  // 6. Thêm thẻ công việc Kanban liên kết với khách hàng (tuân thủ shape validator)
  const cards = [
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
      estimatedHours: 8,
      actualHours: 0,
      position: 1,
      isCompleted: false,
      completedAt: null,
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      tagIds: [],
      checklists: [
        { _id: new ObjectId(), title: 'Lấy thông số CPU/RAM Server', isCompleted: true, position: 1 },
        { _id: new ObjectId(), title: 'Kiểm tra mở port 443 và 5000', isCompleted: false, position: 2 },
      ],
      comments: [],
      attachments: [],
      createdBy: adminId,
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
      estimatedHours: 4,
      actualHours: 0,
      position: 2,
      isCompleted: false,
      completedAt: null,
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      tagIds: [],
      checklists: [
        { _id: new ObjectId(), title: 'Lập bảng tính chi phí máy chủ', isCompleted: false, position: 1 },
      ],
      comments: [],
      attachments: [],
      createdBy: adminId,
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
      estimatedHours: 6,
      actualHours: 3,
      position: 1,
      isCompleted: false,
      completedAt: null,
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      tagIds: [],
      checklists: [
        { _id: new ObjectId(), title: 'Xuất key từ Pool', isCompleted: true, position: 1 },
        { _id: new ObjectId(), title: 'Kích hoạt và kiểm tra tính hợp lệ', isCompleted: true, position: 2 },
        { _id: new ObjectId(), title: 'Ký biên bản nghiệm thu bản quyền', isCompleted: false, position: 3 },
      ],
      comments: [],
      attachments: [],
      createdBy: adminId,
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
      estimatedHours: 12,
      actualHours: 4,
      position: 2,
      isCompleted: false,
      completedAt: null,
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      tagIds: [],
      checklists: [
        { _id: new ObjectId(), title: 'Kiểm tra switch quang Cisco', isCompleted: true, position: 1 },
        { _id: new ObjectId(), title: 'Kiểm thử truyền ảnh DICOM chuẩn', isCompleted: false, position: 2 },
      ],
      comments: [],
      attachments: [],
      createdBy: adminId,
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
      estimatedHours: 16,
      actualHours: 6,
      position: 3,
      isCompleted: false,
      completedAt: null,
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      tagIds: [],
      checklists: [
        { _id: new ObjectId(), title: 'Deploy microservice sync', isCompleted: true, position: 1 },
        { _id: new ObjectId(), title: 'Stress test 1000 giao dịch/giây', isCompleted: false, position: 2 },
      ],
      comments: [],
      attachments: [],
      createdBy: adminId,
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
      estimatedHours: 6,
      actualHours: 6,
      position: 1,
      isCompleted: false,
      completedAt: null,
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      tagIds: [],
      checklists: [
        { _id: new ObjectId(), title: 'Xuất file PDF HDSD', isCompleted: true, position: 1 },
        { _id: new ObjectId(), title: 'Lấy xác nhận từ phía khách', isCompleted: false, position: 2 },
      ],
      comments: [],
      attachments: [],
      createdBy: adminId,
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
      estimatedHours: 20,
      actualHours: 18,
      position: 2,
      isCompleted: false,
      completedAt: null,
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      tagIds: [],
      checklists: [
        { _id: new ObjectId(), title: 'Bàn giao chứng chỉ số', isCompleted: true, position: 1 },
        { _id: new ObjectId(), title: 'Ký biên bản nghiệm thu bảo mật', isCompleted: false, position: 2 },
      ],
      comments: [],
      attachments: [],
      createdBy: adminId,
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
      estimatedHours: 10,
      actualHours: 10,
      position: 1,
      isCompleted: true,
      completedAt: new Date(Date.now() - 2 * 86400000),
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      tagIds: [],
      checklists: [
        { _id: new ObjectId(), title: 'Gửi link Google Meet', isCompleted: true, position: 1 },
        { _id: new ObjectId(), title: 'Điểm danh và cấp tài liệu', isCompleted: true, position: 2 },
      ],
      comments: [],
      attachments: [],
      createdBy: adminId,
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
      estimatedHours: 4,
      actualHours: 4,
      position: 2,
      isCompleted: true,
      completedAt: new Date(Date.now() - 5 * 86400000),
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      tagIds: [],
      checklists: [
        { _id: new ObjectId(), title: 'Ký số hợp đồng qua VNPT CA', isCompleted: true, position: 1 },
      ],
      comments: [],
      attachments: [],
      createdBy: adminId,
      createdAt: now,
      updatedAt: now,
    },
  ];

  await cardColl.insertMany(cards);
  console.log(`✅ Đã nạp ${cards.length} thẻ Kanban gắn với khách hàng vào MongoDB.`);

  // 7. Thêm nhật ký hoạt động
  const activities = [
    {
      customerId: c1Id,
      dealId: deals[0]._id,
      leadId: null,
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
      dealId: deals[2]._id,
      leadId: null,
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
      dealId: deals[4]._id,
      leadId: null,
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
      dealId: deals[6]._id,
      leadId: null,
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

  await actColl.insertMany(activities);
  console.log(`✅ Đã nạp ${activities.length} nhật ký chăm sóc vào MongoDB.`);

  await client.close();
  console.log('🎉 HOÀN TẤT NẠP DỮ LIỆU MẪU CRM VÀO MONGODB THÀNH CÔNG 100%!');
}

main().catch((err) => {
  console.error('❌ Lỗi nạp dữ liệu:', err);
  process.exit(1);
});
