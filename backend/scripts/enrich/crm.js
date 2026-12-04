/**
 * Phân hệ CRM B2B
 *   crmPipelines         3 quy trình, mỗi quy trình 7 giai đoạn
 *   crmCustomers         khách hàng tổ chức (Accounts 360°) + liên hệ nhúng
 *   crmContacts          liên hệ rời kèm vai trò ra quyết định & phân khúc
 *   crmLeads             khách hàng tiềm năng — CỐ Ý để nhiều lead chưa ai nhận
 *                        để kiểm thử phân bổ tự động (work balancing)
 *   crmLeadRules         quy tắc phân bổ theo vùng / quy mô / chức danh, có
 *                        allocationUnit lệch nhau để đo độ công bằng
 *   crmDeals             thương vụ trải đủ 7 giai đoạn + cộng tác viên
 *   crmDealActivities    điểm chạm, biên bản họp, Base Signal
 *   crmDealComments      trao đổi nội bộ trên thương vụ
 *   crmActivities        timeline chuẩn validator (CALL/MEETING/EMAIL/NOTE/TASK)
 *   crmProducts          danh mục sản phẩm + đào tạo + phản hồi sức khoẻ
 *   crmSavedReports      lát cắt báo cáo đã lưu
 *
 * crmSettings do routes/crm.js tự dựng (ensureSettings) nên không chạm vào;
 * các id tham chiếu 'icp-1', 'comp-1', 'pp-1', 'vp-1'... khớp với bộ mặc định đó.
 */
const { ObjectId } = require('mongodb');
const L = require('./lib');

const TIERS = ['STANDARD', 'SILVER', 'GOLD', 'VIP'];
const TYPES = ['ENTERPRISE', 'SME', 'INDIVIDUAL'];
const SIZES = ['0 - 50 nhân sự', '51 - 200 nhân sự', '201 - 500 nhân sự', 'Trên 500 nhân sự'];
const REVENUES = ['Dưới 20 tỷ', '20 - 100 tỷ', '100 - 500 tỷ', 'Trên 500 tỷ'];
const ICPS = ['icp-1', 'icp-2', 'icp-3', 'icp-4'];

const STAGES = [
  { code: 'CO_NHU_CAU', name: 'Có nhu cầu', order: 1, probability: 10, color: '#6366F1' },
  { code: 'TIEP_CAN', name: 'Tiếp cận', order: 2, probability: 20, color: '#3B82F6' },
  { code: 'DEMO', name: 'Demo sản phẩm', order: 3, probability: 40, color: '#0EA5E9' },
  { code: 'BAO_GIA', name: 'Gửi báo giá', order: 4, probability: 60, color: '#F59E0B' },
  { code: 'DAM_PHAN', name: 'Đàm phán', order: 5, probability: 80, color: '#F97316' },
  { code: 'CHOT_HOP_DONG', name: 'Chốt hợp đồng', order: 6, probability: 95, color: '#10B981' },
  { code: 'THANH_TOAN', name: 'Thanh toán', order: 7, probability: 100, color: '#16A34A' },
];

/** Phân bố thực tế: phễu hẹp dần về cuối. */
const STAGE_WEIGHTS = [
  ['CO_NHU_CAU', 20], ['TIEP_CAN', 18], ['DEMO', 15], ['BAO_GIA', 14],
  ['DAM_PHAN', 11], ['CHOT_HOP_DONG', 8], ['THANH_TOAN', 14],
];

/**
 * Vai trò ra quyết định của người liên hệ. PRIMARY_DECISION_MAKER tách riêng:
 * mỗi khách hàng chỉ được có ĐÚNG MỘT đầu mối quyết định chính, nên nó không
 * nằm trong bộ chọn ngẫu nhiên cho các liên hệ còn lại.
 */
const PRIMARY_ROLE = 'PRIMARY_DECISION_MAKER';
const DECISION_ROLES = ['TECHNICAL_EVALUATOR', 'BUDGET_HOLDER', 'INFLUENCER', 'END_USER', 'GATEKEEPER'];
const TITLES = [
  'Tổng Giám đốc', 'Phó Tổng Giám đốc', 'Giám đốc Công nghệ (CTO)', 'Giám đốc Tài chính (CFO)',
  'Giám đốc Vận hành (COO)', 'Trưởng phòng IT', 'Trưởng phòng Mua hàng', 'Trưởng phòng Kinh doanh',
  'Trưởng phòng Nhân sự', 'Chuyên viên Hạ tầng', 'Chuyên viên Mua hàng', 'Quản lý Dự án',
];
const DEMANDS = [
  'Chuẩn hoá quy trình bán hàng và dự báo doanh thu theo tháng',
  'Thay thế file Excel quản lý khách hàng đang phân tán nhiều chi nhánh',
  'Cần hệ thống chat nội bộ có phân quyền và lưu vết trao đổi',
  'Quản lý bản quyền Microsoft 365 và Windows cho toàn bộ máy trạm',
  'Số hoá quản lý tài sản thiết bị và lịch bảo hành phần cứng',
  'Đồng bộ CRM với phần mềm kế toán đang dùng',
  'Triển khai Kanban điều phối công việc liên phòng ban',
  'Cần báo cáo hiệu suất từng nhân viên kinh doanh theo tuần',
  'Chuyển đổi từ hệ thống cũ, cần hỗ trợ nhập liệu và đào tạo',
  'Yêu cầu triển khai nội bộ (on-premise) để bảo mật dữ liệu khách hàng',
];
const LOST_REASONS = [
  'Chọn nhà cung cấp khác có giá thấp hơn 15%',
  'Ngân sách năm bị cắt, hoãn sang năm sau',
  'Chưa thuyết phục được Ban Giám đốc về ROI',
  'Đối thủ có sẵn tích hợp với hệ thống ERP hiện tại',
  'Khách tự phát triển nội bộ',
];
const CHANNELS = ['LANDING_PAGE', 'FACEBOOK_LEAD', 'GOOGLE_ADS', 'REFERRAL', 'HOI_THAO', 'TELESALES', 'ZALO_OA', 'MANUAL'];
const SRC_OF_CHANNEL = {
  LANDING_PAGE: 'WEBSITE', FACEBOOK_LEAD: 'FACEBOOK', GOOGLE_ADS: 'GOOGLE_ADS',
  REFERRAL: 'REFERRAL', HOI_THAO: 'EVENT', TELESALES: 'COLD_CALL', ZALO_OA: 'OTHER', MANUAL: 'OTHER',
};

