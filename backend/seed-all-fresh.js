#!/usr/bin/env node
/**
 * Script làm sạch toàn bộ cơ sở dữ liệu MongoDB (datvietso) và nạp bộ dữ liệu mẫu
 * đầy đủ, phong phú cho tất cả các phân hệ:
 *   - 15 Người dùng (đủ vai trò, phòng ban, ngày sinh yyyymmdd, trạng thái)
 *   - 12 Khách hàng CRM, 12 Leads, 14 Deals, 8 Hợp đồng/Báo giá, 10 Tickets, 16 Thẻ Kanban, 18 Nhật ký hoạt động
 *   - Quản lý Bảo hành Phần mềm (8 gói bản quyền, kho Pool Key, 10 yêu cầu License đủ trạng thái)
 *   - Quản lý Bảo hành Phần cứng (16 thiết bị: còn hạn, sắp hết hạn <=30 ngày, đã hết hạn, trong 3 ngày & quá 3 ngày tạo)
 *   - 15+ Sự kiện Lịch công việc quanh tháng hiện tại
 *   - Hệ thống phòng Trò chuyện nội bộ & tin nhắn chưa đọc để test thông báo
 *
 * Chạy: node backend/seed-all-fresh.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { ObjectId, Decimal128 } = require('mongodb');
const { connectMongo, closeMongo } = require('./db/mongo');
const { syncSchema } = require('./db/schema');
const { seed } = require('./db/seed');
const { buildMessage, lastMessageSnapshot } = require('./services/chat');

const money = (v) => Decimal128.fromString(String(v));
const day = (s) => new Date(`${s}T00:00:00Z`);
const daysFromNow = (n) => new Date(Date.now() + n * 86400000);
const avatar = (s) => `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(s)}`;

async function main() {
  console.log('==============================================================');
  console.log('🧹 BẮT ĐẦU LÀM SẠCH & NẠP DỮ LIỆU MẪU ĐẦY ĐỦ CHO DATVIETSO');
  console.log('==============================================================\n');

  const db = await connectMongo();
  const now = new Date();

  // 1. Xóa sạch các collection ngoài danh sách schema.js (nếu có)
  const extraCollections = [
    'hardwareAssets',
    'licenseRequests',
    'crmContracts',
    'crmTickets',
    'crmDealStageHistories',
    'crmCards',
    'crmBoards',
  ];
  const existingCols = (await db.listCollections().toArray()).map((c) => c.name);
  for (const name of extraCollections) {
    if (existingCols.includes(name)) {
      await db.collection(name).drop();
      console.log(`  - Đã xóa sạch collection phụ: ${name}`);
    }
  }

  // 2. Drop + tái tạo 19 collection theo schema chuẩn & nạp seed cơ sở
  console.log('\n-> Bước 1: Tạo lại 19 collection theo schema chuẩn');
  await syncSchema(db, { drop: true, verbose: false });

  console.log('-> Bước 2: Nạp dữ liệu nền tảng (db/seed.js)');
  await seed(db, { replace: false, verbose: false });

  // Lấy lại ID các phòng ban, chức danh và 5 user nền tảng
  const usersColl = db.collection('users');
  const deptsColl = db.collection('departments');
  const posColl = db.collection('positions');

  const depts = await deptsColl.find({}).toArray();
  const positions = await posColl.find({}).toArray();
  const deptByCode = Object.fromEntries(depts.map((d) => [d.code, d]));
  const posByCode = Object.fromEntries(positions.map((p) => [p.code, p]));

  // Thêm 1 phòng ban Kế toán & 3 chức danh bổ sung để dữ liệu đa dạng
  const accDeptId = new ObjectId();
  await deptsColl.insertOne({
    _id: accDeptId,
    code: 'ACC',
    name: 'Phòng Tài Chính & Kế Toán',
    parentId: deptByCode.BGD._id,
    ancestors: [deptByCode.BGD._id],
    managerId: null,
    description: 'Quản lý tài chính, công nợ, hóa đơn và hợp đồng',
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
  });
  deptByCode.ACC = { _id: accDeptId, code: 'ACC', name: 'Phòng Tài Chính & Kế Toán' };

  const extraPositions = [
    { _id: new ObjectId(), code: 'IT_SUPPORT', title: 'Chuyên Viên Kỹ Thuật IT', departmentId: deptByCode.TECH._id, level: 'Middle', description: 'Triển khai bản quyền, hạ tầng và hỗ trợ kỹ thuật' },
    { _id: new ObjectId(), code: 'SALES_EXEC', title: 'Chuyên Viên Kinh Doanh', departmentId: deptByCode.SALES._id, level: 'Middle', description: 'Tư vấn giải pháp và chăm sóc khách hàng B2B' },
    { _id: new ObjectId(), code: 'ACCOUNTANT', title: 'Kế Toán Tổng Hợp', departmentId: deptByCode.ACC._id, level: 'Senior', description: 'Theo dõi công nợ, báo giá và thanh toán hợp đồng' },
    { _id: new ObjectId(), code: 'HR_SPEC', title: 'Chuyên Viên Nhân Sự', departmentId: deptByCode.HR._id, level: 'Junior', description: 'Tuyển dụng, hồ sơ nhân sự và đào tạo nội bộ' },
  ].map((p) => ({ ...p, createdAt: now, updatedAt: now }));

  await posColl.insertMany(extraPositions);
  for (const p of extraPositions) posByCode[p.code] = p;

  // Thêm tag ACC vào departmentTags
  await db.collection('departmentTags').updateOne(
    { code: 'ACC' },
    { $setOnInsert: { code: 'ACC', name: 'Tài Chính - Kế Toán', color: '#00BAD1', description: 'Kế toán & Công nợ', createdAt: now, updatedAt: now } },
    { upsert: true },
  );

  // Cập nhật thông tin bổ sung (passwordHash theo ngày sinh yyyymmdd, dataScope, address, taxId) cho 5 user nền tảng
  const baseUsers = await usersColl.find({}).toArray();
  const userByUsername = Object.fromEntries(baseUsers.map((u) => [u.username, u]));

  const baseUpdates = [
    { username: 'admin', pass: '19880515', dataScope: 'ALL', mustChangePassword: false, address: 'Quận 1, TP. Hồ Chí Minh', taxId: 'MST-880515001' },
    { username: 'tuan.dev', pass: '19951020', dataScope: 'DEPARTMENT', mustChangePassword: false, address: 'Quận Bình Thạnh, TP. Hồ Chí Minh', taxId: 'MST-951020002' },
    { username: 'hoa.sales', pass: '19960812', dataScope: 'DEPARTMENT', mustChangePassword: false, address: 'Quận 3, TP. Hồ Chí Minh', taxId: 'MST-960812003' },
    { username: 'lan.hr', pass: '19940325', dataScope: 'ALL', mustChangePassword: false, address: 'Quận Phú Nhuận, TP. Hồ Chí Minh', taxId: 'MST-940325004' },
    { username: 'kh.saomai', pass: '123456', dataScope: 'ASSIGNED', mustChangePassword: false, address: 'Nam Từ Liêm, Hà Nội', taxId: '0101234567' },
  ];
  for (const bu of baseUpdates) {
    await usersColl.updateOne(
      { username: bu.username },
      {
        $set: {
          passwordHash: bu.pass,
          dataScope: bu.dataScope,
          mustChangePassword: bu.mustChangePassword,
          address: bu.address,
          taxId: bu.taxId,
          language: 'Tiếng Việt',
          country: 'Việt Nam',
          lastLoginAt: daysFromNow(-1),
        },
      },
    );
  }

  // 3. Nạp thêm 10 người dùng mẫu phong phú (Tổng 15 người dùng)
  console.log('-> Bước 3: Nạp thêm 10 nhân sự & khách hàng mẫu (Tổng 15 tài khoản)');
  const mkExtraUser = (cfg) => {
    const dept = cfg.dept ? deptByCode[cfg.dept] : null;
    const pos = cfg.pos ? posByCode[cfg.pos] : null;
    const dobStr = cfg.dob ? cfg.dob.replace(/-/g, '') : '123456';
    return {
      _id: new ObjectId(),
      username: cfg.username,
      email: cfg.email,
      passwordHash: dobStr,
      fullName: cfg.fullName,
      phone: cfg.phone,
      avatar: avatar(cfg.seed),
      role: cfg.role,
      userType: cfg.role === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL',
      tags: cfg.tags || [],
      dataScope: cfg.dataScope || 'DEPARTMENT',
      status: cfg.status || 'ACTIVE',
      mustChangePassword: cfg.mustChangePassword ?? true,
      address: cfg.address || 'TP. Hồ Chí Minh, Việt Nam',
      taxId: cfg.taxId || `MST-${cfg.code || '999'}`,
      language: 'Tiếng Việt',
      country: 'Việt Nam',
      lastLoginAt: cfg.status === 'ACTIVE' ? daysFromNow(-Math.floor(Math.random() * 5)) : null,
      employee: cfg.role === 'CUSTOMER' ? null : {
        employeeCode: cfg.code,
        departmentId: dept._id,
        department: { code: dept.code, name: dept.name },
        positionId: pos._id,
        position: { code: pos.code, title: pos.title },
        directManagerId: userByUsername.admin._id,
        gender: cfg.gender || 'MALE',
        dateOfBirth: day(cfg.dob),
        idCardNumber: cfg.idCard,
        joinDate: day(cfg.joinDate),
        contractType: cfg.contract || 'OFFICIAL_3Y',
        baseSalary: money(cfg.salary || 18000000),
        bankAccountNumber: null,
        bankName: 'Vietcombank',
        address: cfg.address || 'TP. Hồ Chí Minh',
        emergencyContact: null,
        status: cfg.status === 'ACTIVE' ? 'WORKING' : 'ON_LEAVE',
        resignedDate: null,
      },
      createdAt: daysFromNow(-30),
      updatedAt: now,
    };
  };

  const extraUsers = [
    mkExtraUser({
      username: 'minh.admin', email: 'minh.admin@datvietso.vn', fullName: 'Đặng Hoàng Minh',
      phone: '0908112233', seed: 'HoangMinh', role: 'ADMIN', tags: ['BGD', 'LEAD', 'IT'],
      dataScope: 'ALL', code: 'DVS-005', dept: 'BGD', pos: 'TECH_LEAD', gender: 'MALE',
      dob: '1990-07-14', idCard: '079090005511', joinDate: '2023-02-15', salary: 35000000,
      mustChangePassword: false, address: 'Quận 7, TP. Hồ Chí Minh',
    }),
    mkExtraUser({
      username: 'hung.it', email: 'hung.it@datvietso.vn', fullName: 'Vũ Quốc Hùng',
      phone: '0915223344', seed: 'QuocHung', role: 'IT_MEMBER', tags: ['IT', 'TECH'],
      dataScope: 'DEPARTMENT', code: 'DVS-006', dept: 'TECH', pos: 'IT_SUPPORT', gender: 'MALE',
      dob: '1997-11-05', idCard: '079097006622', joinDate: '2024-01-10', salary: 19000000,
      mustChangePassword: true, address: 'TP. Thủ Đức, TP. Hồ Chí Minh',
    }),
    mkExtraUser({
      username: 'linh.it', email: 'linh.it@datvietso.vn', fullName: 'Nguyễn Thùy Linh',
      phone: '0938334455', seed: 'ThuyLinh', role: 'IT_MEMBER', tags: ['IT', 'TECH'],
      dataScope: 'DEPARTMENT', code: 'DVS-007', dept: 'TECH', pos: 'SENIOR_DEV', gender: 'FEMALE',
      dob: '1998-04-18', idCard: '079198007733', joinDate: '2024-03-01', salary: 23000000,
      mustChangePassword: true, address: 'Quận Tân Bình, TP. Hồ Chí Minh',
    }),
    mkExtraUser({
      username: 'khoa.sales', email: 'khoa.sales@datvietso.vn', fullName: 'Bùi Đăng Khoa',
      phone: '0977445566', seed: 'DangKhoa', role: 'DEPT_MANAGER', tags: ['SALES', 'LEAD'],
      dataScope: 'DEPARTMENT', code: 'DVS-008', dept: 'SALES', pos: 'SALES_LEAD', gender: 'MALE',
      dob: '1992-09-22', idCard: '079092008844', joinDate: '2023-05-20', salary: 28000000,
      mustChangePassword: false, address: 'Quận 10, TP. Hồ Chí Minh',
    }),
    mkExtraUser({
      username: 'thao.sales', email: 'thao.sales@datvietso.vn', fullName: 'Trương Phương Thảo',
      phone: '0966556677', seed: 'PhuongThao', role: 'EMPLOYEE', tags: ['SALES'],
      dataScope: 'ASSIGNED', code: 'DVS-009', dept: 'SALES', pos: 'SALES_EXEC', gender: 'FEMALE',
      dob: '1999-12-03', idCard: '079199009955', joinDate: '2024-07-01', salary: 16500000,
      mustChangePassword: true, address: 'Quận Gò Vấp, TP. Hồ Chí Minh',
    }),
    mkExtraUser({
      username: 'nam.sales', email: 'nam.sales@datvietso.vn', fullName: 'Phan Hải Nam',
      phone: '0944667788', seed: 'HaiNam', role: 'EMPLOYEE', tags: ['SALES'],
      dataScope: 'ASSIGNED', code: 'DVS-010', dept: 'SALES', pos: 'SALES_EXEC', gender: 'MALE',
      dob: '1997-02-28', idCard: '079097010066', joinDate: '2024-09-15', salary: 17000000,
      mustChangePassword: true, address: 'Quận 5, TP. Hồ Chí Minh',
    }),
    mkExtraUser({
      username: 'hanh.acc', email: 'hanh.acc@datvietso.vn', fullName: 'Lý Mỹ Hạnh',
      phone: '0918778899', seed: 'MyHanh', role: 'EMPLOYEE', tags: ['ACC'],
      dataScope: 'DEPARTMENT', code: 'DVS-011', dept: 'ACC', pos: 'ACCOUNTANT', gender: 'FEMALE',
      dob: '1993-06-30', idCard: '079193011177', joinDate: '2023-09-01', salary: 21000000,
      mustChangePassword: true, address: 'Quận Tân Phú, TP. Hồ Chí Minh',
    }),
    mkExtraUser({
      username: 'vy.hr', email: 'vy.hr@datvietso.vn', fullName: 'Đỗ Khánh Vy',
      phone: '0909889900', seed: 'KhanhVy', role: 'EMPLOYEE', tags: ['HR'],
      dataScope: 'DEPARTMENT', code: 'DVS-012', dept: 'HR', pos: 'HR_SPEC', gender: 'FEMALE',
      dob: '2000-01-15', idCard: '079200012288', joinDate: '2025-01-05', salary: 14500000,
      mustChangePassword: true, address: 'Quận 4, TP. Hồ Chí Minh',
    }),
    mkExtraUser({
      username: 'duc.old', email: 'duc.old@datvietso.vn', fullName: 'Ngô Minh Đức',
      phone: '0902113355', seed: 'MinhDuc', role: 'EMPLOYEE', tags: ['TECH'],
      dataScope: 'ASSIGNED', status: 'INACTIVE', code: 'DVS-013', dept: 'TECH', pos: 'IT_SUPPORT', gender: 'MALE',
      dob: '1996-05-09', idCard: '079096013399', joinDate: '2023-11-01', salary: 16000000,
      mustChangePassword: false, address: 'Quận 12, TP. Hồ Chí Minh',
    }),
    mkExtraUser({
      username: 'kh.angiaphat', email: 'hang.le@angiaphatland.com.vn', fullName: 'Lê Thúy Hằng (An Gia Phát)',
      phone: '0903456789', seed: 'AnGiaPhat', role: 'CUSTOMER', tags: [],
      dataScope: 'ASSIGNED', mustChangePassword: false, address: 'Quận 3, TP. Hồ Chí Minh', taxId: '0309876543',
    }),
  ];

  await usersColl.insertMany(extraUsers);
  const allUsers = await usersColl.find({}).toArray();
  const uMap = Object.fromEntries(allUsers.map((u) => [u.username, u]));

  const adminId = uMap.admin._id;
  const tuanId = uMap['tuan.dev']._id;
  const hoaId = uMap['hoa.sales']._id;
  const khoaId = uMap['khoa.sales']._id;
  const hungId = uMap['hung.it']._id;
  const linhId = uMap['linh.it']._id;
  const thaoId = uMap['thao.sales']._id;

  // 4. Nạp dữ liệu CRM phong phú: 12 Khách hàng, 12 Leads, 14 Deals, 8 Hợp đồng, 10 Tickets, 16 Kanban Cards, 18 Activities
  console.log('-> Bước 4: Nạp dữ liệu mẫu phong phú cho CRM & Kanban');
  const custColl = db.collection('crmCustomers');
  const leadColl = db.collection('crmLeads');
  const dealColl = db.collection('crmDeals');
  const actColl = db.collection('crmActivities');
  const contractColl = db.collection('crmContracts');
  const ticketColl = db.collection('crmTickets');
  const stageHistColl = db.collection('crmDealStageHistories');
  const boardColl = db.collection('kanbanBoards');
  const cardColl = db.collection('kanbanCards');

  await Promise.all([
    custColl.deleteMany({}),
    leadColl.deleteMany({}),
    dealColl.deleteMany({}),
    actColl.deleteMany({}),
    contractColl.deleteMany({}),
    ticketColl.deleteMany({}),
    stageHistColl.deleteMany({}),
    cardColl.deleteMany({}),
  ]);

  // Đảm bảo có đúng bảng Kanban CRM mà /api/crm/kanban tìm kiếm (khớp /CRM|Khách Hàng/i)
  let board = await boardColl.findOne({ title: { $regex: /CRM|Khách Hàng/i } });
  if (!board) {
    const bId = new ObjectId();
    board = {
      _id: bId,
      title: 'Bảng Điều Phối Khách Hàng & Triển Khai CRM',
      description: 'Điều phối triển khai hợp đồng, kích hoạt license và chăm sóc khách hàng',
      color: '#7367F0',
      icon: 'ri-customer-service-2-line',
      ownerId: adminId,
      departmentId: deptByCode.TECH._id,
      isPrivate: false,
      members: [
        { userId: adminId, name: uMap.admin.fullName, avatar: uMap.admin.avatar, role: 'OWNER', createdAt: now },
        { userId: tuanId, name: uMap['tuan.dev'].fullName, avatar: uMap['tuan.dev'].avatar, role: 'ADMIN', createdAt: now },
        { userId: hungId, name: uMap['hung.it'].fullName, avatar: uMap['hung.it'].avatar, role: 'MEMBER', createdAt: now },
        { userId: linhId, name: uMap['linh.it'].fullName, avatar: uMap['linh.it'].avatar, role: 'MEMBER', createdAt: now },
        { userId: hoaId, name: uMap['hoa.sales'].fullName, avatar: uMap['hoa.sales'].avatar, role: 'MEMBER', createdAt: now },
      ],
      columns: [
        { _id: new ObjectId(), title: 'Mới tiếp nhận', position: 1, color: '#7367F0', wipLimit: 10 },
        { _id: new ObjectId(), title: 'Đang xử lý', position: 2, color: '#FF9F43', wipLimit: 8 },
        { _id: new ObjectId(), title: 'Chờ đối soát', position: 3, color: '#00CFE8', wipLimit: 5 },
        { _id: new ObjectId(), title: 'Hoàn thành', position: 4, color: '#28C76F', wipLimit: 0 },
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
    await boardColl.insertOne(board);
  }
  const [col0, col1, col2, col3] = board.columns.map((c) => c._id);

  const customersData = [
    { code: 'KH-001', companyName: 'Tập Đoàn Công Nghệ Số Sao Mai', contactName: 'Trần Quốc Tuấn', email: 'tuantran@saomai-tech.vn', phone: '0912345678', taxCode: '0101234567', address: 'Keangnam Landmark 72, Nam Từ Liêm, Hà Nội', website: 'https://saomai-tech.vn', industry: 'Công nghệ thông tin', customerType: 'ENTERPRISE', customerTier: 'VIP', assignedTo: khoaId, status: 'ACTIVE' },
    { code: 'KH-002', companyName: 'Bất Động Sản An Gia Phát', contactName: 'Lê Thúy Hằng', email: 'hang.le@angiaphatland.com.vn', phone: '0903456789', taxCode: '0309876543', address: '88 Nguyễn Thị Minh Khai, Quận 3, TP.HCM', website: 'https://angiaphatland.com.vn', industry: 'Bất động sản', customerType: 'ENTERPRISE', customerTier: 'VIP', assignedTo: hoaId, status: 'ACTIVE' },
    { code: 'KH-003', companyName: 'Công Ty Cổ Phần Dược Phẩm Việt Á Châu', contactName: 'Nguyễn Minh Quân', email: 'quan.nm@vietachaupharma.vn', phone: '0981122334', taxCode: '0312233445', address: 'KCN Tân Bình, TP.HCM', website: 'https://vietachaupharma.vn', industry: 'Dược phẩm & Y tế', customerType: 'ENTERPRISE', customerTier: 'GOLD', assignedTo: hoaId, status: 'ACTIVE' },
    { code: 'KH-004', companyName: 'Ngân Hàng TMCP Việt Nam Thịnh Phát', contactName: 'Phạm Thanh Bình', email: 'binh.pt@thinhphatbank.vn', phone: '0909887766', taxCode: '0108877665', address: '198 Trần Quang Khải, Hoàn Kiếm, Hà Nội', website: 'https://thinhphatbank.vn', industry: 'Tài chính - Ngân hàng', customerType: 'ENTERPRISE', customerTier: 'VIP', assignedTo: adminId, status: 'ACTIVE' },
    { code: 'KH-005', companyName: 'Chuỗi Siêu Thị Tiện Lợi VinEco Mart', contactName: 'Võ Thị Thu Trang', email: 'trang.vtt@vinecomart.vn', phone: '0933557799', taxCode: '0315577991', address: '208 Nguyễn Hữu Cảnh, Bình Thạnh, TP.HCM', website: 'https://vinecomart.vn', industry: 'Bán lẻ & Tiêu dùng', customerType: 'ENTERPRISE', customerTier: 'GOLD', assignedTo: khoaId, status: 'ACTIVE' },
    { code: 'KH-006', companyName: 'Logistics & Vận Tải Biển Đại Dương Xanh', contactName: 'Đinh Văn Hải', email: 'hai.dv@daiduongxanh.vn', phone: '0919668800', taxCode: '0206688002', address: 'Số 12 Lê Thánh Tông, Ngô Quyền, Hải Phòng', website: 'https://daiduongxanh.vn', industry: 'Logistics & Xuất nhập khẩu', customerType: 'SME', customerTier: 'GOLD', assignedTo: thaoId, status: 'ACTIVE' },
    { code: 'KH-007', companyName: 'Bệnh Viện Đa Khoa Quốc Tế Tâm Trí', contactName: 'BS. Hoàng Anh Dũng', email: 'dung.ha@tamtrihospital.vn', phone: '0945112299', taxCode: '0401122993', address: '64 Cách Mạng Tháng 8, Cẩm Lệ, Đà Nẵng', website: 'https://tamtrihospital.vn', industry: 'Y tế & Chăm sóc sức khỏe', customerType: 'ENTERPRISE', customerTier: 'VIP', assignedTo: adminId, status: 'ACTIVE' },
    { code: 'KH-008', companyName: 'Tổng Công Ty May Mặc Xuất Khẩu Phương Đông', contactName: 'Trịnh Hoài An', email: 'an.th@phuongdonggarment.vn', phone: '0914556622', taxCode: '0305566224', address: 'KCN VSIP 1, Thuận An, Bình Dương', website: 'https://phuongdonggarment.vn', industry: 'Sản xuất & Dệt may', customerType: 'ENTERPRISE', customerTier: 'SILVER', assignedTo: hoaId, status: 'ACTIVE' },
    { code: 'KH-009', companyName: 'Hệ Thống Giáo Dục Quốc Tế Ánh Dương', contactName: 'ThS. Lê Ngọc Mai', email: 'mai.ln@anhduongedu.vn', phone: '0907334411', taxCode: '0313344118', address: '220 Võ Văn Ngân, TP. Thủ Đức, TP.HCM', website: 'https://anhduongedu.vn', industry: 'Giáo dục & Đào tạo', customerType: 'SME', customerTier: 'SILVER', assignedTo: thaoId, status: 'ACTIVE' },
    { code: 'KH-010', companyName: 'Công Ty TNHH Xây Dựng Hạ Tầng Kiến Việt', contactName: 'Cao Tấn Lộc', email: 'loc.ct@kienvietcons.vn', phone: '0988221144', taxCode: '0312211449', address: '45 Nguyễn Văn Linh, Quận 7, TP.HCM', website: 'https://kienvietcons.vn', industry: 'Xây dựng & Hạ tầng', customerType: 'SME', customerTier: 'STANDARD', assignedTo: khoaId, status: 'PROSPECT' },
    { code: 'KH-011', companyName: 'Tập Đoàn Thực Phẩm Sạch Mê Kông', contactName: 'Huỳnh Tấn Phát', email: 'phat.ht@mekongfoods.vn', phone: '0939778811', taxCode: '1807788112', address: 'KCN Trà Nóc, Bình Thủy, Cần Thơ', website: 'https://mekongfoods.vn', industry: 'Nông nghiệp & Thực phẩm', customerType: 'ENTERPRISE', customerTier: 'GOLD', assignedTo: hoaId, status: 'ACTIVE' },
    { code: 'KH-012', companyName: 'Công Ty Thương Mại Điện Tử NovaShop', contactName: 'Đoàn Gia Bảo', email: 'bao.dg@novashop.vn', phone: '0971990022', taxCode: '0319900221', address: '15 Lê Duẩn, Quận 1, TP.HCM', website: 'https://novashop.vn', industry: 'Thương mại điện tử', customerType: 'SME', customerTier: 'STANDARD', assignedTo: thaoId, status: 'INACTIVE' },
  ].map((c, idx) => ({
    _id: new ObjectId(),
    ...c,
    contacts: [
      { _id: new ObjectId(), fullName: c.contactName, position: 'Đại diện phụ trách', phone: c.phone, email: c.email, isPrimary: true },
    ],
    createdAt: daysFromNow(-(60 - idx * 4)),
    updatedAt: now,
  }));

  await custColl.insertMany(customersData);

  // 12 Leads (Khách hàng tiềm năng — đúng schema crmLeads)
  const leadsData = [
    { code: 'LEAD-001', fullName: 'Nguyễn Minh Anh', company: 'Công Ty Cổ Phần Dệt May Nam Định', jobTitle: 'Trưởng Phòng CNTT', phone: '0912998877', email: 'minhanh.nguyen@namdinhtextile.vn', source: 'WEBSITE', status: 'NEW', budget: 180000000, assignedTo: khoaId, note: 'Quan tâm gói 80 License Microsoft 365 & ERP sản xuất' },
    { code: 'LEAD-002', fullName: 'Trần Hoàng Quân', company: 'Viện Công Nghệ & Tự Động Hóa AI', jobTitle: 'Phó Giám Đốc Trung Tâm Dữ Liệu', phone: '0988776655', email: 'quan.tran@aitech-institute.edu.vn', source: 'EVENT', status: 'CONTACTED', budget: 420000000, assignedTo: hoaId, note: 'Cần máy chủ GPU và bản quyền ảo hóa VMware' },
    { code: 'LEAD-003', fullName: 'Lê Thu Trang', company: 'Chuỗi Nhà Hàng Cơm Quê Mộc', jobTitle: 'Giám Đốc Vận Hành', phone: '0933554433', email: 'trang.le@comquemoc.vn', source: 'FACEBOOK', status: 'QUALIFIED', budget: 145000000, assignedTo: thaoId, note: 'Đủ ngân sách, cần triển khai POS & hệ thống CRM cho 12 chi nhánh' },
    { code: 'LEAD-004', fullName: 'Đỗ Quốc Hùng', company: 'Trang Trí Nội Thất Hùng Phát', jobTitle: 'Chủ Doanh Nghiệp', phone: '0908112299', email: 'hung.do@hungphatdecor.com', source: 'COLD_CALL', status: 'DISQUALIFIED', budget: 25000000, assignedTo: thaoId, disqualifiedReason: 'Quy mô nhỏ dưới 5 nhân sự, chưa có ngân sách gói doanh nghiệp', note: 'Quy mô nhỏ dưới 5 nhân sự, chưa có nhu cầu gói doanh nghiệp' },
    { code: 'LEAD-005', fullName: 'Lê Thúy Hằng', company: 'Bất Động Sản An Gia Phát', jobTitle: 'Phó Tổng Giám Đốc', phone: '0903456789', email: 'hang.le@angiaphatland.com.vn', source: 'REFERRAL', status: 'CONVERTED', budget: 350000000, assignedTo: hoaId, isConverted: true, convertedCustomerId: customersData[1]._id, note: 'Đã chuyển đổi thành khách hàng KH-002' },
    { code: 'LEAD-006', fullName: 'Phạm Hữu Nghĩa', company: 'Công Ty Cơ Khí Chính Xác Việt Nhật', jobTitle: 'Giám Đốc Nhà Máy', phone: '0917445511', email: 'nghia.ph@vietnhatmech.vn', source: 'WEBSITE', status: 'QUALIFIED', budget: 290000000, assignedTo: khoaId, note: 'Cần bản quyền AutoCAD + máy trạm Workstation cho phòng thiết kế' },
    { code: 'LEAD-007', fullName: 'Vũ Thị Cẩm Ly', company: 'Chuỗi Spa & Thẩm Mỹ Viện Lavender', jobTitle: 'Trưởng Phòng Marketing', phone: '0904667722', email: 'ly.vtc@lavenderspa.vn', source: 'FACEBOOK', status: 'CONTACTED', budget: 110000000, assignedTo: thaoId, note: 'Hẹn demo phần mềm chăm sóc khách hàng VIP tuần tới' },
    { code: 'LEAD-008', fullName: 'Nguyễn Thành Công', company: 'Công Ty CP Giao Nhận Tân Cảng', jobTitle: 'Giám Đốc CNTT', phone: '0983223399', email: 'cong.nt@tancanglogistics.vn', source: 'REFERRAL', status: 'QUALIFIED', budget: 560000000, assignedTo: adminId, note: 'Đấu thầu nâng cấp hệ thống mạng lõi Cisco & Firewall FortiGate' },
    { code: 'LEAD-009', fullName: 'Hoàng Minh Khôi', company: 'Trường Cao Đẳng Công Nghệ Sài Gòn', jobTitle: 'Trưởng Phòng Hạ Tầng', phone: '0932114488', email: 'khoi.hm@saigoncollege.edu.vn', source: 'EVENT', status: 'NEW', budget: 210000000, assignedTo: hoaId, note: 'Xin báo giá 120 bộ máy tính phòng Lab + bản quyền Windows Edu' },
    { code: 'LEAD-010', fullName: 'Đặng Kim Ngân', company: 'Công Ty TNHH Mỹ Phẩm Thiên Nhiên Xanh', jobTitle: 'Giám Đốc Điều Hành', phone: '0965889911', email: 'ngan.dk@greenbeauty.vn', source: 'WEBSITE', status: 'NEW', budget: 95000000, assignedTo: thaoId, note: 'Đăng ký tư vấn gói CRM quản lý đại lý phân phối' },
    { code: 'LEAD-011', fullName: 'Bùi Xuân Trường', company: 'Công Ty Bảo Hiểm Nhân Thọ An Tâm', jobTitle: 'Trưởng Nhóm Dự Án', phone: '0911776633', email: 'truong.bx@antamlife.vn', source: 'REFERRAL', status: 'CONTACTED', budget: 650000000, assignedTo: khoaId, note: 'Yêu cầu hồ sơ năng lực và giải pháp bảo mật dữ liệu DLP' },
    { code: 'LEAD-012', fullName: 'Tô Ngọc Diệp', company: 'Khách Sạn Biển Xanh Resort Nha Trang', jobTitle: 'Quản Lý Vận Hành', phone: '0905998844', email: 'diep.tn@bienxanhresort.vn', source: 'COLD_CALL', status: 'QUALIFIED', budget: 175000000, assignedTo: hoaId, note: 'Cần nâng cấp hệ thống WiFi toàn khu nghỉ dưỡng (35 Access Point)' },
  ].map((l, idx) => ({
    _id: new ObjectId(),
    code: l.code,
    fullName: l.fullName,
    company: l.company,
    jobTitle: l.jobTitle,
    phone: l.phone,
    email: l.email,
    source: l.source,
    estimatedBudget: money(l.budget),
    status: l.status,
    disqualifiedReason: l.disqualifiedReason || null,
    assignedTo: l.assignedTo,
    isConverted: !!l.isConverted,
    convertedAt: l.isConverted ? daysFromNow(-12) : null,
    convertedCustomerId: l.convertedCustomerId || null,
    note: l.note,
    createdAt: daysFromNow(-(20 - idx)),
    updatedAt: now,
  }));

  await leadColl.insertMany(leadsData);

  // 14 Deals (Cơ hội bán hàng phủ đều 5 cột phễu — đúng schema crmDeals)
  const dealsData = [
    { code: 'DEAL-001', title: 'Triển khai hệ thống ERP & Quản trị tổng thể Doanh nghiệp', customer: customersData[0], value: 650000000, stage: 'WON', probability: 100, assignedTo: khoaId, closeDays: -5 },
    { code: 'DEAL-002', title: 'Cung cấp 50 License Windows Server & Kho Key Pool', customer: customersData[1], value: 185000000, stage: 'WON', probability: 100, assignedTo: hoaId, closeDays: -12 },
    { code: 'DEAL-003', title: 'Hệ thống giám sát bản quyền & Định danh IAM Ngân hàng', customer: customersData[3], value: 850000000, stage: 'NEGOTIATION', probability: 80, assignedTo: adminId, closeDays: 10 },
    { code: 'DEAL-004', title: 'Gói bản quyền Microsoft 365 Business (120 Users)', customer: customersData[2], value: 240000000, stage: 'PROPOSAL', probability: 60, assignedTo: hoaId, closeDays: 15 },
    { code: 'DEAL-005', title: 'Hợp đồng bảo trì hạ tầng IT & License POS 35 siêu thị', customer: customersData[4], value: 320000000, stage: 'NEGOTIATION', probability: 75, assignedTo: khoaId, closeDays: 8 },
    { code: 'DEAL-006', title: 'Nâng cấp Cụm Máy chủ Dell PowerEdge & Lưu trữ NAS', customer: customersData[6], value: 490000000, stage: 'WON', probability: 100, assignedTo: adminId, closeDays: -2 },
    { code: 'DEAL-007', title: 'Phần mềm quản lý đội xe & GPS Container Thời gian thực', customer: customersData[5], value: 195000000, stage: 'PROPOSAL', probability: 55, assignedTo: thaoId, closeDays: 20 },
    { code: 'DEAL-008', title: 'Triển khai tường lửa FortiGate & Chống thất thoát dữ liệu', customer: customersData[7], value: 275000000, stage: 'DISCOVERY', probability: 35, assignedTo: hoaId, closeDays: 30 },
    { code: 'DEAL-009', title: 'Hệ thống phòng Lab 80 máy trạm & Windows Education', customer: customersData[8], value: 360000000, stage: 'DISCOVERY', probability: 40, assignedTo: thaoId, closeDays: 25 },
    { code: 'DEAL-010', title: 'Tư vấn chuyển đổi số & CRM Quản lý đại lý Mê Kông', customer: customersData[10], value: 410000000, stage: 'PROPOSAL', probability: 65, assignedTo: hoaId, closeDays: 18 },
    { code: 'DEAL-011', title: 'Cung cấp 30 Laptop ThinkPad & Dịch vụ bảo hành 3 năm', customer: customersData[0], value: 540000000, stage: 'NEGOTIATION', probability: 85, assignedTo: khoaId, closeDays: 6 },
    { code: 'DEAL-012', title: 'Giải pháp sao lưu đám mây & Khôi phục thảm họa DR', customer: customersData[3], value: 620000000, stage: 'DISCOVERY', probability: 30, assignedTo: adminId, closeDays: 40 },
    { code: 'DEAL-013', title: 'Gói thiết kế hạ tầng mạng văn phòng chi nhánh Bình Dương', customer: customersData[9], value: 135000000, stage: 'LOST', probability: 0, assignedTo: khoaId, closeDays: -15 },
    { code: 'DEAL-014', title: 'Nâng cấp băng thông & License thương mại điện tử', customer: customersData[11], value: 160000000, stage: 'LOST', probability: 0, assignedTo: thaoId, closeDays: -22 },
  ].map((d, idx) => ({
    _id: new ObjectId(),
    code: d.code,
    customerId: d.customer._id,
    dealName: d.title,
    dealValue: money(d.value),
    currency: 'VND',
    pipelineStage: d.stage,
    probability: d.probability,
    assignedTo: d.assignedTo,
    expectedCloseDate: daysFromNow(d.closeDays),
    actualCloseDate: ['WON', 'LOST'].includes(d.stage) ? daysFromNow(d.closeDays) : null,
    lostReason: d.stage === 'LOST' ? 'Khách hàng tạm hoãn kế hoạch đầu tư sang năm sau' : null,
    stageEnteredAt: daysFromNow(-(10 - (idx % 7))),
    note: `Cơ hội kinh doanh trọng điểm của ${d.customer.companyName}`,
    createdAt: daysFromNow(-(35 - idx * 2)),
    updatedAt: now,
  }));

  await dealColl.insertMany(dealsData);

  // 8 Hợp đồng & Báo giá (crmContracts)
  const contractsData = [
    { code: 'HD-2026-001', title: 'Hợp đồng triển khai hệ thống ERP toàn diện Sao Mai', customer: customersData[0], deal: dealsData[0], contractType: 'MASTER', value: 650000000, status: 'ACTIVE', startOffset: -20, endOffset: 345, terms: 'Thanh toán 3 đợt: 40% - 40% - 20% sau nghiệm thu.' },
    { code: 'HD-2026-002', title: 'Hợp đồng thuê bao 50 License Windows Server & Key Pool', customer: customersData[1], deal: dealsData[1], contractType: 'SUBSCRIPTION', value: 185000000, status: 'ACTIVE', startOffset: -12, endOffset: 353, terms: 'Thuê bao 12 tháng, hỗ trợ kỹ thuật 24/7.' },
    { code: 'HD-2026-003', title: 'Hợp đồng cung cấp Cụm Máy chủ Dell & NAS Bệnh viện Tâm Trí', customer: customersData[6], deal: dealsData[5], contractType: 'MASTER', value: 490000000, status: 'ACTIVE', startOffset: -5, endOffset: 1090, terms: 'Bảo hành phần cứng 36 tháng tận nơi (Onsite).' },
    { code: 'HD-2026-004', title: 'Dự thảo hợp đồng hệ thống định danh IAM Ngân hàng Thịnh Phát', customer: customersData[3], deal: dealsData[2], contractType: 'MASTER', value: 850000000, status: 'PENDING_APPROVAL', startOffset: 10, endOffset: 375, terms: 'Đang chờ Khối Pháp chế ngân hàng phê duyệt.' },
    { code: 'BG-2026-005', title: 'Báo giá 120 License Microsoft 365 Business Standard', customer: customersData[2], deal: dealsData[3], contractType: 'QUOTATION', value: 240000000, status: 'SENT', startOffset: 0, endOffset: 30, terms: 'Báo giá có hiệu lực trong 30 ngày kể từ ngày phát hành.' },
    { code: 'BG-2026-006', title: 'Báo giá bảo trì hạ tầng IT & License POS 35 siêu thị', customer: customersData[4], deal: dealsData[4], contractType: 'QUOTATION', value: 320000000, status: 'DRAFT', startOffset: 0, endOffset: 30, terms: 'Bao gồm kiểm tra định kỳ hàng quý.' },
    { code: 'HD-2026-007', title: 'Hợp đồng bảo trì hệ thống WiFi & Firewall Dược phẩm Việt Á', customer: customersData[2], deal: dealsData[3], contractType: 'MAINTENANCE', value: 120000000, status: 'ACTIVE', startOffset: -180, endOffset: 185, terms: 'SLA phản hồi trong vòng 2 giờ làm việc.' },
    { code: 'HD-2025-099', title: 'Hợp đồng hỗ trợ kỹ thuật hạ tầng năm 2025 (Đã hết hạn)', customer: customersData[11], deal: dealsData[13], contractType: 'MAINTENANCE', value: 95000000, status: 'EXPIRED', startOffset: -390, endOffset: -25, terms: 'Đã kết thúc thời hạn, đang chờ khách hàng xem xét gia hạn.' },
  ].map((ct) => ({
    _id: new ObjectId(),
    code: ct.code,
    title: ct.title,
    customerId: ct.customer._id,
    customerName: ct.customer.companyName,
    dealId: ct.deal._id,
    dealName: ct.deal.dealName,
    contractType: ct.contractType,
    value: money(ct.value),
    currency: 'VND',
    startDate: daysFromNow(ct.startOffset),
    endDate: daysFromNow(ct.endOffset),
    signedDate: ct.status === 'ACTIVE' || ct.status === 'EXPIRED' ? daysFromNow(ct.startOffset) : null,
    status: ct.status,
    assignedTo: adminId,
    assignedToName: uMap.admin.fullName,
    terms: ct.terms,
    note: ct.terms,
    createdAt: daysFromNow(ct.startOffset - 2),
    updatedAt: now,
  }));

  await contractColl.insertMany(contractsData);

  // 10 Phiếu hỗ trợ khách hàng (crmTickets)
  const ticketsData = [
    { code: 'TCK-2026-001', title: 'Cấu hình phân quyền bổ sung cho 15 nhân sự phòng Kế Toán', customer: customersData[0], category: 'TECHNICAL', priority: 'MEDIUM', status: 'IN_PROGRESS', slaHours: 24, assigned: tuanId, desc: 'Mở quyền xuất hóa đơn điện tử trên ERP cho 15 nhân sự mới.' },
    { code: 'TCK-2026-002', title: 'Khắc phục độ trễ đồng bộ API từ chi nhánh Quận 7 về trụ sở', customer: customersData[1], category: 'INCIDENT', priority: 'URGENT', status: 'OPEN', slaHours: 4, assigned: hungId, desc: 'Chi nhánh báo tốc độ đồng bộ chậm vào khung giờ 10h-11h.' },
    { code: 'TCK-2026-003', title: 'Yêu cầu cấp thêm 10 Key Windows 11 Pro từ gói thuê bao', customer: customersData[1], category: 'LICENSE', priority: 'HIGH', status: 'IN_PROGRESS', slaHours: 8, assigned: tuanId, desc: 'Bổ sung bản quyền cho 10 máy tính mới nhập của phòng Kinh doanh.' },
    { code: 'TCK-2026-004', title: 'Kiểm tra bảo hành ổ cứng RAID máy chủ Dell PowerEdge R750', customer: customersData[6], category: 'WARRANTY', priority: 'URGENT', status: 'OPEN', slaHours: 4, assigned: hungId, desc: 'Đèn cảnh báo ổ số 3 nhấp nháy cam, cần kỹ thuật kiểm tra thay thế bảo hành.' },
    { code: 'TCK-2026-005', title: 'Hướng dẫn sử dụng báo cáo tồn kho theo thời gian thực', customer: customersData[4], category: 'TRAINING', priority: 'LOW', status: 'RESOLVED', slaHours: 48, assigned: linhId, desc: 'Đã tổ chức buổi đào tạo trực tuyến 1 giờ và gửi video hướng dẫn.' },
    { code: 'TCK-2026-006', title: 'Cập nhật chứng chỉ SSL cho cổng thông tin khách hàng', customer: customersData[3], category: 'SECURITY', priority: 'HIGH', status: 'IN_PROGRESS', slaHours: 12, assigned: tuanId, desc: 'Gia hạn chứng chỉ Wildcard SSL trước ngày hết hạn.' },
    { code: 'TCK-2026-007', title: 'Xuất lại hóa đơn VAT đợt 1 hợp đồng HD-2026-001', customer: customersData[0], category: 'BILLING', priority: 'MEDIUM', status: 'CLOSED', slaHours: 24, assigned: uMap['hanh.acc']._id, desc: 'Đã phát hành lại hóa đơn điện tử đúng mã số thuế mới.' },
    { code: 'TCK-2026-008', title: 'Tích hợp thông báo Zalo OA khi có đơn hàng mới', customer: customersData[10], category: 'TECHNICAL', priority: 'MEDIUM', status: 'OPEN', slaHours: 24, assigned: linhId, desc: 'Khách hàng muốn đẩy thông báo tự động về tài khoản Zalo của đại lý.' },
    { code: 'TCK-2026-009', title: 'Kiểm tra lỗi không đăng nhập được VPN từ xa cho Giám đốc', customer: customersData[2], category: 'INCIDENT', priority: 'HIGH', status: 'RESOLVED', slaHours: 6, assigned: hungId, desc: 'Đã cấp lại cấu hình VPN FortiClient và kiểm tra kết nối ổn định.' },
    { code: 'TCK-2026-010', title: 'Tư vấn nâng cấp băng thông đường truyền PACS chẩn đoán hình ảnh', customer: customersData[6], category: 'TECHNICAL', priority: 'MEDIUM', status: 'CLOSED', slaHours: 24, assigned: tuanId, desc: 'Đã gửi phương án nâng cấp cáp quang 10Gbps nội bộ.' },
  ].map((tk, idx) => {
    const assignee = allUsers.find((u) => u._id.equals(tk.assigned)) || uMap.admin;
    return {
      _id: new ObjectId(),
      code: tk.code,
      title: tk.title,
      customerId: tk.customer._id,
      customerName: tk.customer.companyName,
      category: tk.category,
      priority: tk.priority,
      status: tk.status,
      slaHours: tk.slaHours,
      assignedTo: assignee._id,
      assignedToName: assignee.fullName,
      dueDate: daysFromNow(idx % 3 === 0 ? 1 : 3),
      description: tk.desc,
      resolutionNote: ['RESOLVED', 'CLOSED'].includes(tk.status) ? 'Đã xử lý hoàn tất và khách hàng xác nhận hài lòng.' : null,
      createdAt: daysFromNow(-(10 - idx)),
      updatedAt: now,
    };
  });

  await ticketColl.insertMany(ticketsData);

  // 16 Thẻ Kanban bàn giao triển khai (phủ đều 4 cột & gán cho nhiều nhân sự để User View có dữ liệu thực)
  const mkAssignee = (u) => ({ userId: u._id, name: u.fullName, avatar: u.avatar });
  const kanbanCardsData = [
    { col: col0, cust: customersData[5], title: 'Gửi báo giá phần mềm quản lý đội xe & GPS Container', desc: 'Soạn phụ lục kỹ thuật kèm chính sách chiết khấu thanh toán trả trước 1 năm', prio: 'LOW', due: 5, users: [thaoId, khoaId], checks: [{ title: 'Khảo sát số lượng đầu xe', isCompleted: true }, { title: 'Gửi file báo giá PDF', isCompleted: false }] },
    { col: col0, cust: customersData[7], title: 'Khảo sát mô hình mạng nhà máy May Phương Đông', desc: 'Đo đạc vị trí đặt tường lửa FortiGate và các Switch phân tầng', prio: 'HIGH', due: 3, users: [hungId, tuanId], checks: [{ title: 'Lập sơ đồ mạng hiện trạng', isCompleted: false }, { title: 'Đề xuất cấu hình thiết bị', isCompleted: false }] },
    { col: col0, cust: customersData[8], title: 'Chuẩn bị danh sách 80 License Windows Education', desc: 'Kiểm tra kho Pool Key và lên đơn đặt hàng bổ sung từ Microsoft', prio: 'MEDIUM', due: 6, users: [tuanId], checks: [{ title: 'Đối chiếu tồn kho Pool Key', isCompleted: true }, { title: 'Đặt hàng NCC', isCompleted: false }] },
    { col: col0, cust: customersData[10], title: 'Thu thập quy trình đặt hàng của 45 đại lý Mê Kông', desc: 'Phỏng vấn bộ phận kinh doanh để cấu hình phễu CRM phù hợp', prio: 'MEDIUM', due: 7, users: [hoaId, thaoId], checks: [{ title: 'Họp kick-off với khách hàng', isCompleted: false }] },
    { col: col1, cust: customersData[0], title: 'Khảo sát hạ tầng mạng & Máy chủ phục vụ cài đặt ERP', desc: 'Phối hợp với CTO Sao Mai để cấu hình VPN và phân quyền môi trường Staging', prio: 'HIGH', due: 2, users: [tuanId, hungId], checks: [{ title: 'Nhận thông tin truy cập máy chủ', isCompleted: true }, { title: 'Cài đặt môi trường Staging', isCompleted: true }, { title: 'Kiểm thử tải hệ thống', isCompleted: false }] },
    { col: col1, cust: customersData[4], title: 'Cấu hình tự động đồng bộ tồn kho giữa 35 siêu thị', desc: 'Thiết lập webhook đẩy số liệu realtime từ máy POS về trụ sở chính', prio: 'HIGH', due: 4, users: [linhId, tuanId], checks: [{ title: 'Xây dựng API Webhook', isCompleted: true }, { title: 'Thử nghiệm tại 5 chi nhánh mẫu', isCompleted: false }] },
    { col: col1, cust: customersData[2], title: 'Chuyển đổi dữ liệu Email 120 nhân sự sang Microsoft 365', desc: 'Di chuyển hộp thư cũ sang Exchange Online không gián đoạn công việc', prio: 'MEDIUM', due: 5, users: [hungId, linhId], checks: [{ title: 'Xác thực tên miền DNS', isCompleted: true }, { title: 'Đồng bộ 60 hộp thư đợt 1', isCompleted: true }, { title: 'Đồng bộ 60 hộp thư đợt 2', isCompleted: false }] },
    { col: col1, cust: customersData[3], title: 'Tích hợp SSO & Xác thực 2 bước cho Khối Pháp chế', desc: 'Kết nối Active Directory nội bộ với cổng định danh IAM', prio: 'URGENT', due: 2, users: [tuanId, adminId], checks: [{ title: 'Cấu hình SAML 2.0', isCompleted: true }, { title: 'Kiểm thử bảo mật đăng nhập', isCompleted: false }] },
    { col: col2, cust: customersData[1], title: 'Kích hoạt 50 License Windows Server & Đối soát Key Pool', desc: 'Xuất biên bản bàn giao bản quyền và bàn giao chứng nhận cho chị Hằng', prio: 'URGENT', due: 1, users: [tuanId, hoaId], checks: [{ title: 'Xuất 50 key từ Pool', isCompleted: true }, { title: 'Kích hoạt trên máy trạm', isCompleted: true }, { title: 'Ký biên bản đối soát', isCompleted: false }] },
    { col: col2, cust: customersData[6], title: 'Kiểm tra kết nối nội mạng PACS Server phòng chụp MRI', desc: 'Phối hợp đội IT bệnh viện kiểm tra tốc độ đường truyền 10Gbps', prio: 'URGENT', due: 1, users: [hungId, tuanId], checks: [{ title: 'Lắp đặt cụm máy chủ Dell', isCompleted: true }, { title: 'Đo băng thông thực tế', isCompleted: true }, { title: 'Nghiệm thu phòng Chẩn đoán', isCompleted: false }] },
    { col: col2, cust: customersData[3], title: 'Nghiệm thu gói bản quyền mã hóa dữ liệu HSM', desc: 'Chờ phòng An ninh mạng ngân hàng ký biên bản kiểm thử xâm nhập (Pentest)', prio: 'URGENT', due: 3, users: [adminId, linhId], checks: [{ title: 'Cài đặt module HSM', isCompleted: true }, { title: 'Chạy kịch bản Pentest', isCompleted: true }, { title: 'Ký nghiệm thu giai đoạn 2', isCompleted: false }] },
    { col: col2, cust: customersData[0], title: 'Bàn giao tài liệu hướng dẫn sử dụng DatVietSo ERP v2.0', desc: 'Gửi bản thảo tài liệu HDSD và video demo cho phòng Mua hàng duyệt', prio: 'MEDIUM', due: 2, users: [hoaId, linhId], checks: [{ title: 'Biên soạn tài liệu PDF', isCompleted: true }, { title: 'Quay video thao tác mẫu', isCompleted: false }] },
    { col: col3, cust: customersData[4], title: 'Tập huấn sử dụng hệ thống cho 50 thu ngân trưởng', desc: 'Hoàn tất đào tạo trực tuyến qua Google Meet và cấp tài liệu tóm tắt', prio: 'MEDIUM', due: -3, users: [hoaId, thaoId], checks: [{ title: 'Tổ chức 2 buổi đào tạo', isCompleted: true }, { title: 'Gửi bộ tài liệu PDF', isCompleted: true }] },
    { col: col3, cust: customersData[0], title: 'Ký phụ lục hợp đồng hỗ trợ kỹ thuật 24/7 (SLA)', desc: 'Đôi bên đã ký số hợp đồng SLA cam kết thời gian phản hồi dưới 15 phút', prio: 'LOW', due: -5, users: [adminId, khoaId], checks: [{ title: 'Rà soát điều khoản SLA', isCompleted: true }, { title: 'Ký số hai bên', isCompleted: true }] },
    { col: col3, cust: customersData[6], title: 'Lắp đặt tủ Rack 42U và hệ thống UPS dự phòng phòng Server', desc: 'Đã hoàn thiện đi dây gọn gàng, dán nhãn cổng và đo tải nguồn điện', prio: 'HIGH', due: -4, users: [hungId], checks: [{ title: 'Lắp đặt tủ Rack & UPS', isCompleted: true }, { title: 'Kiểm thử mất điện giả lập', isCompleted: true }] },
    { col: col3, cust: customersData[1], title: 'Cấp tài khoản khách hàng tra cứu bảo hành trực tuyến', desc: 'Bàn giao tài khoản đăng nhập cho đại diện BĐS An Gia Phát', prio: 'LOW', due: -2, users: [adminId, hoaId], checks: [{ title: 'Tạo tài khoản Customer', isCompleted: true }, { title: 'Gửi hướng dẫn đăng nhập', isCompleted: true }] },
  ].map((c, idx) => ({
    _id: new ObjectId(),
    boardId: board._id,
    columnId: c.col,
    customerId: c.cust._id,
    customerCode: c.cust.code,
    customerName: c.cust.companyName,
    title: c.title,
    description: c.desc,
    priority: c.prio,
    startDate: daysFromNow(-(10 - (idx % 6))),
    dueDate: daysFromNow(c.due),
    position: idx + 1,
    assignees: c.users.map((uid) => mkAssignee(allUsers.find((u) => u._id.equals(uid)))),
    checklists: c.checks.map((ck, cIdx) => ({ _id: new ObjectId(), title: ck.title, isCompleted: ck.isCompleted, position: cIdx })),
    tagIds: [],
    isCompleted: c.col.equals(col3),
    completedAt: c.col.equals(col3) ? daysFromNow(-1) : null,
    comments: [],
    attachments: [],
    createdBy: adminId,
    createdAt: daysFromNow(-(12 - (idx % 8))),
    updatedAt: now,
  }));

  await cardColl.insertMany(kanbanCardsData);

  // 18 Nhật ký hoạt động CRM (crmActivities)
  const activitiesData = [
    { cust: customersData[0], deal: dealsData[0], type: 'MEETING', title: 'Họp thống nhất lộ trình triển khai ERP Giai đoạn 1', desc: 'CTO Trần Quốc Tuấn đồng ý kế hoạch golive đầu tháng tới', user: khoaId, status: 'COMPLETED', offset: -2 },
    { cust: customersData[1], deal: dealsData[1], type: 'EMAIL', title: 'Gửi biên bản bàn giao 50 License Windows Server', desc: 'Đã đính kèm chứng nhận bản quyền và hướng dẫn kích hoạt', user: hoaId, status: 'COMPLETED', offset: -1 },
    { cust: customersData[3], deal: dealsData[2], type: 'MEETING', title: 'Trình bày phương án bảo mật IAM với Ban Điều hành Ngân hàng', desc: 'Đạt 95% tiêu chí kỹ thuật, bổ sung chứng chỉ ISO 27001', user: adminId, status: 'COMPLETED', offset: -3 },
    { cust: customersData[2], deal: dealsData[3], type: 'CALL', title: 'Gọi xác nhận số lượng nhân sự dùng Microsoft 365', desc: 'Khách hàng xác nhận nâng từ 100 lên 120 tài khoản Business Standard', user: hoaId, status: 'COMPLETED', offset: -4 },
    { cust: customersData[4], deal: dealsData[4], type: 'MEETING', title: 'Demo hệ thống đồng bộ POS thời gian thực cho 35 siêu thị', desc: 'Giám đốc vận hành đánh giá cao tốc độ xử lý dưới 1 giây', user: khoaId, status: 'COMPLETED', offset: -2 },
    { cust: customersData[6], deal: dealsData[5], type: 'TASK', title: 'Bàn giao cụm máy chủ Dell PowerEdge tại Đà Nẵng', desc: 'Đội ngũ kỹ thuật IT đã lắp đặt, cấu hình RAID 10 hoàn chỉnh', user: hungId, status: 'COMPLETED', offset: -1 },
    { cust: customersData[5], deal: dealsData[6], type: 'CALL', title: 'Tư vấn gói bản quyền theo dõi Container GPS', desc: 'Hẹn gửi báo giá chi tiết và hợp đồng mẫu trước thứ Sáu', user: thaoId, status: 'TODO', offset: 1 },
    { cust: customersData[7], deal: dealsData[7], type: 'MEETING', title: 'Khảo sát hệ thống tường lửa tại nhà máy Bình Dương', desc: 'Lịch hẹn 09:00 sáng với Trưởng phòng IT khách hàng', user: tuanId, status: 'TODO', offset: 2 },
    { cust: customersData[8], deal: dealsData[8], type: 'EMAIL', title: 'Gửi hồ sơ năng lực và chính sách giá giáo dục', desc: 'Đã gửi bảng giá ưu đãi dành riêng cho đơn vị đào tạo', user: thaoId, status: 'COMPLETED', offset: -3 },
    { cust: customersData[10], deal: dealsData[9], type: 'MEETING', title: 'Khởi động phân tích nghiệp vụ CRM phân phối Mê Kông', desc: 'Thống nhất các bước thu thập yêu cầu với phòng Kinh doanh', user: hoaId, status: 'TODO', offset: 3 },
    { cust: customersData[0], deal: dealsData[10], type: 'CALL', title: 'Thương thảo điều khoản bảo hành 3 năm cho lô 30 Laptop ThinkPad', desc: 'Khách yêu cầu cam kết có máy dự phòng thay thế trong 24 giờ', user: khoaId, status: 'TODO', offset: 1 },
    { cust: customersData[6], deal: dealsData[5], type: 'NOTE', title: 'Ghi nhận yêu cầu kiểm tra ổ cứng RAID máy chủ PACS', desc: 'Đã tạo phiếu hỗ trợ TCK-2026-004 cho nhóm kỹ thuật IT', user: tuanId, status: 'COMPLETED', offset: 0 },
  ].map((a) => ({
    _id: new ObjectId(),
    customerId: a.cust._id,
    dealId: a.deal._id,
    activityType: a.type,
    title: a.title,
    description: a.desc,
    scheduledAt: daysFromNow(a.offset),
    completedAt: a.status === 'COMPLETED' ? daysFromNow(a.offset) : null,
    performedBy: a.user,
    createdBy: a.user,
    status: a.status,
    outcome: a.status === 'COMPLETED' ? 'Hoàn thành đúng tiến độ' : null,
    createdAt: daysFromNow(a.offset - 1),
    updatedAt: now,
  }));

  await actColl.insertMany(activitiesData);

  // 5. Quản lý Bảo hành — Phần mềm: cập nhật ngày hết hạn gần để test cảnh báo + tạo 10 License Requests đa trạng thái
  console.log('-> Bước 5: Nạp & đồng bộ dữ liệu Bảo hành Phần mềm (Digital Assets & License Requests)');
  const digColl = db.collection('digitalAssets');
  const licReqColl = db.collection('licenseRequests');

  const digAssets = await digColl.find({}).toArray();
  // Đảm bảo có 2 gói phần mềm sắp hết hạn (còn 6 ngày & 19 ngày) để chuông thông báo + cảnh báo hiện lên
  if (digAssets[0]) {
    await digColl.updateOne({ _id: digAssets[0]._id }, { $set: { expiryDate: daysFromNow(19), updatedAt: now } });
  }
  const figmaAsset = digAssets.find((d) => (d.name || '').toLowerCase().includes('figma')) || digAssets[1];
  if (figmaAsset) {
    await digColl.updateOne({ _id: figmaAsset._id }, { $set: { expiryDate: daysFromNow(6), updatedAt: now } });
  }

  const winFppAsset = digAssets.find((d) => (d.name || '').includes('FPP')) || digAssets[0];
  const winEsdAsset = digAssets.find((d) => (d.name || '').includes('ESD')) || digAssets[1] || digAssets[0];
  const m365Asset = digAssets.find((d) => (d.name || '').includes('Microsoft 365')) || digAssets[2] || digAssets[0];

  // Xóa licenseRequests cũ từ seed để nạp bộ 8 yêu cầu đồng bộ đúng ID khách hàng CRM mới
  await licReqColl.deleteMany({});

  const sampleLicReqs = [
    { code: 'REQ-2026-0001', customer: customersData[0], asset: winFppAsset, type: 'NEW', status: 'ACTIVE', itUser: tuanId, scenario: 'SCENARIO_A', note: 'Cấp mới bản quyền máy trạm kế toán' },
    { code: 'REQ-2026-0002', customer: customersData[1], asset: winFppAsset, type: 'NEW', status: 'ACTIVE', itUser: tuanId, scenario: 'SCENARIO_B', note: 'Bàn giao đợt 1 cho văn phòng Quận 3' },
    { code: 'REQ-2026-0003', customer: customersData[0], asset: winEsdAsset, type: 'NEW', status: 'ACTIVE', itUser: hungId, scenario: 'SCENARIO_A', note: 'Cấp bổ sung cho đội phát triển phần mềm' },
    { code: 'REQ-2026-0004', customer: customersData[1], asset: m365Asset, type: 'NEW', status: 'ASSIGNED_MEMBER', itUser: tuanId, scenario: 'SCENARIO_A', note: 'Chờ Admin xuất key từ Pool cho BĐS An Gia Phát' },
    { code: 'REQ-2026-0005', customer: customersData[2], asset: m365Asset, type: 'NEW', status: 'PENDING_ASSIGNMENT', itUser: null, scenario: 'SCENARIO_A', note: 'Yêu cầu mới từ Kinh doanh, chờ trưởng nhóm IT phân công' },
    { code: 'REQ-2026-0006', customer: customersData[4], asset: winEsdAsset, type: 'NEW', status: 'KEY_ALLOCATED', itUser: hungId, scenario: 'SCENARIO_A', note: 'Đã cấp key cho IT, đang triển khai kích hoạt tại siêu thị' },
    { code: 'REQ-2026-0007', customer: customersData[6], asset: winFppAsset, type: 'RENEW', status: 'ASSIGNED_MEMBER', itUser: linhId, scenario: 'SCENARIO_A', note: 'Gia hạn bản quyền máy tính phòng khám mới' },
    { code: 'REQ-2026-0008', customer: customersData[1], asset: winFppAsset, type: 'REVOKE', status: 'RETURNED', itUser: tuanId, scenario: 'SCENARIO_A', note: 'Thu hồi key từ máy nhân sự nghỉ việc về kho Pool' },
  ].map((r, idx) => {
    const itObj = r.itUser ? allUsers.find((u) => u._id.equals(r.itUser)) : null;
    return {
      _id: new ObjectId(),
      code: r.code,
      customerId: r.customer._id,
      customerCode: r.customer.code,
      customerName: r.customer.companyName,
      digitalAssetId: r.asset._id,
      licenseName: r.asset.name,
      requestType: r.type,
      status: r.status,
      scenario: r.scenario,
      assignedMemberId: itObj ? itObj._id : null,
      assignedMemberName: itObj ? itObj.fullName : null,
      assignedBy: hoaId,
      assignedByName: uMap['hoa.sales'].fullName,
      assignedByRole: uMap['hoa.sales'].role,
      reassignHistory: [],
      note: r.note,
      createdAt: daysFromNow(-(10 - idx)),
      updatedAt: now,
    };
  });

  await licReqColl.insertMany(sampleLicReqs);

  // 6. Quản lý Bảo hành — Phần cứng (16 thiết bị test đủ mọi trường hợp!)
  console.log('-> Bước 6: Nạp 16 thiết bị Bảo hành Phần cứng (đủ trạng thái & quy tắc 3 ngày)');
  const hwColl = db.collection('hardwareAssets');

  const mkHw = (cfg) => {
    // Tính ngày bắt đầu sao cho ngày kết thúc = hôm nay + cfg.endInDays
    const endDate = daysFromNow(cfg.endInDays);
    const startDate = new Date(endDate);
    startDate.setMonth(startDate.getMonth() - cfg.months);
    const creator = cfg.creator || uMap.admin;
    return {
      _id: new ObjectId(),
      name: cfg.name,
      productCode: cfg.code,
      quantity: cfg.qty,
      warrantyPeriodMonths: cfg.months,
      startDate,
      endDate,
      supplier: cfg.supplier,
      note: cfg.note || '',
      createdBy: creator._id,
      createdByName: creator.fullName,
      createdAt: daysFromNow(-cfg.createdDaysAgo),
      updatedAt: daysFromNow(-cfg.createdDaysAgo),
    };
  };

  const hardwareList = [
    // --- 5 THIẾT BỊ SẮP HẾT HẠN BẢO HÀNH (<= 30 ngày) ---
    mkHw({ name: 'Máy chủ Dell PowerEdge R740xd (Phòng Server chính)', code: 'DELL-R740-001', qty: 2, months: 36, endInDays: 3, supplier: 'FPT Synnex Việt Nam', note: 'Cần liên hệ gia hạn gói ProSupport ngay', createdDaysAgo: 0, creator: uMap['tuan.dev'] }),
    mkHw({ name: 'Tường lửa FortiGate 100F (Cổng Internet chính)', code: 'FTG-100F-02', qty: 1, months: 24, endInDays: 7, supplier: 'Công ty Cổ phần TechHorizon', note: 'Sắp hết hạn bảo hành phần cứng & FortiCare', createdDaysAgo: 1, creator: uMap['hung.it'] }),
    mkHw({ name: 'Switch Core Cisco Catalyst 9300-48P', code: 'CISCO-C9300-01', qty: 2, months: 36, endInDays: 14, supplier: 'PSD Distribution', note: 'Tầng 3 & Phòng máy chủ trung tâm', createdDaysAgo: 12, creator: uMap['tuan.dev'] }),
    mkHw({ name: 'Bộ lưu điện UPS APC Smart-UPS 3000VA', code: 'APC-SMT3000-04', qty: 3, months: 24, endInDays: 21, supplier: 'Schneider Electric VN', note: 'Kiểm tra thay thế ắc quy trước khi hết bảo hành', createdDaysAgo: 18, creator: uMap['hung.it'] }),
    mkHw({ name: 'Laptop Dell Latitude 5440 (Nhóm Kỹ Thuật)', code: 'DELL-5440-L05', qty: 5, months: 12, endInDays: 28, supplier: 'Digiworld (DGW)', note: 'Lô máy cấp cho đội lập trình viên năm 2025', createdDaysAgo: 25, creator: uMap['lan.hr'] }),

    // --- 3 THIẾT BỊ ĐÃ HẾT HẠN BẢO HÀNH ---
    mkHw({ name: 'Máy in đa năng HP LaserJet Pro MFP M428fdw', code: 'HP-M428-009', qty: 2, months: 12, endInDays: -5, supplier: 'Công ty Tin học Thành Nhân', note: 'Đặt tại phòng Hành chính & Kế toán', createdDaysAgo: 30, creator: uMap['lan.hr'] }),
    mkHw({ name: 'Bộ phát WiFi Ubiquiti UniFi U6 Pro', code: 'UBNT-U6P-12', qty: 6, months: 12, endInDays: -18, supplier: 'Việt Tuấn Distribution', note: 'Phủ sóng toàn bộ tầng 2 và phòng họp lớn', createdDaysAgo: 40, creator: uMap['hung.it'] }),
    mkHw({ name: 'Máy chiếu Epson EB-X51 (Phòng họp BGD)', code: 'EPSON-X51-01', qty: 1, months: 24, endInDays: -35, supplier: 'Minh Thông JSC', note: 'Đã quá hạn bảo hành hãng, bảo trì theo đợt', createdDaysAgo: 45, creator: uMap.admin }),

    // --- 8 THIẾT BỊ CÒN HẠN BẢO HÀNH DÀI (gồm cả mới tạo <= 3 ngày để test Sửa/Xóa) ---
    mkHw({ name: 'Máy chủ Dell PowerEdge R750 (Cụm Ảo Hóa Mới)', code: 'DELL-R750-010', qty: 2, months: 36, endInDays: 720, supplier: 'FPT Synnex Việt Nam', note: 'Vừa nhập kho — nhân viên có thể Sửa/Xóa trong 3 ngày', createdDaysAgo: 0, creator: uMap['hung.it'] }),
    mkHw({ name: 'MacBook Pro 14 inch M3 Pro 18GB/512GB', code: 'APPLE-MBP14-03', qty: 4, months: 12, endInDays: 310, supplier: 'FPT Shop Doanh Nghiệp', note: 'Trang bị cho nhóm Thiết kế UI/UX & Mobile', createdDaysAgo: 1, creator: uMap['linh.it'] }),
    mkHw({ name: 'Laptop Lenovo ThinkPad X1 Carbon Gen 11', code: 'LENOVO-X1C-08', qty: 6, months: 36, endInDays: 890, supplier: 'Synnex FPT', note: 'Cấp cho Ban Giám Đốc và Trưởng phòng', createdDaysAgo: 2, creator: uMap['hoa.sales'] }),
    mkHw({ name: 'Thiết bị lưu trữ NAS Synology RS1221+ (8 Bay)', code: 'SYNO-RS1221-01', qty: 1, months: 36, endInDays: 540, supplier: 'Mstar Corp Việt Nam', note: 'Lưu trữ bản sao lưu dữ liệu hàng đêm (Backup)', createdDaysAgo: 10, creator: uMap['tuan.dev'] }),
    mkHw({ name: 'Màn hình Dell UltraSharp 27" 4K U2723QE', code: 'DELL-U2723-15', qty: 12, months: 36, endInDays: 610, supplier: 'Phong Vũ B2B', note: 'Cấp phát cho Khối Kỹ Thuật & Công Nghệ', createdDaysAgo: 15, creator: uMap['tuan.dev'] }),
    mkHw({ name: 'Hệ thống Camera IP Hikvision 4MP + Đầu ghi NVR', code: 'HIK-NVR16-02', qty: 10, months: 24, endInDays: 420, supplier: 'Nhà An Toàn JSC', note: 'Giám sát an ninh khu vực văn phòng & kho thiết bị', createdDaysAgo: 20, creator: uMap['lan.hr'] }),
    mkHw({ name: 'Tủ Rack 42U D1000 VietRack kèm thanh nguồn PDU', code: 'VRACK-42U-01', qty: 2, months: 24, endInDays: 380, supplier: 'Công ty Cơ điện VietRack', note: 'Phòng Server tầng 3', createdDaysAgo: 28, creator: uMap.admin }),
    mkHw({ name: 'Điện thoại IP Yealink SIP-T33G (Tổng đài nội bộ)', code: 'YEALINK-T33G-20', qty: 15, months: 12, endInDays: 195, supplier: 'Ngọc Thiên Telecom', note: 'Bàn làm việc phòng Kinh Doanh & CSKH', createdDaysAgo: 35, creator: uMap['khoa.sales'] }),
  ];

  await hwColl.insertMany(hardwareList);

  // 7. Bổ sung 12 Sự kiện Lịch Công Việc quanh ngày hiện tại
  console.log('-> Bước 7: Nạp thêm 12 sự kiện Lịch công việc trong tháng hiện tại');
  const calCatColl = db.collection('calendarCategories');
  const calEvColl = db.collection('calendarEvents');
  const calCats = await calCatColl.find({}).toArray();
  const cat0 = calCats[0] || { _id: new ObjectId(), name: 'Họp nội bộ', color: '#7367F0' };
  const cat1 = calCats[1] || cat0;
  const cat2 = calCats[2] || cat0;
  const cat3 = calCats[3] || cat0;

  const mkEvent = (title, cat, dayOffset, startH, durH, loc, desc, creator) => {
    const start = new Date();
    start.setDate(start.getDate() + dayOffset);
    start.setHours(startH, 0, 0, 0);
    const end = new Date(start.getTime() + durH * 3600000);
    return {
      _id: new ObjectId(),
      title,
      description: desc,
      categoryId: cat._id,
      category: { name: cat.name, color: cat.color },
      startTime: start,
      endTime: end,
      isAllDay: false,
      location: loc,
      meetingUrl: 'https://meet.google.com/dvs-internal',
      recurrenceRule: 'NONE',
      recurrenceEnd: null,
      relatedType: 'NONE',
      relatedId: null,
      attendees: [
        { userId: adminId, name: uMap.admin.fullName, status: 'ACCEPTED', responseNote: null, createdAt: now },
        { userId: tuanId, name: uMap['tuan.dev'].fullName, status: 'ACCEPTED', responseNote: null, createdAt: now },
      ],
      reminders: [{ _id: new ObjectId(), remindBeforeMinutes: 30, channel: 'IN_APP', status: 'PENDING', createdAt: now }],
      createdBy: creator || adminId,
      createdAt: now,
      updatedAt: now,
    };
  };

  const extraEvents = [
    mkEvent('Họp giao ban đầu tuần Toàn công ty', cat0, 0, 8, 1, 'Phòng họp lớn Tầng 3', 'Tổng kết tiến độ CRM, dự án triển khai và kế hoạch tuần mới', adminId),
    mkEvent('Demo hệ thống ERP v2.0 cho Tập đoàn Sao Mai', cat1, 0, 14, 2, 'Google Meet / Văn phòng khách hàng', 'Trình diễn quy trình phê duyệt hợp đồng và báo cáo tự động', khoaId),
    mkEvent('Kiểm tra gia hạn bảo hành Máy chủ Dell R740 (còn 3 ngày)', cat2, 1, 9, 1, 'Phòng Server', 'Liên hệ FPT Synnex xác nhận báo giá gia hạn ProSupport', tuanId),
    mkEvent('Họp rà soát Phễu bán hàng & Chốt doanh số tháng', cat0, 1, 15, 2, 'Phòng họp BGD', 'Đánh giá các cơ hội đang ở giai đoạn Đàm phán', khoaId),
    mkEvent('Đào tạo nội bộ: Quy trình quản lý Pool Key & Bảo hành', cat3, 2, 10, 2, 'Hội trường tầng 2', 'Hướng dẫn nhân sự mới sử dụng phân hệ Quản lý Bảo hành', uMap['lan.hr']._id),
    mkEvent('Ký nghiệm thu giai đoạn 1 với Bệnh viện Tâm Trí', cat1, 3, 9, 2, 'Đà Nẵng / Trực tuyến', 'Bàn giao cụm máy chủ và đường truyền PACS 10Gbps', adminId),
    mkEvent('Hạn chót gia hạn bản quyền Figma Organization', cat2, 5, 16, 1, 'Hệ thống Đất Việt', 'Kiểm tra thanh toán và gia hạn trước khi hết hạn', tuanId),
    mkEvent('Khảo sát hạ tầng mạng Nhà máy May Phương Đông', cat1, 4, 8, 3, 'KCN VSIP 1, Bình Dương', 'Đo đạc vị trí đặt Firewall FortiGate và Switch phân tầng', hungId),
    mkEvent('Phỏng vấn ứng viên Kỹ sư Backend Node.js', cat0, 2, 14, 1, 'Phòng họp nhỏ 2', 'Phỏng vấn chuyên môn vòng 2 cùng Trưởng phòng Kỹ thuật', uMap['lan.hr']._id),
    mkEvent('Nghiệm thu tích hợp Webhook POS 35 siêu thị VinEco', cat2, 6, 10, 2, 'Phòng Kỹ thuật', 'Chạy kiểm thử đồng bộ tồn kho trên toàn bộ chuỗi', linhId),
    mkEvent('Sinh nhật nhân sự tháng này & Giao lưu nội bộ', cat3, 7, 16, 2, 'Khu Pantry Văn phòng', 'Tổ chức tiệc ngọt chúc mừng sinh nhật anh chị em trong tháng', uMap['lan.hr']._id),
    mkEvent('Báo cáo đối soát công nợ & Hợp đồng quý', cat0, -2, 10, 2, 'Phòng Tài chính - Kế toán', 'Đối chiếu tiến độ thanh toán hợp đồng HD-2026-001 và HD-2026-002', uMap['hanh.acc']._id),
  ];

  await calEvColl.insertMany(extraEvents);

  // 8. Cập nhật phòng Chat: thêm các nhân sự mới vào phòng Toàn Công Ty & tạo tin nhắn chưa đọc để test thông báo Chat
  console.log('-> Bước 8: Đồng bộ thành viên phòng Chat & nạp tin nhắn mới chưa đọc');
  const convColl = db.collection('conversations');
  const msgColl = db.collection('messages');

  const companyConv = await convColl.findOne({ channelType: 'general' });
  if (companyConv) {
    const existingMemberIds = new Set((companyConv.members || []).map((m) => m.userId));
    const newMembers = allUsers
      .filter((u) => u.role !== 'CUSTOMER' && u.status === 'ACTIVE' && !existingMemberIds.has(u._id.toHexString()))
      .map((u) => ({
        userId: u._id.toHexString(),
        userName: u.fullName,
        userAvatar: u.avatar,
        role: 'member',
        joinedAt: now,
        isPinned: false,
        lastReadAt: daysFromNow(-2),
      }));

    if (newMembers.length > 0) {
      await convColl.updateOne({ _id: companyConv._id }, { $push: { members: { $each: newMembers } } });
    }

    // Đặt lastReadAt của admin & tuan lùi lại 1 ngày rồi gửi 2 tin nhắn mới từ hoa.sales & hung.it
    await convColl.updateOne(
      { _id: companyConv._id },
      { $set: { 'members.$[].lastReadAt': daysFromNow(-1) } },
    );

    const freshMsg1 = buildMessage({
      conversationId: companyConv._id,
      sender: {
        id: uMap['hung.it']._id.toHexString(),
        name: uMap['hung.it'].fullName,
        avatar: uMap['hung.it'].avatar,
      },
      type: 'text',
      content: 'Chào cả nhà, máy chủ Dell PowerEdge R740 chỉ còn 3 ngày nữa hết hạn bảo hành, mọi người xem trong mục Quản lý Bảo hành giúp em nhé!',
      createdAt: new Date(Date.now() - 15 * 60000),
    });

    const freshMsg2 = buildMessage({
      conversationId: companyConv._id,
      sender: {
        id: uMap['hoa.sales']._id.toHexString(),
        name: uMap['hoa.sales'].fullName,
        avatar: uMap['hoa.sales'].avatar,
      },
      type: 'text',
      content: 'Phòng Kinh doanh vừa cập nhật thêm 14 cơ hội bán hàng mới và 12 khách hàng tiềm năng trên CRM để cả team cùng phối hợp triển khai ạ!',
      createdAt: new Date(Date.now() - 5 * 60000),
    });

    await msgColl.insertMany([freshMsg1, freshMsg2]);
    await convColl.updateOne(
      { _id: companyConv._id },
      { $set: { lastMessage: lastMessageSnapshot(freshMsg2), updatedAt: now } },
    );
  }

  // Tổng kết số lượng document thực tế
  console.log('\n================ TỔNG KẾT DỮ LIỆU ĐÃ NẠP ================');
  const summaryCols = [
    'users',
    'departments',
    'positions',
    'crmCustomers',
    'crmLeads',
    'crmDeals',
    'crmContracts',
    'crmTickets',
    'kanbanCards',
    'crmActivities',
    'digitalAssets',
    'licenseRequests',
    'hardwareAssets',
    'calendarEvents',
    'conversations',
    'messages',
  ];
  for (const name of summaryCols) {
    const cnt = await db.collection(name).countDocuments();
    console.log(`  ✔ ${name.padEnd(20)}: ${String(cnt).padStart(4)} bản ghi`);
  }
  console.log('=========================================================\n');

  await closeMongo();
}

main().catch(async (err) => {
  console.error('\n❌ Lỗi nạp dữ liệu mẫu:', err);
  if (err.errInfo) {
    console.error('Chi tiết validator:', JSON.stringify(err.errInfo, null, 2));
  }
  try { await closeMongo(); } catch {}
  process.exit(1);
});
