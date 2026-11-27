// backend/reset-crm-data.js
// Script làm sạch và nạp lại toàn bộ dữ liệu mẫu chuẩn cho CRM, Khách hàng, Deals, Kanban và Hoạt động theo Docs/crm.md

require('dotenv').config();
const { MongoClient, ObjectId, Decimal128 } = require('mongodb');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/datvietso?replicaSet=rs0';
const DB_NAME = process.env.DB_NAME || 'datvietso';

async function resetCRMData() {
  console.log('🔄 Đang kết nối tới MongoDB...');
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  const db = client.db(DB_NAME);

  console.log(`✅ Đã kết nối cơ sở dữ liệu: ${DB_NAME}`);

  const custColl = db.collection('crmCustomers');
  const dealColl = db.collection('crmDeals');
  const actColl = db.collection('crmActivities');
  const leadColl = db.collection('crmLeads');
  const stageHistoryColl = db.collection('crmDealStageHistories');
  const cardColl = db.collection('crmCards');
  const boardColl = db.collection('crmBoards');
  const userColl = db.collection('users');

  console.log('🧹 Đang làm sạch dữ liệu CRM cũ...');
  await Promise.all([
    custColl.deleteMany({}),
    dealColl.deleteMany({}),
    actColl.deleteMany({}),
    leadColl.deleteMany({}),
    stageHistoryColl.deleteMany({}),
    cardColl.deleteMany({}),
  ]);
  console.log('✨ Đã làm sạch toàn bộ dữ liệu CRM cũ thành công!');

  const now = new Date();
  const adminUser = (await userColl.findOne({ role: 'SUPER_ADMIN' })) || (await userColl.findOne({}));
  const adminId = adminUser ? adminUser._id : new ObjectId();
  const adminName = adminUser ? adminUser.fullName : 'Nguyễn Quản Trị';

  // Đảm bảo có Kanban Board mặc định
  let board = await boardColl.findOne({ isDefault: true });
  if (!board) {
    const colTodo = new ObjectId();
    const colDoing = new ObjectId();
    const colReview = new ObjectId();
    const colDone = new ObjectId();

    board = {
      _id: new ObjectId(),
      title: 'Bảng Điều Phối Khách Hàng & Deals',
      isDefault: true,
      columns: [
        { _id: colTodo, title: 'Cần thực hiện', color: '#6c757d', position: 1 },
        { _id: colDoing, title: 'Đang triển khai', color: '#0d6efd', position: 2 },
        { _id: colReview, title: 'Đang thẩm định / Khách duyệt', color: '#ffc107', position: 3 },
        { _id: colDone, title: 'Đã hoàn thành', color: '#198754', position: 4 },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await boardColl.insertOne(board);
  }

  const colTodo = board.columns[0]._id;
  const colDoing = board.columns[1]._id;
  const colReview = board.columns[2]._id;
  const colDone = board.columns[3]._id;

  // 1. Tạo Khách Hàng (Customers)
  const c1Id = new ObjectId();
  const c2Id = new ObjectId();
  const c3Id = new ObjectId();
  const c4Id = new ObjectId();
  const c5Id = new ObjectId();
  const c6Id = new ObjectId();
  const c7Id = new ObjectId();

  console.log('🌱 Đang nạp danh sách Khách hàng mẫu (7 doanh nghiệp)...');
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
      createdAt: new Date(Date.now() - 15 * 86400000),
      updatedAt: now,
    },
    {
      _id: c4Id,
      code: 'KH-004',
      companyName: 'Ngân Hàng Thương Mại Cổ Phần Đông Nam Á',
      contactName: 'Bà Ngô Quỳnh Như',
      email: 'nhu.nq@dongnama-bank.com.vn',
      phone: '0909887766',
      taxCode: '0301122334',
      address: 'Tháp Tài Chính Bitexco, Số 2 Hải Triều, Quận 1, TP. Hồ Chí Minh',
      website: 'https://dongnama-bank.com.vn',
      industry: 'Tài chính & Ngân hàng',
      customerType: 'ENTERPRISE',
      customerTier: 'VIP',
      assignedTo: adminId,
      status: 'ACTIVE',
      contacts: [
        { _id: new ObjectId(), fullName: 'Ngô Quỳnh Như', position: 'Giám Đốc Khối CNTT', phone: '0909887766', email: 'nhu.nq@dongnama-bank.com.vn', isPrimary: true },
      ],
      createdAt: new Date(Date.now() - 40 * 86400000),
      updatedAt: now,
    },
    {
      _id: c5Id,
      code: 'KH-005',
      companyName: 'Chuỗi Bán Lẻ Nông Sản Sạch VinEco Mart',
      contactName: 'Ông Đặng Hoàng Nam',
      email: 'nam.dh@vinecomart.vn',
      phone: '0966554433',
      taxCode: '0105566778',
      address: '458 Minh Khai, Hai Bà Trưng, Hà Nội',
      website: 'https://vinecomart.vn',
      industry: 'Bán lẻ & Thương mại điện tử',
      customerType: 'SME',
      customerTier: 'GOLD',
      assignedTo: adminId,
      status: 'ACTIVE',
      contacts: [
        { _id: new ObjectId(), fullName: 'Đặng Hoàng Nam', position: 'Giám Đốc Vận Hành', phone: '0966554433', email: 'nam.dh@vinecomart.vn', isPrimary: true },
      ],
      createdAt: new Date(Date.now() - 20 * 86400000),
      updatedAt: now,
    },
    {
      _id: c6Id,
      code: 'KH-006',
      companyName: 'Công Ty TNHH Logistics Toàn Cầu Đại Dương Xanh',
      contactName: 'Ông Vũ Tiến Dũng',
      email: 'dung.vu@bluesealogistics.vn',
      phone: '0988334455',
      taxCode: '0203344556',
      address: 'Số 12 Chùa Vẽ, Đông Hải 1, Hải An, Hải Phòng',
      website: 'https://bluesealogistics.vn',
      industry: 'Vận tải & Kho bãi (Logistics)',
      customerType: 'SME',
      customerTier: 'STANDARD',
      assignedTo: adminId,
      status: 'PROSPECT',
      contacts: [
        { _id: new ObjectId(), fullName: 'Vũ Tiến Dũng', position: 'Giám Đốc Chi Nhánh Hải Phòng', phone: '0988334455', email: 'dung.vu@bluesealogistics.vn', isPrimary: true },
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

  // 2. Tạo Cơ Hội Bán Hàng (Deals Pipeline)
  const d1Id = new ObjectId();
  const d2Id = new ObjectId();
  const d3Id = new ObjectId();
  const d4Id = new ObjectId();
  const d5Id = new ObjectId();
  const d6Id = new ObjectId();
  const d7Id = new ObjectId();
  const d8Id = new ObjectId();

  console.log('🌱 Đang nạp danh sách Deals Pipeline mẫu (8 cơ hội kinh doanh trên 5 stage)...');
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
      // Đọng stage hơn 11 ngày (> rottingDays 7 ngày) để test cảnh báo Rotting
      stageEnteredAt: new Date(Date.now() - 11 * 86400000),
      rottingDays: 7,
      expectedCloseDate: new Date(Date.now() + 45 * 86400000),
      assignedTo: adminId,
      note: 'Đang gửi tài liệu khảo sát yêu cầu đặc thù ngành dược phẩm - cần chăm sóc lại ngay',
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

  // 3. Lịch sử chuyển giai đoạn Deal
  console.log('🌱 Đang nạp lịch sử luân chuyển giai đoạn Deal...');
  const sampleHistories = [
    {
      dealId: d1Id,
      fromStage: 'DISCOVERY',
      toStage: 'PROPOSAL',
      changedBy: adminId,
      changedAt: new Date(Date.now() - 10 * 86400000),
      durationSeconds: 345600, // 4 ngày
      note: 'Khách hàng tiếp nhận báo giá sau khi hoàn thành buổi demo giải pháp',
      createdAt: new Date(Date.now() - 10 * 86400000),
    },
    {
      dealId: d1Id,
      fromStage: 'PROPOSAL',
      toStage: 'NEGOTIATION',
      changedBy: adminId,
      changedAt: new Date(Date.now() - 3 * 86400000),
      durationSeconds: 604800, // 7 ngày
      note: 'Hai bên bước vào thương thảo điều khoản hợp đồng và phương thức thanh toán',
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

  // 4. Khách Hàng Tiềm Năng (Leads)
  console.log('🌱 Đang nạp danh sách Khách hàng tiềm năng (Leads 5 trạng thái)...');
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

  // 5. Thẻ Công Việc Kanban
  console.log('🌱 Đang nạp các Thẻ công việc điều phối Kanban...');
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
      customerId: c4Id,
      customerCode: 'KH-004',
      customerName: 'Ngân Hàng Đông Nam Á',
      title: 'Soạn thảo bộ hồ sơ đánh giá an toàn thông tin ISO/IEC 27001',
      description: 'Phối hợp với ban kiểm soát nội bộ ngân hàng để ký cam kết bảo mật NDA',
      priority: 'URGENT',
      startDate: new Date(Date.now() - 2 * 86400000),
      dueDate: new Date(Date.now() + 2 * 86400000),
      position: 1,
      isCompleted: false,
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      checklists: [
        { _id: new ObjectId(), title: 'Ký thỏa thuận NDA', isCompleted: true },
        { _id: new ObjectId(), title: 'Xuất báo cáo kiểm thử thâm nhập Pentest', isCompleted: false },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      boardId: board._id,
      columnId: colReview,
      customerId: c2Id,
      customerCode: 'KH-002',
      customerName: 'Bất Động Sản An Gia Phát',
      title: 'Gửi bản demo phần mềm quản lý giỏ hàng căn hộ cho Ban Giám Đốc',
      description: 'Bà Lê Thúy Hằng đang xem xét cùng phòng kinh doanh',
      priority: 'HIGH',
      startDate: new Date(Date.now() - 3 * 86400000),
      dueDate: new Date(Date.now() + 1 * 86400000),
      position: 1,
      isCompleted: false,
      assignees: [{ userId: adminId, name: adminName, avatar: '' }],
      checklists: [
        { _id: new ObjectId(), title: 'Tạo tài khoản dùng thử', isCompleted: true },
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

  // 6. Hoạt Động Chăm Sóc (Activities)
  console.log('🌱 Đang nạp các Hoạt động chăm sóc (Activities)...');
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
  ];
  await actColl.insertMany(sampleActivities);

  console.log('\n======================================================');
  console.log('🎉 TỔNG KẾT NẠP DỮ LIỆU MẪU CRM:');
  console.log(`- Khách hàng (Customers): ${sampleCustomers.length} doanh nghiệp`);
  console.log(`- Cơ hội bán hàng (Deals): ${sampleDeals.length} deals (đủ 5 stages, có Rotting Deal và Lost Deal)`);
  console.log(`- Lịch sử chuyển stage: ${sampleHistories.length} bản ghi`);
  console.log(`- Tiềm năng (Leads): ${sampleLeads.length} leads (NEW, CONTACTED, QUALIFIED, DISQUALIFIED, CONVERTED)`);
  console.log(`- Thẻ Kanban (Tasks): ${sampleCards.length} thẻ trên 4 cột quy trình`);
  console.log(`- Hoạt động chăm sóc (Activities): ${sampleActivities.length} hoạt động (TODO, IN_PROGRESS, COMPLETED)`);
  console.log('======================================================\n');

  await client.close();
}

resetCRMData().catch(err => {
  console.error('❌ Lỗi khi làm sạch và nạp dữ liệu mẫu:', err);
  process.exit(1);
});