const PRODUCTS = [
  ['DVS-CRM', 'Đất Việt Số CRM B2B', 'Phần mềm B2B', 48000000, 'Quản trị khách hàng, phễu 7 bước, dự báo doanh thu'],
  ['DVS-QLTS', 'Quản Lý Tài Sản & Bản Quyền', 'Phần mềm B2B', 36000000, 'Kho thiết bị, kho key bản quyền, phiếu cấp phát, nhắc hạn'],
  ['DVS-CHAT', 'Chat Nội Bộ Realtime', 'Phần mềm B2B', 18000000, 'Kênh phòng ban, nhóm dự án, @mention, bộ sưu tập tệp'],
  ['DVS-KANBAN', 'Kanban Điều Phối Công Việc', 'Phần mềm B2B', 22000000, 'Bảng việc, WIP limit, checklist, nhật ký thay đổi'],
  ['DVS-CAL', 'Lịch Làm Việc & Nhắc Hẹn', 'Phần mềm B2B', 12000000, 'Lịch chung, lời mời, nhắc nhiều kênh'],
  ['DVS-IAM', 'Phân Quyền & Kiểm Toán', 'Phần mềm B2B', 26000000, 'Ma trận quyền, khuôn vai trò, phạm vi dữ liệu, audit log'],
  ['DVS-HRM', 'Nhân Sự & Chấm Công', 'Phần mềm B2B', 32000000, 'Hồ sơ nhân sự, chấm công, đơn phép, hợp đồng'],
  ['MS-M365-BS', 'Microsoft 365 Business Standard', 'Bản quyền', 3250000, 'Gói 1 năm/người, email tên miền riêng, Office bản cài'],
  ['MS-M365-BP', 'Microsoft 365 Business Premium', 'Bản quyền', 5400000, 'Thêm Intune, Defender, Azure AD P1'],
  ['MS-WIN11-PRO', 'Windows 11 Pro FPP', 'Bản quyền', 3890000, 'Hộp bản quyền trọn đời, chuyển máy được'],
  ['MS-WIN11-OEM', 'Windows 11 Pro OEM', 'Bản quyền', 2690000, 'Gắn mainboard, theo máy suốt vòng đời'],
  ['MS-SQL-STD', 'SQL Server 2022 Standard', 'Bản quyền', 189000000, 'Giấy phép theo lõi, 2 lõi mỗi gói'],
  ['ADOBE-CC', 'Adobe Creative Cloud All Apps', 'Bản quyền', 16800000, 'Gói doanh nghiệp 1 năm mỗi người'],
  ['AUTODESK-ACAD', 'AutoCAD LT', 'Bản quyền', 14200000, 'Thuê bao 1 năm, 1 người dùng'],
  ['SRV-DELL-R650', 'Máy chủ Dell PowerEdge R650', 'Thiết bị', 148000000, 'Xeon Silver, 64GB RAM, RAID 5, bảo hành 3 năm'],
  ['FW-FORTI-100F', 'Firewall FortiGate 100F', 'Thiết bị', 96000000, 'Kèm UTM 1 năm, throughput 10Gbps'],
  ['SW-CISCO-C9200', 'Switch Cisco Catalyst 9200 48P', 'Thiết bị', 72000000, '48 cổng PoE+, uplink 10G'],
  ['NAS-SYN-RS822', 'NAS Synology RS822+', 'Thiết bị', 42000000, '4 bay rackmount, backup tập trung'],
  ['SV-TRIENKHAI', 'Dịch vụ Triển khai & Đào tạo', 'Dịch vụ', 28000000, 'Khảo sát, cấu hình, nhập liệu, đào tạo tại chỗ'],
  ['SV-BAOTRI', 'Hợp đồng Bảo trì năm', 'Dịch vụ', 19000000, 'SLA 4 giờ, hỗ trợ từ xa và onsite'],
  ['SV-AUDIT', 'Dịch vụ Rà soát Bản quyền', 'Dịch vụ', 24000000, 'Kiểm kê giấy phép, báo cáo tuân thủ'],
  ['SV-MIGRATE', 'Dịch vụ Di trú Dữ liệu', 'Dịch vụ', 35000000, 'Chuyển dữ liệu từ hệ thống cũ, đối soát'],
];

