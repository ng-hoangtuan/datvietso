#!/usr/bin/env node
/**
 * Nạp dữ liệu mẫu chuẩn cho phân hệ CRM B2B theo Docs/tham-khao/tabCRM.md & Docs/tham-khao/dacta_crm.md:
 *  - 3 Quy trình (Pipelines) 7 giai đoạn tiếng Việt
 *  - 10 Khách hàng tiềm năng (Leads) đa nguồn + 3 Quy tắc phân bổ tự động
 *  - 8 Khách hàng tổ chức (Accounts) + 18 Liên hệ (Contacts) + Cây ra quyết định + Hồ sơ làm giàu
 *  - 14 Thương vụ (Deals) trải đều 7 cột Kanban (Có nhu cầu -> Thanh toán) + Hoạt động, Base Signal, Cộng tác viên & Thảo luận
 *  - 6 Sản phẩm (Products) kèm Tài liệu, Khóa đào tạo Sales & Phản hồi khách hàng
 *  - 3 Lát cắt Báo cáo kinh doanh đã lưu theo phân quyền
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { ObjectId } = require('mongodb');
const { connectMongo, closeMongo } = require('./db/mongo');

const daysAgo = (n) => new Date(Date.now() - n * 86400000);
const daysAhead = (n) => new Date(Date.now() + n * 86400000);

const STAGES_7 = [
  { code: 'CO_NHU_CAU', name: 'Có nhu cầu', order: 1, probability: 10, color: '#6366F1' },
  { code: 'TIEP_CAN', name: 'Tiếp cận', order: 2, probability: 20, color: '#3B82F6' },
  { code: 'DEMO', name: 'Demo sản phẩm', order: 3, probability: 40, color: '#0EA5E9' },
  { code: 'BAO_GIA', name: 'Gửi báo giá', order: 4, probability: 60, color: '#F59E0B' },
  { code: 'DAM_PHAN', name: 'Đàm phán', order: 5, probability: 80, color: '#F97316' },
  { code: 'CHOT_HOP_DONG', name: 'Chốt hợp đồng', order: 6, probability: 95, color: '#10B981' },
  { code: 'THANH_TOAN', name: 'Thanh toán', order: 7, probability: 100, color: '#16A34A' },
];

async function seedCrm() {
  const db = await connectMongo();
  const now = new Date();

  // Gỡ validator schema cũ của crmLeads / crmDeals / crmCustomers nếu còn tồn tại để khớp ERD mới
  for (const colName of ['crmLeads', 'crmDeals', 'crmCustomers']) {
    try {
      await db.command({ collMod: colName, validator: {}, validationLevel: 'off' });
    } catch { /* collection chưa tồn tại thì bỏ qua */ }
  }

  const users = await db.collection('users').find({ status: 'ACTIVE' }).toArray();
  const admin = users.find((u) => u.role === 'SUPER_ADMIN') || users[0];
  const staffPool = users.filter((u) => u._id).slice(0, 5);
  const ownerAt = (i) => (staffPool[i % staffPool.length] || admin);

  // 1. Pipelines (7 giai đoạn chuẩn)
  const pipesColl = db.collection('crmPipelines');
  await pipesColl.deleteMany({});
  const pipeSoftware = { _id: new ObjectId(), code: 'PIPE-SW', name: 'Bán Phần mềm B2B', businessModel: 'Phần mềm quản trị & Chuyển đổi số', isDefault: true, stages: STAGES_7, createdAt: now, updatedAt: now };
  const pipeConsult = { _id: new ObjectId(), code: 'PIPE-DV', name: 'Dịch vụ Tư vấn Doanh nghiệp', businessModel: 'Tư vấn vận hành & Đào tạo doanh nghiệp', isDefault: false, stages: STAGES_7, createdAt: now, updatedAt: now };
  const pipeInfra = { _id: new ObjectId(), code: 'PIPE-HT', name: 'Hạ tầng & Bản quyền Chính hãng', businessModel: 'Máy chủ, Firewall, Microsoft 365 & Windows', isDefault: false, stages: STAGES_7, createdAt: now, updatedAt: now };
  await pipesColl.insertMany([pipeSoftware, pipeConsult, pipeInfra]);

  // 2. Accounts (giữ lại danh sách khách hàng sẵn có nếu đang liên kết License, cập nhật đủ trường B2B)
  const accColl = db.collection('crmCustomers');
  let accounts = await accColl.find({}).sort({ code: 1 }).toArray();
  if (accounts.length < 6) {
    const baseAccounts = [
      { code: 'KH-001', companyName: 'Tập đoàn Công nghệ Số Sao Mai', contactName: 'Ông Trần Quốc Tuấn', email: 'tuantran@saomai-tech.vn', phone: '0912345678', industry: 'Công nghệ & Phần mềm', region: 'TP. Hồ Chí Minh', companySize: '201 - 500 nhân sự', annualRevenue: '100 - 500 tỷ', icpId: 'icp-1', customerTier: 'VIP', status: 'ACTIVE', address: 'Quận 1, TP. Hồ Chí Minh' },
      { code: 'KH-002', companyName: 'Tổng Công ty Hóa chất Đức Giang', contactName: 'Ông Nguyễn Văn Minh', email: 'minh.nv@ducgiangchem.vn', phone: '0903456789', industry: 'Sản xuất Công nghiệp', region: 'Hà Nội', companySize: 'Trên 500 nhân sự', annualRevenue: 'Trên 500 tỷ', icpId: 'icp-3', customerTier: 'VIP', status: 'ACTIVE', address: 'Long Biên, Hà Nội' },
      { code: 'KH-003', companyName: 'Ngân hàng TMCP Thịnh Phát', contactName: 'Ông Phạm Thanh Bình', email: 'binh.pt@thinhphatbank.vn', phone: '0909887766', industry: 'Tài chính - Ngân hàng', region: 'Hà Nội', companySize: 'Trên 500 nhân sự', annualRevenue: 'Trên 500 tỷ', icpId: 'icp-2', customerTier: 'VIP', status: 'ACTIVE', address: 'Hoàn Kiếm, Hà Nội' },
      { code: 'KH-004', companyName: 'Công ty Logistics Elite Link', contactName: 'Bà Lê Thúy Hằng', email: 'hang.le@elitelink.vn', phone: '0918223344', industry: 'Logistics & Xuất nhập khẩu', region: 'TP. Hồ Chí Minh', companySize: '51 - 200 nhân sự', annualRevenue: '100 - 500 tỷ', icpId: 'icp-3', customerTier: 'GOLD', status: 'ACTIVE', address: 'Quận 7, TP. Hồ Chí Minh' },
      { code: 'KH-005', companyName: 'Hệ thống Bệnh viện Quốc tế Tâm Trí', contactName: 'BS. Võ Thành Nhân', email: 'nhan.vt@tamtrihospital.vn', phone: '0932556677', industry: 'Y tế - Bệnh viện', region: 'Đà Nẵng', companySize: '201 - 500 nhân sự', annualRevenue: '100 - 500 tỷ', icpId: 'icp-4', customerTier: 'GOLD', status: 'ACTIVE', address: 'Hải Châu, Đà Nẵng' },
      { code: 'KH-006', companyName: 'Bất động sản An Gia Phát', contactName: 'Bà Đặng Bảo Ngọc', email: 'ngoc.db@angiaphat.vn', phone: '0987654321', industry: 'Bất động sản', region: 'TP. Hồ Chí Minh', companySize: '51 - 200 nhân sự', annualRevenue: '20 - 100 tỷ', icpId: 'icp-1', customerTier: 'SILVER', status: 'ACTIVE', address: 'Thủ Đức, TP. Hồ Chí Minh' },
    ];
    for (const a of baseAccounts) {
      await accColl.updateOne({ code: a.code }, { $setOnInsert: { ...a, assignedTo: admin._id, contacts: [], createdAt: daysAgo(30), updatedAt: now } }, { upsert: true });
    }
    accounts = await accColl.find({}).sort({ code: 1 }).toArray();
  } else {
    const regions = ['TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng', 'TP. Hồ Chí Minh'];
    const sizes = ['201 - 500 nhân sự', 'Trên 500 nhân sự', '51 - 200 nhân sự'];
    const icps = ['icp-1', 'icp-2', 'icp-3', 'icp-4'];
    for (let i = 0; i < accounts.length; i++) {
      await accColl.updateOne(
        { _id: accounts[i]._id },
        { $set: { region: accounts[i].region || regions[i % regions.length], companySize: accounts[i].companySize || sizes[i % sizes.length], icpId: accounts[i].icpId || icps[i % icps.length], annualRevenue: accounts[i].annualRevenue || '100 - 500 tỷ' } },
      );
    }
    accounts = await accColl.find({}).sort({ code: 1 }).toArray();
  }

  // 3. Contacts (Liên hệ gắn vai trò ra quyết định & thói quen tương tác)
  const contactsColl = db.collection('crmContacts');
  await contactsColl.deleteMany({});
  const contactDocs = [];
  for (let i = 0; i < Math.min(8, accounts.length); i++) {
    const a = accounts[i];
    contactDocs.push(
      { _id: new ObjectId(), accountId: a._id, accountName: a.companyName, fullName: a.contactName || `Giám đốc ${a.code}`, titleOrRole: 'Tổng Giám đốc / Phó TGĐ', decisionRole: 'PRIMARY_DECISION_MAKER', email: a.email || `ceo@${a.code.toLowerCase()}.vn`, phone: a.phone || '0901234567', interactionNotes: 'Thường làm việc buổi sáng 08:30–11:00, ưu tiên báo cáo ngắn gọn tập trung ROI.', createdAt: daysAgo(20), updatedAt: now },
      { _id: new ObjectId(), accountId: a._id, accountName: a.companyName, fullName: ['Anh Lê Hoàng Long', 'Anh Nguyễn Tiến Dũng', 'Anh Trần Minh Quân', 'Chị Vũ Thu Trang'][i % 4], titleOrRole: 'Giám đốc Công nghệ (CTO) / Trưởng phòng IT', decisionRole: 'TECH_LEAD', email: `it.${i + 1}@${a.code.toLowerCase()}.vn`, phone: `091422330${i}`, interactionNotes: 'Quan tâm sâu đến phân quyền chi tiết, bảo mật nội bộ và khả năng tích hợp dữ liệu.', createdAt: daysAgo(18), updatedAt: now },
      { _id: new ObjectId(), accountId: a._id, accountName: a.companyName, fullName: ['Chị Phạm Thu Hà', 'Chị Đỗ Lan Anh', 'Bà Nguyễn Thị Hương', 'Anh Bùi Quang Huy'][i % 4], titleOrRole: 'Kế toán trưởng / Trưởng phòng Mua hàng', decisionRole: 'BUDGET_PAYER', email: `finance.${i + 1}@${a.code.toLowerCase()}.vn`, phone: `098344550${i}`, interactionNotes: 'Thẩm định báo giá, chứng từ hóa đơn VAT và tiến độ thanh toán từng đợt.', createdAt: daysAgo(15), updatedAt: now },
    );
  }
  await contactsColl.insertMany(contactDocs);

  // 4. Products (6 sản phẩm kèm Tài liệu, Đào tạo & Phản hồi — FR-07)
  const prodColl = db.collection('crmProducts');
  await prodColl.deleteMany({});
  const products = [
    { _id: new ObjectId(), code: 'SP-CRM-ENT', name: 'Nền tảng DatVietSo CRM Enterprise', category: 'Phần mềm B2B', basePrice: 180000000, unitPrice: 180000000, baselineRevenue: 720000000, description: 'Quản trị phễu bán hàng 7 giai đoạn, Account 360°, Base Signal & Báo cáo dự báo.', story: 'Đúc kết từ thực tiễn vận hành bán hàng B2B doanh nghiệp Việt, biến kinh doanh thành khoa học đo lường được.', docsAndUpdates: ['Tài liệu HDSD v2.4 — Phễu bán hàng & Cộng tác đa vai trò', 'Cập nhật tính năng Base Signal theo dõi mở báo giá', 'Kịch bản Demo chuẩn 30 phút cho doanh nghiệp 100+ nhân sự'], isActive: true, viewsCount: 420, createdAt: daysAgo(60), updatedAt: now },
    { _id: new ObjectId(), code: 'SP-HRM-FLOW', name: 'Bộ giải pháp Văn phòng số & Quy trình Nội bộ', category: 'Phần mềm B2B', basePrice: 145000000, unitPrice: 145000000, baselineRevenue: 435000000, description: 'Số hóa phê duyệt, Chat phòng ban, Lịch làm việc và Quản trị nhân sự tập trung.', story: 'Giúp doanh nghiệp vận hành đồng bộ không giấy tờ, loại bỏ tắc nghẽn phê duyệt giữa các phòng ban.', docsAndUpdates: ['Hướng dẫn triển khai quy trình phê duyệt chuẩn', 'Tài liệu tích hợp phân quyền IAM'], isActive: true, viewsCount: 310, createdAt: daysAgo(55), updatedAt: now },
    { _id: new ObjectId(), code: 'SP-M365-PRO', name: 'Gói Bản quyền Microsoft 365 Business (100 Users)', category: 'Bản quyền & Hạ tầng', basePrice: 360000000, unitPrice: 360000000, baselineRevenue: 1080000000, description: 'Bản quyền chính hãng kèm kho Pool Key quản lý kích hoạt và cảnh báo hết hạn 30 ngày.', story: 'Đảm bảo tuân thủ bản quyền 100%, minh bạch chi phí theo từng nhân sự.', docsAndUpdates: ['Bảng so sánh gói M365 Basic vs Standard vs Premium', 'Quy trình di chuyển dữ liệu Email lên Exchange Online'], isActive: true, viewsCount: 285, createdAt: daysAgo(45), updatedAt: now },
    { _id: new ObjectId(), code: 'SP-CONSULT', name: 'Dịch vụ Tư vấn Chiến lược Tăng trưởng & Chuẩn hóa Sales', category: 'Dịch vụ Tư vấn', basePrice: 120000000, unitPrice: 120000000, baselineRevenue: 360000000, description: 'Thiết kế Pipeline B2B, bộ từ điển ICP/Pain Point/USP và huấn luyện trực tiếp đội Sales.', story: 'Đồng hành cùng Ban Giám đốc xây dựng cỗ máy bán hàng có thể nhân bản.', docsAndUpdates: ['Framework 7 bước chốt hợp đồng B2B', 'Bộ mẫu Email & Kịch bản xử lý từ chối'], isActive: true, viewsCount: 195, createdAt: daysAgo(40), updatedAt: now },
    { _id: new ObjectId(), code: 'SP-SRV-DELL', name: 'Cụm Máy chủ Dell PowerEdge & Tường lửa FortiGate', category: 'Bản quyền & Hạ tầng', basePrice: 257000000, unitPrice: 257000000, baselineRevenue: 514000000, description: 'Hạ tầng máy chủ bảo mật cao kèm gói bảo hành tận nơi ProSupport 36 tháng.', story: 'Nền tảng phần cứng bền bỉ giúp hệ thống phần mềm doanh nghiệp vận hành 99.99%.', docsAndUpdates: ['Thông số kỹ thuật Dell R750 & FortiGate 100F', 'Chính sách bảo hành & SLA 15 phút'], isActive: true, viewsCount: 164, createdAt: daysAgo(35), updatedAt: now },
  ];
  await prodColl.insertMany(products);

  // Đào tạo sản phẩm & Phản hồi khách hàng
  const trainColl = db.collection('crmProductTrainings');
  const fbColl = db.collection('crmProductFeedbacks');
  await trainColl.deleteMany({});
  await fbColl.deleteMany({});
  await trainColl.insertMany([
    { productId: products[0]._id, userId: ownerAt(0)._id, userName: ownerAt(0).fullName, courseTitle: 'Chứng chỉ Tư vấn & Demo DatVietSo CRM Enterprise', completed: true, completedAt: daysAgo(12), createdAt: daysAgo(14) },
    { productId: products[0]._id, userId: ownerAt(1)._id, userName: ownerAt(1).fullName, courseTitle: 'Chứng chỉ Tư vấn & Demo DatVietSo CRM Enterprise', completed: true, completedAt: daysAgo(8), createdAt: daysAgo(10) },
    { productId: products[0]._id, userId: ownerAt(2)._id, userName: ownerAt(2).fullName, courseTitle: 'Xử lý từ chối & So sánh Đối thủ cạnh tranh', completed: false, completedAt: null, createdAt: daysAgo(3) },
    { productId: products[2]._id, userId: ownerAt(0)._id, userName: ownerAt(0).fullName, courseTitle: 'Nghiệp vụ tư vấn License Microsoft 365 & Pool Key', completed: true, completedAt: daysAgo(6), createdAt: daysAgo(7) },
  ]);
  await fbColl.insertMany([
    { productId: products[0]._id, accountName: accounts[0].companyName, channelOrType: 'FEEDBACK', content: 'Tính năng Base Signal báo ngay khi khách mở báo giá giúp đội Sales gọi chốt đúng thời điểm, tăng tỷ lệ thắng rõ rệt.', createdByName: ownerAt(0).fullName, createdAt: daysAgo(5) },
    { productId: products[0]._id, accountName: accounts[1].companyName, channelOrType: 'SUPPORT', content: 'Đề xuất bổ sung thêm quyền ẩn giá trị hợp đồng cho cộng tác viên phòng Kỹ thuật khi tham gia tư vấn giải pháp.', createdByName: ownerAt(1).fullName, createdAt: daysAgo(3) },
    { productId: products[2]._id, accountName: accounts[2].companyName, channelOrType: 'FEEDBACK', content: 'Cảnh báo hết hạn bản quyền trước 30 ngày rất hữu ích cho bộ phận mua sắm gia hạn kịp tiến độ.', createdByName: ownerAt(0).fullName, createdAt: daysAgo(2) },
  ]);

  // 5. Leads & Quy tắc phân bổ tự động (FR-01)
  const leadsColl = db.collection('crmLeads');
  const rulesColl = db.collection('crmLeadRules');
  await leadsColl.deleteMany({});
  await rulesColl.deleteMany({});
  await rulesColl.insertMany([
    { name: 'Khách hàng Enterprise TP. Hồ Chí Minh', criteriaType: 'REGION', criteriaValue: 'TP. Hồ Chí Minh', targetLevel: 'Senior Sales', memberAllocations: [{ userId: String(ownerAt(0)._id), fullName: ownerAt(0).fullName, allocationUnit: 2 }, { userId: String(ownerAt(1)._id), fullName: ownerAt(1).fullName, allocationUnit: 1 }], isActive: true, lastIndex: 0, assignedCount: 14, createdAt: daysAgo(20), updatedAt: now },
    { name: 'Doanh nghiệp quy mô lớn 200 - 500+ nhân sự', criteriaType: 'COMPANY_SIZE', criteriaValue: '200', targetLevel: 'Senior / Key Account', memberAllocations: [{ userId: String(ownerAt(0)._id), fullName: ownerAt(0).fullName, allocationUnit: 2 }, { userId: String(ownerAt(2)._id), fullName: ownerAt(2).fullName, allocationUnit: 1 }], isActive: true, lastIndex: 0, assignedCount: 9, createdAt: daysAgo(15), updatedAt: now },
    { name: 'Đầu mối cấp Ban Giám đốc / C-Level', criteriaType: 'CONTACT_ROLE', criteriaValue: 'Giám đốc', targetLevel: 'Trưởng nhóm Sales', memberAllocations: [{ userId: String(ownerAt(0)._id), fullName: ownerAt(0).fullName, allocationUnit: 1 }], isActive: true, lastIndex: 0, assignedCount: 7, createdAt: daysAgo(10), updatedAt: now },
  ]);

  await leadsColl.insertMany([
    { code: 'LD-2026-001', fullName: 'Nguyễn Hoàng Nam', company: 'Công ty Cổ phần Logistics Đông Á', email: 'nam.nh@dongalogistics.vn', phone: '0908112233', jobTitle: 'Giám đốc Vận hành (COO)', sourceChannel: 'LANDING_PAGE', demand: 'Cần triển khai CRM quản lý 40 nhân sự Sales B2B', companySize: '201 - 500', region: 'TP. Hồ Chí Minh', estimatedBudget: 240000000, status: 'NEW', assignedTo: null, deletedAt: null, createdAt: daysAgo(1), updatedAt: now },
    { code: 'LD-2026-002', fullName: 'Trần Thị Mỹ Linh', company: 'Tập đoàn Dược phẩm An Khang', email: 'linh.ttm@ankhangpharma.vn', phone: '0919334455', jobTitle: 'Trưởng phòng CNTT', sourceChannel: 'SCHEDULE_APP', demand: 'Đặt lịch Demo hệ thống CRM & quản lý bản quyền phần mềm', companySize: 'Trên 500', region: 'Hà Nội', estimatedBudget: 420000000, status: 'QUALIFIED', assignedTo: ownerAt(0)._id, deletedAt: null, createdAt: daysAgo(2), updatedAt: now },
    { code: 'LD-2026-003', fullName: 'Lê Quốc Bảo', company: 'Công ty TNHH Nội thất Hoàng Gia', email: 'bao.lq@hoanggiafurniture.vn', phone: '0938556677', jobTitle: 'Giám đốc Kinh doanh', sourceChannel: 'FACEBOOK', demand: 'Tự động phân bổ Lead từ Facebook Ads và theo dõi tỷ lệ chốt', companySize: '51 - 200', region: 'TP. Hồ Chí Minh', estimatedBudget: 125000000, status: 'NEW', assignedTo: null, deletedAt: null, createdAt: daysAgo(2), updatedAt: now },
    { code: 'LD-2026-004', fullName: 'Phạm Minh Đức', company: 'Công ty Phần mềm Việt Tiến', email: 'duc.pm@viettien-soft.vn', phone: '0977221100', jobTitle: 'CTO', sourceChannel: 'API_WEBHOOK', demand: 'Tích hợp Form đăng ký website đổ thẳng Lead về đội Sales', companySize: '51 - 200', region: 'Đà Nẵng', estimatedBudget: 160000000, status: 'CONTACTED', assignedTo: ownerAt(1)._id, deletedAt: null, createdAt: daysAgo(3), updatedAt: now },
    { code: 'LD-2026-005', fullName: 'Vũ Thị Hạnh', company: 'Hệ thống Giáo dục Minh Trí', email: 'hanh.vt@minhtriedu.vn', phone: '0904667788', jobTitle: 'Phó Hiệu trưởng', sourceChannel: 'EXCEL_MANUAL', demand: 'Nâng cấp gói Microsoft 365 cho 150 giảng viên & quản trị học viên', companySize: '201 - 500', region: 'Hà Nội', estimatedBudget: 310000000, status: 'QUALIFIED', assignedTo: ownerAt(2)._id, deletedAt: null, createdAt: daysAgo(4), updatedAt: now },
    { code: 'LD-2026-006', fullName: 'Đặng Tuấn Kiệt', company: 'Công ty Cơ khí Chính xác Bình Dương', email: 'kiet.dt@ckbd.vn', phone: '0912778899', jobTitle: 'Trưởng phòng Mua hàng', sourceChannel: 'LANDING_PAGE', demand: 'Khảo sát giải pháp quản trị khách hàng & công nợ theo hợp đồng', companySize: '0 - 50', region: 'TP. Hồ Chí Minh', estimatedBudget: 85000000, status: 'NEW', assignedTo: null, deletedAt: null, createdAt: daysAgo(5), updatedAt: now },
  ]);

  // 6. Deals trải đều 7 giai đoạn Kanban (Có nhu cầu -> Thanh toán) + Hoạt động, Base Signal & Cộng tác viên
  const dealsColl = db.collection('crmDeals');
  const actColl = db.collection('crmDealActivities');
  const cmtColl = db.collection('crmDealComments');
  await dealsColl.deleteMany({});
  await actColl.deleteMany({});
  await cmtColl.deleteMany({});

  const seedDeals = [
    { code: 'TV-2026-001', title: 'Triển khai DatVietSo CRM cho 60 Sales — Sao Mai Tech', acc: accounts[0], pipe: pipeSoftware, stage: 'BAO_GIA', val: 245000000, comp: ['comp-1', 'comp-2'], pp: ['pp-1', 'pp-2'], vp: ['vp-1', 'vp-4'], prod: products[0], owner: ownerAt(0), status: 'OPEN' },
    { code: 'TV-2026-002', title: 'Số hóa Quy trình & CRM Tổng công ty — Hóa chất Đức Giang', acc: accounts[1] || accounts[0], pipe: pipeSoftware, stage: 'DAM_PHAN', val: 480000000, comp: ['comp-1', 'comp-3'], pp: ['pp-2', 'br-1'], vp: ['vp-1', 'vp-3'], prod: products[0], owner: ownerAt(0), status: 'OPEN' },
    { code: 'TV-2026-003', title: 'Gói Bản quyền Microsoft 365 & Bảo mật — Ngân hàng Thịnh Phát', acc: accounts[2] || accounts[0], pipe: pipeInfra, stage: 'CHOT_HOP_DONG', val: 520000000, comp: ['comp-3'], pp: ['pp-3', 'br-1'], vp: ['vp-3'], prod: products[2], owner: ownerAt(1), status: 'OPEN' },
    { code: 'TV-2026-004', title: 'Tư vấn Chiến lược Tăng trưởng B2B — Elite Link Logistics', acc: accounts[3] || accounts[0], pipe: pipeConsult, stage: 'DEMO', val: 165000000, comp: ['comp-4'], pp: ['pp-1', 'pp-3'], vp: ['vp-1', 'vp-2'], prod: products[3], owner: ownerAt(1), status: 'OPEN' },
    { code: 'TV-2026-005', title: 'Hạ tầng Máy chủ Dell & Firewall — Bệnh viện Tâm Trí', acc: accounts[4] || accounts[0], pipe: pipeInfra, stage: 'THANH_TOAN', val: 380000000, comp: ['comp-2'], pp: ['pp-2'], vp: ['vp-3'], prod: products[4], owner: ownerAt(0), status: 'WON' },
    { code: 'TV-2026-006', title: 'Bộ giải pháp Văn phòng số & Chat nội bộ — An Gia Phát', acc: accounts[5] || accounts[0], pipe: pipeSoftware, stage: 'TIEP_CAN', val: 145000000, comp: ['comp-1'], pp: ['pp-1', 'br-2'], vp: ['vp-2', 'vp-3'], prod: products[1], owner: ownerAt(2), status: 'OPEN' },
    { code: 'TV-2026-007', title: 'Mở rộng 80 License phần mềm quản trị — Sao Mai Tech', acc: accounts[0], pipe: pipeSoftware, stage: 'CO_NHU_CAU', val: 124000000, comp: ['comp-2'], pp: ['pp-2'], vp: ['vp-1'], prod: products[1], owner: ownerAt(0), status: 'OPEN' },
    { code: 'TV-2026-008', title: 'Nâng cấp hệ thống báo cáo điều hành — Hóa chất Đức Giang', acc: accounts[1] || accounts[0], pipe: pipeConsult, stage: 'DEMO', val: 210000000, comp: ['comp-3'], pp: ['pp-2', 'pp-3'], vp: ['vp-1', 'vp-4'], prod: products[3], owner: ownerAt(2), status: 'OPEN' },
    { code: 'TV-2026-009', title: 'Gói Quản trị Kho Key & Bảo hành tập trung — Thịnh Phát Bank', acc: accounts[2] || accounts[0], pipe: pipeSoftware, stage: 'THANH_TOAN', val: 310000000, comp: ['comp-1'], pp: ['pp-1'], vp: ['vp-3'], prod: products[0], owner: ownerAt(1), status: 'WON' },
    { code: 'TV-2026-010', title: 'Triển khai quản lý khách hàng đa chi nhánh — Elite Link', acc: accounts[3] || accounts[0], pipe: pipeSoftware, stage: 'BAO_GIA', val: 190000000, comp: ['comp-4'], pp: ['pp-1', 'br-3'], vp: ['vp-4'], prod: products[0], owner: ownerAt(0), status: 'OPEN' },
  ];

  for (let i = 0; i < seedDeals.length; i++) {
    const item = seedDeals[i];
    const stObj = STAGES_7.find((s) => s.code === item.stage) || STAGES_7[0];
    const collab1 = ownerAt(i + 1);
    const collab2 = ownerAt(i + 2);
    const dealDoc = {
      _id: new ObjectId(),
      code: item.code,
      title: item.title,
      accountId: item.acc._id,
      accountName: item.acc.companyName,
      primaryContactName: item.acc.contactName || 'Ban Giám đốc',
      primaryContactEmail: item.acc.email || '',
      primaryContactPhone: item.acc.phone || '',
      pipelineId: item.pipe._id,
      pipelineName: item.pipe.name,
      stageCode: item.stage,
      status: item.status,
      ownerId: item.owner._id,
      expectedValue: item.val,
      probability: stObj.probability,
      industry: item.acc.industry || 'Công nghệ thông tin',
      industryGroup: 'Doanh nghiệp B2B',
      region: item.acc.region || 'TP. Hồ Chí Minh',
      demand: `Chuẩn hóa vận hành & triển khai ${item.prod.name}`,
      competitorIds: item.comp,
      painPointIds: item.pp,
      valuePropositionIds: item.vp,
      icpId: item.acc.icpId || 'icp-1',
      collaborators: [
        { userId: String(collab1._id), fullName: collab1.fullName, collaborationRole: 'Giải pháp', visibilityScope: 'PARTIAL', addedAt: daysAgo(5) },
        { userId: String(collab2._id), fullName: collab2.fullName, collaborationRole: 'Báo giá / Hợp đồng', visibilityScope: 'FULL', addedAt: daysAgo(4) },
      ],
      products: [
        { productId: String(item.prod._id), code: item.prod.code, name: item.prod.name, quantity: 1, unitPrice: item.val, quotedAmount: item.val },
      ],
      expectedCloseDate: daysAhead(12 + i * 3),
      deletedAt: null,
      createdBy: item.owner._id,
      createdAt: daysAgo(15 - i),
      updatedAt: daysAgo(i % 4),
    };
    await dealsColl.insertOne(dealDoc);

    // Tạo luồng hoạt động gồm Ghi chú, Cuộc họp, Email có Base Signal, Gọi điện
    await actColl.insertMany([
      {
        dealId: dealDoc._id,
        accountId: item.acc._id,
        userId: item.owner._id,
        userName: item.owner.fullName,
        activityType: 'EMAIL',
        title: `[Báo giá] Đề xuất thương mại — ${item.title}`,
        summary: 'Đã gửi báo giá chi tiết và hồ sơ năng lực theo mẫu chuẩn công ty. Đính kèm đường dẫn xem báo giá trực tuyến.',
        meta: { to: item.acc.email || 'khachhang@company.vn', templateName: 'Thư gửi Báo giá chính thức', opened: true, quoteLink: 'https://datvietso.vn/bao-gia/de-xuat' },
        signals: [
          { id: `sig-${i}-1`, signalType: 'OPENED', targetUrl: 'Email Báo giá', triggeredAt: daysAgo(2) },
          { id: `sig-${i}-2`, signalType: 'CLICKED_LINK', targetUrl: 'Link Báo giá & Hồ sơ năng lực', triggeredAt: daysAgo(1) },
        ],
        occurredAt: daysAgo(3),
        createdAt: daysAgo(3),
      },
      {
        dealId: dealDoc._id,
        accountId: item.acc._id,
        userId: item.owner._id,
        userName: item.owner.fullName,
        activityType: 'MEETING',
        title: `Buổi Demo giải pháp cùng Ban Giám đốc ${item.acc.companyName}`,
        summary: 'Trình bày trực tiếp luồng 7 giai đoạn phễu, sơ đồ cây ra quyết định và cơ chế phân quyền cộng tác.',
        meta: { location: 'Văn phòng khách hàng / Google Meet', participants: `${item.acc.contactName}, CTO, ${item.owner.fullName}`, postMeetingNotes: 'Khách hàng rất ấn tượng phần Base Signal & báo cáo dự báo. Yêu cầu gửi dự thảo hợp đồng trong tuần này.' },
        signals: [],
        occurredAt: daysAgo(4),
        createdAt: daysAgo(4),
      },
      {
        dealId: dealDoc._id,
        accountId: item.acc._id,
        userId: item.owner._id,
        userName: item.owner.fullName,
        activityType: 'CALL',
        title: 'Cuộc gọi trao đổi yêu cầu triển khai',
        summary: 'Trao đổi 15 phút xác nhận phạm vi người dùng, thời gian golive dự kiến và quy trình phê duyệt ngân sách.',
        meta: { duration: '15 phút', outcome: 'Đã kết nối' },
        signals: [],
        occurredAt: daysAgo(6),
        createdAt: daysAgo(6),
      },
      {
        dealId: dealDoc._id,
        accountId: item.acc._id,
        userId: item.owner._id,
        userName: item.owner.fullName,
        activityType: 'NOTE',
        title: 'Ghi chú chiến lược chốt Deal',
        summary: 'Cần phối hợp anh phụ trách Giải pháp chuẩn bị kịch bản phân quyền xem 1 phần cho phòng Kỹ thuật để thuyết phục CTO.',
        meta: {},
        signals: [],
        occurredAt: daysAgo(5),
        createdAt: daysAgo(5),
      },
    ]);

    await cmtColl.insertMany([
      { dealId: dealDoc._id, userId: admin._id, authorName: admin.fullName, authorAvatar: admin.avatar || '', body: `@${item.owner.fullName} khách vừa mở link báo giá qua Base Signal, em chủ động gọi chốt lịch đàm phán trong hôm nay nhé!`, createdAt: daysAgo(1) },
      { dealId: dealDoc._id, userId: collab1._id, authorName: collab1.fullName, authorAvatar: collab1.avatar || '', body: 'Phần phương án kỹ thuật và lộ trình triển khai 30 ngày mình đã cập nhật xong trong tài liệu đính kèm rồi nhé.', createdAt: daysAgo(1) },
    ]);
  }

  // 7. Lát cắt Báo cáo đã lưu theo phân quyền (FR-06)
  const reportsColl = db.collection('crmSavedReports');
  await reportsColl.deleteMany({});
  await reportsColl.insertMany([
    { name: 'Giá trị thương vụ trung bình theo từng nhân viên Sales', metric: 'AVG_DEAL_SIZE', groupBy: 'OWNER', chartType: 'bar', allowedRoles: 'ALL', ownerId: admin._id, ownerName: admin.fullName, createdAt: daysAgo(5) },
    { name: 'Tổng doanh thu dự kiến theo 7 giai đoạn Phễu', metric: 'DEAL_VALUE', groupBy: 'STAGE', chartType: 'bar', allowedRoles: 'ALL', ownerId: admin._id, ownerName: admin.fullName, createdAt: daysAgo(4) },
    { name: 'Báo cáo hiệu suất & Tỷ trọng giá trị theo Nhân sự (Quản lý)', metric: 'DEAL_VALUE', groupBy: 'OWNER', chartType: 'donut', allowedRoles: 'MANAGER', ownerId: admin._id, ownerName: admin.fullName, createdAt: daysAgo(2) },
  ]);

  console.log('✔ Đã nạp thành công dữ liệu mẫu CRM B2B theo Docs/tham-khao/tabCRM.md & Docs/tham-khao/dacta_crm.md!');
  await closeMongo();
}

seedCrm().catch((err) => {
  console.error('❌ Lỗi nạp dữ liệu CRM:', err);
  process.exit(1);
});