module.exports = async function enrichCRM({ db, C }) {
  L.log('\n[2] CRM B2B');

  const hrUsers = await C('users').find({}).toArray();
  const internal = hrUsers.filter((u) => u.employee && u.status === 'ACTIVE' && u.employee.status !== 'RESIGNED');
  const deptOf = (u) => ((u.employee || {}).department || {}).code;
  const sales = internal.filter((u) => deptOf(u) === 'SALES');
  const salesPool = sales.length >= 3 ? sales : internal.slice(0, 8);
  const managers = internal.filter((u) => ['SUPER_ADMIN', 'ADMIN', 'DEPT_MANAGER', 'HR_MANAGER'].includes(u.role));
  const solutionStaff = internal.filter((u) => ['TECH', 'IT', 'QA'].includes(deptOf(u)));
  const accStaff = internal.filter((u) => deptOf(u) === 'ACC');
  const admin = internal.find((u) => u.role === 'SUPER_ADMIN') || internal[0];

  await L.wipe(db, [
    'crmCustomers', 'crmContacts', 'crmLeads', 'crmLeadRules', 'crmDeals',
    'crmDealActivities', 'crmDealComments', 'crmActivities', 'crmProducts',
    'crmProductTrainings', 'crmProductFeedbacks', 'crmSavedReports',
  ]);

  // -------------------------------------------------------------------------
  // 2.1 Quy trình bán hàng — đúng 3 quy trình / 7 giai đoạn như route mong đợi
  //     (ensurePipelines() sẽ xoá và dựng lại nếu thiếu bộ 7 bước này)
  // -------------------------------------------------------------------------
  const pipeColl = C('crmPipelines');
  await pipeColl.deleteMany({});
  const pipes = [
    { _id: new ObjectId(), code: 'PIPE-SOFTWARE', name: 'Bán Phần mềm B2B', businessModel: 'Phần mềm & Giải pháp chuyển đổi số', isDefault: true },
    { _id: new ObjectId(), code: 'PIPE-CONSULTING', name: 'Dịch vụ Tư vấn Doanh nghiệp', businessModel: 'Tư vấn vận hành, triển khai & đào tạo', isDefault: false },
    { _id: new ObjectId(), code: 'PIPE-INFRA', name: 'Hạ tầng & Bản quyền Chính hãng', businessModel: 'Máy chủ, Firewall, Microsoft 365 & Windows', isDefault: false },
  ].map((p) => ({ ...p, stages: STAGES, createdAt: L.dAgo(400), updatedAt: L.NOW }));
  await pipeColl.insertMany(pipes);
  L.log(`  ✔ ${'crmPipelines'.padEnd(24)} ${String(pipes.length).padStart(6)} doc`);

  // -------------------------------------------------------------------------
  // 2.2 Khách hàng tổ chức + liên hệ
  // -------------------------------------------------------------------------
  const accounts = [];
  const contacts = [];
  const nAcc = L.n(90);
  const nameBag = L.shuffled(L.CTY_TEN);
  for (let i = 0; i < nAcc; i++) {
    const base = nameBag[i % nameBag.length];
    const suffix = i >= nameBag.length ? ` ${L.pick(L.CTY_HAU)}` : (L.chance(0.3) ? ` ${L.pick(L.CTY_HAU)}` : '');
    const company = `${L.pick(L.CTY_LOAI)} ${base}${suffix}`;
    const slug = L.KHONG_DAU(base);
    const owner = L.pick(salesPool);
    const tierR = L.rnd();
    const tier = tierR < 0.12 ? 'VIP' : tierR < 0.3 ? 'GOLD' : tierR < 0.55 ? 'SILVER' : 'STANDARD';
    const createdAt = L.dAgo(L.ri(20, 700));
    const _id = new ObjectId();
    const primary = L.fullName(L.chance(0.7) ? 'MALE' : 'FEMALE');

    const embedded = [];
    const nContact = L.ri(2, 5);
    for (let k = 0; k < nContact; k++) {
      const nm = k === 0 ? primary : L.fullName(L.chance(0.6) ? 'MALE' : 'FEMALE');
      const title = k === 0 ? L.pick(TITLES.slice(0, 5)) : L.pick(TITLES);
      const mail = `${L.KHONG_DAU(nm.ten)}.${L.KHONG_DAU(nm.ho)}${k}@${slug}.vn`;
      const phone = `09${L.ri(10000000, 99999999)}`;
      const cid = new ObjectId();

      embedded.push({
        _id: cid, fullName: nm.full, position: title, phone, email: mail,
        isPrimary: k === 0, createdAt, updatedAt: L.NOW,
      });
      contacts.push({
        _id: cid,
        accountId: _id,
        accountName: company,
        fullName: nm.full,
        titleOrRole: title,
        decisionRole: k === 0 ? PRIMARY_ROLE : L.pick(DECISION_ROLES),
        email: mail,
        phone,
        segments: {
          'cseg-1': L.pick(['C-Level (CEO/CTO/CFO)', 'Giám đốc bộ phận', 'Trưởng phòng', 'Chuyên viên']),
          'cseg-2': L.pick(['Tiên phong chuyển đổi số', 'Sẵn sàng áp dụng', 'Thận trọng / Truyền thống']),
          'cseg-3': L.pick(['Dưới 35 tuổi (Nhanh gọn)', '35 - 45 tuổi (Thực tế ROI)', 'Trên 45 tuổi (Ưu tiên tin cậy)']),
        },
        interactionNotes: L.pick([
          'Thích trao đổi qua Zalo, trả lời nhanh buổi sáng.',
          'Hay hỏi sâu về bảo mật và nơi lưu dữ liệu.',
          'Quyết định theo số liệu ROI, cần bảng so sánh chi phí.',
          'Chỉ họp sau 16h, tránh thứ Hai đầu tuần.',
          'Cần gửi tài liệu trước ít nhất 2 ngày trước buổi họp.',
        ]),
        createdAt, updatedAt: L.NOW,
      });
    }

    accounts.push({
      _id,
      code: `KH-${L.pad(i + 1, 3)}`,
      companyName: company,
      contactName: primary.full,
      email: `contact@${slug}.vn`,
      phone: `02${L.ri(10000000, 89999999)}`,
      taxCode: `0${L.ri(100000000, 999999999)}`,
      address: L.diaChi(),
      website: `https://${slug}.vn`,
      industry: L.pick(L.NGANH),
      region: L.pick(L.TINH),
      companySize: L.pick(SIZES),
      annualRevenue: L.pick(REVENUES),
      icpId: L.pick(ICPS),
      customerType: L.pick(TYPES),
      customerTier: tier,
      assignedTo: owner._id,
      status: L.rnd() < 0.68 ? 'ACTIVE' : (L.rnd() < 0.6 ? 'PROSPECT' : 'INACTIVE'),
      healthScore: L.ri(35, 98),
      segments: {
        'aseg-1': L.pick(REVENUES),
        'aseg-2': L.pick(SIZES),
        'aseg-3': L.pick(['Công nghệ & Phần mềm', 'Tài chính - Ngân hàng', 'Sản xuất & Logistics', 'Bất động sản', 'Y tế & Giáo dục']),
      },
      contacts: embedded,
      createdAt,
      updatedAt: L.dAgo(L.ri(0, 20)),
    });
  }
  await L.bulkInsert(C('crmCustomers'), accounts, 'crmCustomers');
  await L.bulkInsert(C('crmContacts'), contacts, 'crmContacts');

  // -------------------------------------------------------------------------
  // 2.3 Khách hàng tiềm năng.
  //     Phần lớn lead NEW/CONTACTED để assignedTo = null — đây chính là đầu vào
  //     của POST /api/crm/lead-rules/run-assign khi kiểm thử phân bổ công việc.
  // -------------------------------------------------------------------------
  const leads = [];
  const nLead = L.n(320);
  for (let i = 0; i < nLead; i++) {
    const nm = L.fullName(L.chance(0.6) ? 'MALE' : 'FEMALE');
    const base = L.pick(L.CTY_TEN);
    const slug = L.KHONG_DAU(base);
    const channel = L.pick(CHANNELS);
    const r = L.rnd();
    const status = r < 0.34 ? 'NEW' : r < 0.55 ? 'CONTACTED' : r < 0.7 ? 'QUALIFIED'
      : r < 0.8 ? 'CONVERTED' : r < 0.9 ? 'DISQUALIFIED' : 'LOST';
    const unassigned = ['NEW', 'CONTACTED'].includes(status) ? L.chance(0.78) : L.chance(0.1);
    const createdAt = L.dAgo(L.ri(0, 180));

    leads.push({
      _id: new ObjectId(),
      code: `LD-${L.NOW.getFullYear()}-${L.pad(i + 1, 3)}`,
      fullName: nm.full,
      company: `${L.pick(L.CTY_LOAI)} ${base}`,
      email: `${L.KHONG_DAU(nm.ten)}.${L.KHONG_DAU(nm.ho)}${i}@${slug}.vn`,
      phone: `0${L.pick(['9', '8', '7', '3'])}${L.ri(10000000, 99999999)}`,
      jobTitle: L.pick(TITLES),
      source: SRC_OF_CHANNEL[channel] || 'OTHER',
      sourceChannel: channel,
      demand: L.pick(DEMANDS),
      companySize: L.pick(['0 - 50', '51 - 200', '201 - 500', 'Trên 500']),
      region: L.pick(L.TINH),
      estimatedBudget: L.ri(2, 90) * 10000000,
      status,
      disqualifiedReason: status === 'DISQUALIFIED'
        ? L.pick(['Không đúng chân dung khách hàng mục tiêu', 'Ngân sách quá thấp so với gói nhỏ nhất', 'Chỉ tham khảo, chưa có nhu cầu thật'])
        : null,
      assignedTo: unassigned ? null : L.pick(salesPool)._id,
      isConverted: status === 'CONVERTED',
      convertedAt: status === 'CONVERTED' ? new Date(createdAt.getTime() + L.ri(3, 40) * L.DAY) : null,
      convertedCustomerId: status === 'CONVERTED' ? L.pick(accounts)._id : null,
      note: L.pick([
        'Khách để lại số qua form website, cần gọi lại trong 24h.',
        'Đã tải tài liệu giới thiệu 2 lần.',
        'Hẹn gọi lại sau khi họp nội bộ.',
        'Yêu cầu báo giá sơ bộ qua email.',
        '',
      ]),
      deletedAt: null,
      createdBy: admin ? admin._id : null,
      createdAt,
      updatedAt: L.dAgo(L.ri(0, 30)),
    });
  }
  await L.bulkInsert(C('crmLeads'), leads, 'crmLeads');
  const unassignedCount = leads.filter((l) => !l.assignedTo && ['NEW', 'CONTACTED'].includes(l.status)).length;
  L.log(`    lead chưa phân bổ (NEW/CONTACTED): ${unassignedCount}`);

  // -------------------------------------------------------------------------
  // 2.4 Quy tắc phân bổ — allocationUnit lệch nhau để đo xem work balancing
  //     có tôn trọng trọng số năng lực hay không.
  // -------------------------------------------------------------------------
  const ruleStaff = salesPool.slice(0, Math.min(6, salesPool.length));
  const alloc = (pairs) => pairs
    .filter(([i]) => ruleStaff[i])
    .map(([i, unit]) => ({
      userId: String(ruleStaff[i]._id),
      userName: ruleStaff[i].fullName,
      allocationUnit: unit,
      level: ((ruleStaff[i].employee || {}).position || {}).title || 'Chuyên Viên Kinh Doanh',
    }));

  const rules = [
    { name: 'Miền Nam — TP.HCM & vùng lân cận', criteriaType: 'REGION', criteriaValue: 'Hồ Chí Minh', targetLevel: 'Senior Sales', memberAllocations: alloc([[0, 3], [1, 2], [2, 1]]), priority: 1 },
    { name: 'Miền Bắc — Hà Nội', criteriaType: 'REGION', criteriaValue: 'Hà Nội', targetLevel: 'Senior Sales', memberAllocations: alloc([[2, 2], [3, 2]]), priority: 2 },
    { name: 'Miền Trung — Đà Nẵng', criteriaType: 'REGION', criteriaValue: 'Đà Nẵng', targetLevel: 'Sales', memberAllocations: alloc([[4, 1], [5, 1]]), priority: 3 },
    { name: 'Doanh nghiệp lớn trên 500 nhân sự', criteriaType: 'COMPANY_SIZE', criteriaValue: 'Trên 500', targetLevel: 'Key Account', memberAllocations: alloc([[0, 1], [3, 1]]), priority: 4 },
    { name: 'Tiếp cận cấp Giám đốc', criteriaType: 'CONTACT_ROLE', criteriaValue: 'Giám đốc', targetLevel: 'Key Account', memberAllocations: alloc([[1, 2], [0, 1]]), priority: 5 },
    { name: '[Tạm dừng] Kênh hội thảo Cần Thơ', criteriaType: 'REGION', criteriaValue: 'Cần Thơ', targetLevel: 'Sales', memberAllocations: alloc([[4, 1]]), priority: 6, isActive: false },
  ].map((r) => ({
    _id: new ObjectId(),
    ...r,
    isActive: r.isActive !== false,
    lastIndex: 0,
    assignedCount: 0,
    createdAt: L.dAgo(L.ri(30, 200)),
    updatedAt: L.NOW,
  }));
  await L.bulkInsert(C('crmLeadRules'), rules, 'crmLeadRules');

  // -------------------------------------------------------------------------
  // 2.5 Thương vụ
  // -------------------------------------------------------------------------
  const stageBag = [];
  for (const [code, w] of STAGE_WEIGHTS) for (let k = 0; k < w; k++) stageBag.push(code);

  const deals = [];
  const nDeal = L.n(210);
  for (let i = 0; i < nDeal; i++) {
    const acc = L.pick(accounts);
    // 60% ở quy trình mặc định để bảng phễu mặc định có đủ dữ liệu
    const pipe = L.rnd() < 0.6 ? pipes[0] : L.pick(pipes);
    const stageCode = L.pick(stageBag);
    const st = STAGES.find((s) => s.code === stageCode);
    const owner = L.pick(salesPool);
    const isLost = stageCode !== 'THANH_TOAN' && L.chance(0.12);
    const status = stageCode === 'THANH_TOAN' ? 'WON' : isLost ? 'LOST' : 'OPEN';
    const createdAt = L.dAgo(L.ri(5, 300));
    const primaryContact = (acc.contacts || [])[0] || {};
    const value = L.ri(3, 150) * 10000000;
    const stageEnteredAt = L.dAgo(L.ri(0, 60));

    const collaborators = [];
    if (L.chance(0.45) && solutionStaff.length) {
      const s = L.pick(solutionStaff);
      collaborators.push({
        userId: String(s._id), userName: s.fullName, avatar: s.avatar || '',
        collaborationRole: 'Giải pháp', visibilityScope: L.chance(0.7) ? 'FULL' : 'PARTIAL',
        invitedBy: String(owner._id), invitedAt: new Date(createdAt.getTime() + 2 * L.DAY),
      });
    }
    if (L.chance(0.3) && accStaff.length) {
      const a = L.pick(accStaff);
      collaborators.push({
        userId: String(a._id), userName: a.fullName, avatar: a.avatar || '',
        collaborationRole: 'Hợp đồng & Công nợ', visibilityScope: 'PARTIAL',
        invitedBy: String(owner._id), invitedAt: new Date(createdAt.getTime() + 5 * L.DAY),
      });
    }

    const prods = L.pickN(PRODUCTS, L.ri(1, 3)).map(([code, name, , price]) => ({
      productId: null, code, name, quantity: L.ri(1, 40), unitPrice: price,
    }));

    deals.push({
      _id: new ObjectId(),
      code: `TV-${L.NOW.getFullYear()}-${L.pad(i + 1, 3)}`,
      title: `${L.pick(['Triển khai', 'Nâng cấp', 'Gia hạn', 'Mở rộng', 'Tư vấn'])} ${prods[0].name} — ${acc.companyName}`,

      // --- Trường theo ERD CRM mới (routes/crm.js đọc/ghi) ---
      accountId: acc._id,
      accountName: acc.companyName,
      primaryContactName: primaryContact.fullName || acc.contactName,
      primaryContactEmail: primaryContact.email || acc.email,
      primaryContactPhone: primaryContact.phone || acc.phone,
      pipelineId: pipe._id,
      pipelineName: pipe.name,
      stageCode,
      status,
      ownerId: owner._id,
      expectedValue: value,
      probability: isLost ? 0 : st.probability,
      industry: acc.industry,
      industryGroup: L.pick(['Doanh nghiệp B2B', 'Khối Tài chính', 'Khối Sản xuất', 'Khối Công nghệ', 'Khối Y tế - Giáo dục']),
      region: acc.region,
      demand: L.pick(DEMANDS),
      competitorIds: L.pickN(['comp-1', 'comp-2', 'comp-3', 'comp-4'], L.ri(0, 2)),
      painPointIds: L.pickN(['pp-1', 'pp-2', 'pp-3', 'br-1', 'br-2', 'br-3'], L.ri(1, 3)),
      valuePropositionIds: L.pickN(['vp-1', 'vp-2', 'vp-3', 'vp-4'], L.ri(1, 3)),
      icpId: acc.icpId,
      collaborators,
      products: prods,
      lostReason: status === 'LOST' ? L.pick(LOST_REASONS) : null,
      stageEnteredAt,
      rottingDays: status === 'OPEN' ? Math.max(0, Math.floor((L.NOW - stageEnteredAt) / L.DAY)) : 0,
      expectedCloseDate: L.dAhead(L.ri(-40, 90)),
      actualCloseDate: status === 'WON' ? L.dAgo(L.ri(1, 60)) : null,

      // --- Trường theo validator db/schema.js: giữ cho dữ liệu hợp lệ cả hai chiều,
      //     kể cả khi ai đó bật lại validator trên crmDeals ---
      customerId: acc._id,
      dealName: `${acc.companyName} — ${st.name}`,
      pipelineStage: stageCode === 'THANH_TOAN' ? 'WON' : isLost ? 'LOST'
        : ['CO_NHU_CAU', 'TIEP_CAN'].includes(stageCode) ? 'DISCOVERY'
          : ['DEMO', 'BAO_GIA'].includes(stageCode) ? 'PROPOSAL' : 'NEGOTIATION',
      assignedTo: owner._id,
      dealValue: L.money(value),
      currency: 'VND',

      note: L.pick([
        'Khách yêu cầu demo trước khi chốt.',
        'Đang chờ phê duyệt ngân sách.',
        'Có đối thủ cùng tham gia chào giá.',
        '',
      ]),
      deletedAt: null,
      createdBy: owner._id,
      createdAt,
      updatedAt: L.dAgo(L.ri(0, 25)),
    });
  }
  await L.bulkInsert(C('crmDeals'), deals, 'crmDeals');

  // -------------------------------------------------------------------------
  // 2.6 Điểm chạm trên thương vụ (+ Base Signal) & trao đổi nội bộ
  // -------------------------------------------------------------------------
  const ACT_TYPES = ['CALL', 'MEETING', 'EMAIL', 'NOTE', 'ATTACHMENT'];
  const ACT_TITLE = {
    CALL: 'Cuộc gọi trao đổi nhu cầu',
    MEETING: 'Buổi họp khảo sát tại văn phòng khách',
    EMAIL: 'Gửi Email báo giá & tài liệu',
    NOTE: 'Ghi chú trao đổi nội bộ',
    ATTACHMENT: 'Đính kèm tài liệu báo giá',
  };
  const acts = [];
  const comments = [];
  const userById = Object.fromEntries(hrUsers.map((u) => [String(u._id), u]));

  for (const d of deals) {
    const owner = userById[String(d.ownerId)] || admin;
    acts.push({
      _id: new ObjectId(), dealId: d._id, accountId: d.accountId,
      userId: d.ownerId, userName: owner ? owner.fullName : 'Hệ thống',
      activityType: 'AUDIT', title: 'Tạo thương vụ mới',
      summary: `Khởi tạo "${d.title}" — giá trị dự kiến ${L.vnd(d.expectedValue)}.`,
      meta: {}, signals: [], occurredAt: d.createdAt, createdAt: d.createdAt,
    });

    const k = L.ri(2, 9);
    for (let j = 0; j < k; j++) {
      const type = L.pick(ACT_TYPES);
      const when = new Date(d.createdAt.getTime() + L.ri(1, 120) * L.DAY * 0.5);
      const occurredAt = when > L.NOW ? L.dAgo(L.ri(0, 10)) : when;
      const signals = [];
      if (type === 'EMAIL' && L.chance(0.45)) {
        for (let s = 0; s < L.ri(1, 3); s++) {
          signals.push({
            id: `sig-${d.code}-${j}-${s}`,
            signalType: L.pick(['OPENED', 'CLICKED_LINK', 'CLICKED_LINK']),
            targetUrl: L.pick(['Link Báo giá & Hồ sơ năng lực', 'Tài liệu giải pháp CRM', 'Bảng so sánh gói dịch vụ']),
            triggeredAt: new Date(occurredAt.getTime() + L.ri(1, 72) * 3600000),
          });
        }
      }
      const actor = L.chance(0.8) ? owner : L.pick(salesPool);
      acts.push({
        _id: new ObjectId(), dealId: d._id, accountId: d.accountId,
        userId: actor._id, userName: actor.fullName,
        activityType: type,
        title: ACT_TITLE[type],
        summary: L.pick([
          `Khách quan tâm nhất tới ${L.pick(['khả năng phân quyền', 'tốc độ triển khai', 'chi phí năm hai', 'tích hợp với hệ thống cũ'])}.`,
          `Chốt lịch bước tiếp theo vào ngày ${L.ri(1, 28)}/${L.ri(1, 12)}, cần chuẩn bị bản demo theo đúng quy trình của khách.`,
          `Đã gửi bảng so sánh với ${L.pick(['Base.vn CRM', 'MISA AMIS', 'HubSpot'])}; khách hỏi thêm về cam kết SLA.`,
          'Phòng mua hàng yêu cầu bổ sung hồ sơ pháp lý và báo giá có hiệu lực 30 ngày.',
          'Khách phản hồi ngân sách quý này đã dùng gần hết, đề nghị tách giai đoạn triển khai.',
        ]),
        meta: type === 'MEETING'
          ? {
            location: L.chance(0.5) ? 'Văn phòng khách hàng' : 'Trực tuyến Google Meet',
            attendees: L.ri(2, 6),
            postMeetingNotes: L.chance(0.5) ? 'Đã gửi biên bản họp cho hai bên, chốt hạng mục bàn giao.' : '',
          }
          : type === 'EMAIL' ? { opened: signals.length > 0, subject: `[Báo giá] ${d.title}` } : {},
        attachmentUrl: type === 'ATTACHMENT' ? `/uploads/bao-gia-${d.code.toLowerCase()}.pdf` : null,
        attachmentName: type === 'ATTACHMENT' ? `Bao-gia-${d.code}.pdf` : null,
        signals,
        occurredAt,
        createdAt: occurredAt,
      });
    }

    for (let j = 0; j < L.ri(0, 4); j++) {
      const who = L.chance(0.6) ? owner : L.pick([...managers, ...solutionStaff, ...salesPool]);
      if (!who) continue;
      // Tên trường phải khớp POST /api/crm/deals/:id/comments (routes/crm.js
      // dòng 1108): route ghi authorName / authorAvatar / body. Nếu seed dùng
      // tên khác thì giao diện đọc ra rỗng dù dữ liệu vẫn nằm trong database.
      comments.push({
        _id: new ObjectId(), dealId: d._id,
        userId: who._id, authorName: who.fullName, authorAvatar: who.avatar || '',
        body: L.pick([
          'Deal này cần Giải pháp vào hỗ trợ phần kiến trúc triển khai nội bộ.',
          'Đề nghị giữ giá, đừng giảm quá 8% vì biên lợi nhuận đã mỏng.',
          'Khách là khách cũ, nên cộng thêm 1 năm bảo trì thay vì giảm giá.',
          'Đã kiểm tra công nợ: khách thanh toán đúng hạn ở hợp đồng trước.',
          'Cần xác nhận lại số lượng license trước khi gửi báo giá chính thức.',
          'Lưu ý: đối thủ đang chào gói rẻ hơn nhưng không có hỗ trợ onsite.',
        ]),
        createdAt: new Date(d.createdAt.getTime() + L.ri(2, 60) * L.DAY * 0.6),
      });
    }
  }
  await L.bulkInsert(C('crmDealActivities'), acts, 'crmDealActivities');
  await L.bulkInsert(C('crmDealComments'), comments, 'crmDealComments');

  // -------------------------------------------------------------------------
  // 2.7 crmActivities — timeline theo validator db/schema.js
  // -------------------------------------------------------------------------
  const legacyActs = [];
  const LA_TITLE = {
    CALL: 'Gọi xác nhận tiến độ', MEETING: 'Họp rà soát phạm vi',
    EMAIL: 'Gửi tài liệu bổ sung', NOTE: 'Ghi chú theo dõi', TASK: 'Chuẩn bị hồ sơ thầu',
  };
  for (let i = 0; i < L.n(300); i++) {
    const d = L.pick(deals);
    const who = L.pick(salesPool);
    const type = L.pick(['CALL', 'MEETING', 'EMAIL', 'NOTE', 'TASK']);
    const r = L.rnd();
    const status = r < 0.5 ? 'COMPLETED' : r < 0.72 ? 'PENDING' : r < 0.84 ? 'IN_PROGRESS' : r < 0.94 ? 'TODO' : 'CANCELLED';
    const sched = L.dAhead(L.ri(-90, 30));
    legacyActs.push({
      customerId: d.accountId,
      dealId: d._id,
      leadId: null,
      activityType: type,
      title: `${LA_TITLE[type]} — ${d.accountName}`,
      description: L.pick(DEMANDS),
      scheduledAt: sched,
      dueDate: new Date(sched.getTime() + L.ri(1, 7) * L.DAY),
      completedAt: status === 'COMPLETED' ? sched : null,
      performedBy: who._id,
      status,
      outcome: status === 'COMPLETED'
        ? L.pick(['Khách đồng ý chuyển bước tiếp theo', 'Cần gửi thêm hồ sơ pháp lý', 'Đã chốt lịch demo', 'Khách xin thêm thời gian cân nhắc'])
        : null,
      deletedAt: null,
      createdAt: new Date(sched.getTime() - L.ri(1, 10) * L.DAY),
      updatedAt: L.NOW,
    });
  }
  await L.bulkInsert(C('crmActivities'), legacyActs, 'crmActivities');

  // -------------------------------------------------------------------------
  // 2.8 Sản phẩm + đào tạo + phản hồi sức khoẻ sản phẩm
  // -------------------------------------------------------------------------
  const products = PRODUCTS.map(([code, name, category, price, desc], i) => ({
    _id: new ObjectId(),
    code, name, category,
    basePrice: price, unitPrice: price,
    description: desc,
    story: `${name} được Đất Việt Số xây dựng từ bài toán thật của khách hàng ${L.pick(L.NGANH).toLowerCase()}: ${L.pick(DEMANDS).toLowerCase()}.`,
    docsAndUpdates: [
      { id: `doc-${i}-1`, title: 'Hồ sơ giới thiệu & bảng tính năng', type: 'PDF', url: `/uploads/${code.toLowerCase()}-gioi-thieu.pdf`, updatedAt: L.dAgo(L.ri(5, 60)) },
      { id: `doc-${i}-2`, title: 'Bảng giá niêm yết theo quy mô', type: 'XLSX', url: `/uploads/${code.toLowerCase()}-bang-gia.xlsx`, updatedAt: L.dAgo(L.ri(1, 30)) },
      { id: `doc-${i}-3`, title: `Ghi chú phát hành v${L.ri(1, 4)}.${L.ri(0, 9)}`, type: 'NOTE', url: '', updatedAt: L.dAgo(L.ri(0, 15)) },
    ],
    baselineRevenue: price * L.ri(2, 20),
    isActive: L.chance(0.92),
    viewsCount: L.ri(60, 1800),
    createdAt: L.dAgo(L.ri(60, 500)),
    updatedAt: L.NOW,
  }));
  await L.bulkInsert(C('crmProducts'), products, 'crmProducts');

  // Gắn productId thật vào deal.products[] để GET /products tính được doanh thu
  const codeToProd = Object.fromEntries(products.map((p) => [p.code, p]));
  const dealOps = deals.map((d) => ({
    updateOne: {
      filter: { _id: d._id },
      update: {
        $set: {
          products: (d.products || []).map((p) => ({
            ...p, productId: codeToProd[p.code] ? codeToProd[p.code]._id : null,
          })),
        },
      },
    },
  }));
  for (let i = 0; i < dealOps.length; i += 500) {
    await C('crmDeals').bulkWrite(dealOps.slice(i, i + 500), { ordered: false });
  }

  const trainingPool = salesPool.concat(internal.slice(0, 12));
  const trainings = [];
  const feedbacks = [];
  for (const p of products) {
    for (const u of L.pickN(trainingPool, L.ri(3, 9))) {
      const done = L.chance(0.62);
      const enrolledAt = L.dAgo(L.ri(10, 180));
      trainings.push({
        _id: new ObjectId(),
        productId: p._id, productCode: p.code,
        userId: u._id, userName: u.fullName,
        courseName: `Khoá nắm vững ${p.name}`,
        completed: done,
        score: done ? L.ri(60, 100) : null,
        enrolledAt,
        completedAt: done ? L.dAgo(L.ri(0, 9)) : null,
        createdAt: enrolledAt,
        updatedAt: L.NOW,
      });
    }
    for (let i = 0; i < L.ri(2, 7); i++) {
      const acc = L.pick(accounts);
      feedbacks.push({
        _id: new ObjectId(),
        productId: p._id, productCode: p.code,
        accountId: acc._id, accountName: acc.companyName,
        channelOrType: L.pick(['SUPPORT', 'SUPPORT', 'FEEDBACK', 'BUG', 'FEATURE_REQUEST']),
        sentiment: L.pick(['POSITIVE', 'POSITIVE', 'NEUTRAL', 'NEGATIVE']),
        rating: L.ri(2, 5),
        content: L.pick([
          'Giao diện dễ dùng, nhân viên học nhanh trong một buổi.',
          'Mong có thêm xuất báo cáo ra Excel theo mẫu của công ty.',
          'Khi dữ liệu nhiều thì danh sách tải hơi chậm, cần tối ưu.',
          'Đề nghị thêm thông báo qua Zalo thay vì chỉ trong ứng dụng.',
          'Phân quyền chi tiết đúng nhu cầu, đỡ lo lộ dữ liệu khách.',
          'Cần cho phép sửa lại phiếu trong vòng 7 ngày thay vì 3 ngày.',
        ]),
        createdBy: L.pick(internal)._id,
        createdAt: L.dAgo(L.ri(0, 150)),
        updatedAt: L.NOW,
      });
    }
  }
  await L.bulkInsert(C('crmProductTrainings'), trainings, 'crmProductTrainings');
  await L.bulkInsert(C('crmProductFeedbacks'), feedbacks, 'crmProductFeedbacks');

  // -------------------------------------------------------------------------
  // 2.9 Lát cắt báo cáo đã lưu
  // -------------------------------------------------------------------------
  const savedReports = [
    ['Doanh thu thắng theo tháng — toàn công ty', 'REVENUE', { groupBy: 'MONTH', metric: 'WON_REVENUE' }],
    ['Phễu 7 giai đoạn theo quy trình Phần mềm', 'FUNNEL', { pipelineCode: 'PIPE-SOFTWARE' }],
    ['Hiệu suất từng nhân sự kinh doanh', 'STAFF', { metric: 'WIN_RATE', top: 10 }],
    ['Dự báo doanh thu 90 ngày tới', 'FORECAST', { horizonDays: 90 }],
    ['Nguồn lead hiệu quả nhất', 'LEAD_SOURCE', { groupBy: 'SOURCE_CHANNEL' }],
    ['Deal có nguy cơ mục (rotting trên 21 ngày)', 'ROTTING', { thresholdDays: 21 }],
    ['Top khách hàng theo giá trị tích luỹ', 'ACCOUNT', { top: 20 }],
    ['Tỷ lệ hoàn thành đào tạo sản phẩm', 'TRAINING', { groupBy: 'PRODUCT' }],
  ].map(([name, kind, cfg]) => ({
    _id: new ObjectId(),
    name, kind, config: cfg,
    ownerId: (L.pick(managers) || admin)._id,
    isShared: L.chance(0.6),
    createdAt: L.dAgo(L.ri(5, 120)),
    updatedAt: L.NOW,
  }));
  await L.bulkInsert(C('crmSavedReports'), savedReports, 'crmSavedReports');

  return { accounts, contacts, leads, deals, products, pipes, rules, salesPool, STAGES };
};
