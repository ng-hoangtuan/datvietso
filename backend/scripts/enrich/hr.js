/**
 * Phân hệ NHÂN SỰ & PHÂN QUYỀN
 *   departments  cây 9 phòng ban (ancestors = materialized path)
 *   positions    16 chức danh gắn phòng ban
 *   users        4 tài khoản nền tảng giữ nguyên + nhân sự nội bộ + tài khoản khách
 *   attendances  chấm công 70 ngày gần nhất (đủ ON_TIME/LATE/ABSENT/WEEKEND...)
 *   leaveRequests đơn phép đủ 4 trạng thái
 *   userPermissions quyền riêng + lịch sử cấp quyền
 */
const { ObjectId } = require('mongodb');
const L = require('./lib');

const DEPTS = [
  { code: 'BGD', name: 'Ban Giám Đốc', parent: null, desc: 'Điều hành chiến lược toàn công ty' },
  { code: 'TECH', name: 'Khối Kỹ Thuật & Công Nghệ', parent: 'BGD', desc: 'Phát triển sản phẩm, hạ tầng và bản quyền' },
  { code: 'SALES', name: 'Khối Kinh Doanh & CRM', parent: 'BGD', desc: 'Kinh doanh B2B, chăm sóc khách hàng doanh nghiệp' },
  { code: 'HR', name: 'Phòng Hành Chính & Nhân Sự', parent: 'BGD', desc: 'Tuyển dụng, chế độ, hành chính' },
  { code: 'ACC', name: 'Phòng Tài Chính & Kế Toán', parent: 'BGD', desc: 'Công nợ, hoá đơn, hợp đồng' },
  { code: 'MKT', name: 'Phòng Marketing & Truyền Thông', parent: 'SALES', desc: 'Thương hiệu, nội dung, quảng cáo số' },
  { code: 'CS', name: 'Phòng Dịch Vụ Khách Hàng', parent: 'SALES', desc: 'Hỗ trợ sau bán, tiếp nhận ticket' },
  { code: 'QA', name: 'Phòng Kiểm Thử & Chất Lượng', parent: 'TECH', desc: 'Kiểm thử, kiểm soát chất lượng phát hành' },
  { code: 'IT', name: 'Phòng Hạ Tầng & Vận Hành IT', parent: 'TECH', desc: 'Thiết bị, bản quyền, hệ thống nội bộ' },
];

const POSITIONS = [
  { code: 'CEO', title: 'Tổng Giám Đốc', dept: 'BGD', level: 'C-Level' },
  { code: 'CTO', title: 'Giám Đốc Công Nghệ', dept: 'TECH', level: 'C-Level' },
  { code: 'CFO', title: 'Giám Đốc Tài Chính', dept: 'ACC', level: 'C-Level' },
  { code: 'TECH_LEAD', title: 'Trưởng Phòng Kỹ Thuật', dept: 'TECH', level: 'Lead' },
  { code: 'SENIOR_DEV', title: 'Kỹ Sư Phần Mềm Cao Cấp', dept: 'TECH', level: 'Senior' },
  { code: 'DEV', title: 'Kỹ Sư Phần Mềm', dept: 'TECH', level: 'Middle' },
  { code: 'QA_LEAD', title: 'Trưởng Nhóm Kiểm Thử', dept: 'QA', level: 'Lead' },
  { code: 'QA_ENG', title: 'Chuyên Viên Kiểm Thử', dept: 'QA', level: 'Middle' },
  { code: 'IT_LEAD_POS', title: 'Trưởng Nhóm Hạ Tầng IT', dept: 'IT', level: 'Lead' },
  { code: 'IT_SUPPORT', title: 'Chuyên Viên Kỹ Thuật IT', dept: 'IT', level: 'Middle' },
  { code: 'SALES_LEAD', title: 'Trưởng Phòng Kinh Doanh', dept: 'SALES', level: 'Lead' },
  { code: 'SALES_EXEC', title: 'Chuyên Viên Kinh Doanh', dept: 'SALES', level: 'Middle' },
  { code: 'SALES_JUNIOR', title: 'Nhân Viên Kinh Doanh', dept: 'SALES', level: 'Junior' },
  { code: 'MKT_LEAD', title: 'Trưởng Phòng Marketing', dept: 'MKT', level: 'Lead' },
  { code: 'MKT_SPEC', title: 'Chuyên Viên Marketing', dept: 'MKT', level: 'Middle' },
  { code: 'CS_AGENT', title: 'Chuyên Viên Hỗ Trợ Khách Hàng', dept: 'CS', level: 'Middle' },
  { code: 'HR_LEAD', title: 'Trưởng Phòng Nhân Sự', dept: 'HR', level: 'Lead' },
  { code: 'HR_SPEC', title: 'Chuyên Viên Nhân Sự', dept: 'HR', level: 'Junior' },
  { code: 'ACCOUNTANT', title: 'Kế Toán Tổng Hợp', dept: 'ACC', level: 'Senior' },
];

/** Khuôn nhân sự theo phòng: [chức danh, vai trò hệ thống, số lượng cơ sở] */
const HEADCOUNT = [
  ['TECH', 'CTO', 'ADMIN', 1], ['TECH', 'TECH_LEAD', 'DEPT_MANAGER', 1],
  ['TECH', 'SENIOR_DEV', 'EMPLOYEE', 4], ['TECH', 'DEV', 'EMPLOYEE', 6],
  ['IT', 'IT_LEAD_POS', 'IT_LEAD', 1], ['IT', 'IT_SUPPORT', 'IT_MEMBER', 5],
  ['QA', 'QA_LEAD', 'DEPT_MANAGER', 1], ['QA', 'QA_ENG', 'EMPLOYEE', 4],
  ['SALES', 'SALES_LEAD', 'DEPT_MANAGER', 1], ['SALES', 'SALES_EXEC', 'EMPLOYEE', 7],
  ['SALES', 'SALES_JUNIOR', 'EMPLOYEE', 5],
  ['MKT', 'MKT_LEAD', 'DEPT_MANAGER', 1], ['MKT', 'MKT_SPEC', 'EMPLOYEE', 3],
  ['CS', 'CS_AGENT', 'EMPLOYEE', 5],
  ['HR', 'HR_SPEC', 'EMPLOYEE', 2],
  ['ACC', 'CFO', 'DEPT_MANAGER', 1], ['ACC', 'ACCOUNTANT', 'EMPLOYEE', 3],
];

const CONTRACTS = ['PROBATION', 'OFFICIAL_1Y', 'OFFICIAL_3Y', 'INDEFINITE', 'INTERNSHIP'];
const BANKS = ['Vietcombank', 'Techcombank', 'VietinBank', 'BIDV', 'MB Bank', 'ACB', 'VPBank', 'TPBank'];

module.exports = async function enrichHR({ db, C }) {
  L.log('\n[1] NHÂN SỰ & PHÂN QUYỀN');

  const usersColl = C('users');
  const deptColl = C('departments');
  const posColl = C('positions');

  // -------------------------------------------------------------------------
  // 1.1 Phòng ban — upsert theo code, dựng ancestors sau khi có đủ _id
  // -------------------------------------------------------------------------
  for (const d of DEPTS) {
    await deptColl.updateOne(
      { code: d.code },
      {
        $set: { name: d.name, description: d.desc, status: 'ACTIVE', updatedAt: L.NOW },
        $setOnInsert: { code: d.code, parentId: null, ancestors: [], managerId: null, createdAt: L.NOW },
      },
      { upsert: true },
    );
  }
  const deptDocs = await deptColl.find({}).toArray();
  const deptBy = Object.fromEntries(deptDocs.map((d) => [d.code, d]));
  for (const d of DEPTS) {
    const self = deptBy[d.code];
    const parent = d.parent ? deptBy[d.parent] : null;
    const ancestors = parent ? [...(parent.ancestors || []), parent._id] : [];
    await deptColl.updateOne({ _id: self._id }, { $set: { parentId: parent ? parent._id : null, ancestors } });
    self.parentId = parent ? parent._id : null;
    self.ancestors = ancestors;
  }
  L.log(`  ✔ ${'departments'.padEnd(24)} ${String(deptDocs.length).padStart(6)} doc`);

  // -------------------------------------------------------------------------
  // 1.2 Chức danh
  // -------------------------------------------------------------------------
  for (const p of POSITIONS) {
    await posColl.updateOne(
      { code: p.code },
      {
        $set: {
          title: p.title, departmentId: deptBy[p.dept]._id, level: p.level,
          description: `${p.title} — ${deptBy[p.dept].name}`, updatedAt: L.NOW,
        },
        $setOnInsert: { code: p.code, createdAt: L.NOW },
      },
      { upsert: true },
    );
  }
  const posDocs = await posColl.find({}).toArray();
  const posBy = Object.fromEntries(posDocs.map((p) => [p.code, p]));
  L.log(`  ✔ ${'positions'.padEnd(24)} ${String(posDocs.length).padStart(6)} doc`);

  // -------------------------------------------------------------------------
  // 1.3 Nhãn phòng ban (dùng cho phân luồng kênh chat)
  // -------------------------------------------------------------------------
  const TAGS = [
    ['BGD', 'Ban Giám Đốc', '#7367F0'], ['TECH', 'Kỹ Thuật', '#28C76F'],
    ['SALES', 'Kinh Doanh', '#FF9F43'], ['HR', 'Nhân Sự', '#EA5455'],
    ['ACC', 'Tài Chính - Kế Toán', '#00BAD1'], ['MKT', 'Marketing', '#A8AAAE'],
    ['CS', 'Dịch Vụ Khách Hàng', '#16B1FF'], ['QA', 'Kiểm Thử', '#9C27B0'],
    ['IT', 'Hạ Tầng IT', '#FF4C51'], ['LEAD', 'Cấp Quản Lý', '#2E2C34'],
  ];
  for (const [code, name, color] of TAGS) {
    await C('departmentTags').updateOne(
      { code },
      { $set: { name, color, description: `Nhãn phân luồng ${name}`, updatedAt: L.NOW }, $setOnInsert: { code, createdAt: L.NOW } },
      { upsert: true },
    );
  }
  L.log(`  ✔ ${'departmentTags'.padEnd(24)} ${String(TAGS.length).padStart(6)} doc`);

  // -------------------------------------------------------------------------
  // 1.4 Nhân sự.
  //     Bốn tài khoản nền tảng DVS-001..004 được GIỮ NGUYÊN _id và chỉ bổ sung
  //     trường còn thiếu — đăng nhập cũ (DVS-001 / 123456) phải còn dùng được.
  // -------------------------------------------------------------------------
  const baseUsers = await usersColl.find({ 'employee.employeeCode': { $in: ['DVS-001', 'DVS-002', 'DVS-003', 'DVS-004'] } }).toArray();
  const baseCodes = new Set(baseUsers.map((u) => u.employee.employeeCode));

  // Xoá nhân sự sinh tự động của lần chạy trước (giữ 4 tài khoản nền tảng)
  if (!L.KEEP) {
    await usersColl.deleteMany({ seededBy: 'seed_enrich' });
  }

  // Chuẩn hoá lại 4 tài khoản nền tảng cho đủ trường
  const baseFix = {
    'DVS-001': { role: 'SUPER_ADMIN', dataScope: 'ALL', tags: ['BGD', 'LEAD'], dept: 'BGD', pos: 'CEO' },
    'DVS-002': { role: 'IT_LEAD', dataScope: 'DEPARTMENT', tags: ['IT', 'LEAD', 'TECH'], dept: 'IT', pos: 'IT_LEAD_POS' },
    'DVS-003': { role: 'DEPT_MANAGER', dataScope: 'DEPARTMENT', tags: ['SALES', 'LEAD'], dept: 'SALES', pos: 'SALES_LEAD' },
    'DVS-004': { role: 'HR_MANAGER', dataScope: 'ALL', tags: ['HR', 'LEAD'], dept: 'HR', pos: 'HR_LEAD' },
  };
  // Hash mẫu '$2a$10$abcdefghijklmnopqrstuv' bị routes/auth.js coi là KHỚP VỚI
  // MỌI mật khẩu, nên tài khoản nào còn giữ nó thì ai gõ gì cũng vào được. Đặt
  // lại thành đúng mật khẩu README công bố; mật khẩu đã đổi thật thì giữ nguyên.
  const PLACEHOLDER_HASH = '$2a$10$abcdefghijklmnopqrstuv';
  const fixedPw = await usersColl.updateMany(
    { passwordHash: PLACEHOLDER_HASH },
    { $set: { passwordHash: '123456', updatedAt: L.NOW } },
  );
  if (fixedPw.modifiedCount) L.log(`  đặt lại mật khẩu cho ${fixedPw.modifiedCount} tài khoản còn giữ hash mẫu (mở được bằng mọi mật khẩu)`);

  for (const u of baseUsers) {
    const f = baseFix[u.employee.employeeCode];
    if (!f) continue;
    await usersColl.updateOne({ _id: u._id }, {
      $set: {
        role: f.role, dataScope: f.dataScope, tags: f.tags, userType: 'INTERNAL',
        status: 'ACTIVE', mustChangePassword: false,
        'employee.departmentId': deptBy[f.dept]._id,
        'employee.department': { code: deptBy[f.dept].code, name: deptBy[f.dept].name },
        'employee.positionId': posBy[f.pos]._id,
        'employee.position': { code: posBy[f.pos].code, title: posBy[f.pos].title },
        'employee.status': 'WORKING',
        'employee.bankName': L.pick(BANKS),
        'employee.bankAccountNumber': `0${L.ri(10000000, 99999999)}${L.ri(100, 999)}`,
        'employee.address': L.diaChi(),
        'employee.emergencyContact': { name: L.fullName('FEMALE').full, relation: 'Vợ/Chồng', phone: `09${L.ri(10000000, 99999999)}` },
        updatedAt: L.NOW,
      },
    });
  }

  // Sinh nhân sự theo khuôn phòng ban
  const newUsers = [];
  const usedUsername = new Set((await usersColl.distinct('username')).filter(Boolean));
  const usedCode = new Set((await usersColl.distinct('employee.employeeCode')).filter(Boolean));
  let seq = 100;

  const mkEmployee = (deptCode, posCode, role) => {
    const gender = L.chance(0.52) ? 'MALE' : 'FEMALE';
    const nm = L.fullName(gender);
    let uname = `${L.KHONG_DAU(nm.ten)}.${L.KHONG_DAU(nm.ho)}`;
    while (usedUsername.has(uname)) uname = `${L.KHONG_DAU(nm.ten)}.${L.KHONG_DAU(nm.ho)}${L.ri(10, 99)}`;
    usedUsername.add(uname);

    seq += 1;
    let code = `DVS-${L.pad(seq, 3)}`;
    while (usedCode.has(code)) { seq += 1; code = `DVS-${L.pad(seq, 3)}`; }
    usedCode.add(code);

    const joinDaysAgo = L.ri(30, 1500);
    const dobYear = L.ri(1982, 2002);
    const dob = new Date(Date.UTC(dobYear, L.ri(0, 11), L.ri(1, 28)));
    // Trạng thái nhân sự: phần lớn đang làm, có người thử việc / nghỉ phép / đã nghỉ
    const r = L.rnd();
    const empStatus = r < 0.78 ? 'WORKING' : r < 0.87 ? 'PROBATION' : r < 0.94 ? 'ON_LEAVE' : 'RESIGNED';
    const acctStatus = empStatus === 'RESIGNED' ? 'INACTIVE' : (L.chance(0.04) ? 'SUSPENDED' : 'ACTIVE');
    const level = (POSITIONS.find((p) => p.code === posCode) || {}).level || 'Middle';
    const salaryBase = { 'C-Level': 45000000, Lead: 30000000, Senior: 24000000, Middle: 17000000, Junior: 12000000 }[level] || 15000000;

    return {
      _id: new ObjectId(),
      username: uname,
      email: `${uname}@datvietso.vn`,
      passwordHash: `${dob.getUTCFullYear()}${L.pad(dob.getUTCMonth() + 1, 2)}${L.pad(dob.getUTCDate(), 2)}`,
      fullName: nm.full,
      phone: `0${L.pick(['9', '8', '7', '3', '5'])}${L.ri(10000000, 99999999)}`,
      avatar: L.avatar(nm.full + code),
      role,
      userType: 'INTERNAL',
      tags: [deptCode, ...(['DEPT_MANAGER', 'ADMIN', 'IT_LEAD'].includes(role) ? ['LEAD'] : [])],
      dataScope: ['ADMIN'].includes(role) ? 'ALL' : ['DEPT_MANAGER', 'IT_LEAD'].includes(role) ? 'DEPARTMENT' : 'ASSIGNED',
      permissions: [],
      roleTemplate: role === 'IT_LEAD' ? 'IT_LEAD' : role === 'IT_MEMBER' ? 'IT_MEMBER' : null,
      status: acctStatus,
      mustChangePassword: L.chance(0.25),
      lastLoginAt: L.chance(0.8) ? L.dAgo(L.ri(0, 20)) : null,
      seededBy: 'seed_enrich',
      employee: {
        employeeCode: code,
        departmentId: deptBy[deptCode]._id,
        department: { code: deptBy[deptCode].code, name: deptBy[deptCode].name },
        positionId: posBy[posCode]._id,
        position: { code: posBy[posCode].code, title: posBy[posCode].title },
        directManagerId: null, // gán sau khi biết trưởng phòng
        gender,
        dateOfBirth: dob,
        idCardNumber: `0${L.ri(10, 99)}${dobYear % 100}${L.ri(100000, 999999)}`,
        joinDate: L.dAgo(joinDaysAgo),
        contractType: empStatus === 'PROBATION' ? 'PROBATION' : L.pick(CONTRACTS.slice(1)),
        baseSalary: L.money(salaryBase + L.ri(-3, 8) * 500000),
        bankAccountNumber: `0${L.ri(10000000, 99999999)}${L.ri(100, 999)}`,
        bankName: L.pick(BANKS),
        address: L.diaChi(),
        emergencyContact: { name: L.fullName(L.chance(0.5) ? 'MALE' : 'FEMALE').full, relation: L.pick(['Vợ/Chồng', 'Bố', 'Mẹ', 'Anh/Chị']), phone: `09${L.ri(10000000, 99999999)}` },
        status: empStatus,
        resignedDate: empStatus === 'RESIGNED' ? L.dAgo(L.ri(1, 120)) : null,
      },
      createdAt: L.dAgo(joinDaysAgo),
      updatedAt: L.NOW,
    };
  };

  for (const [deptCode, posCode, role, count] of HEADCOUNT) {
    for (let i = 0; i < L.n(count); i++) newUsers.push(mkEmployee(deptCode, posCode, role));
  }

  // Tài khoản khách hàng (role CUSTOMER, không có employee)
  const customerAccounts = [];
  for (let i = 0; i < L.n(10); i++) {
    const nm = L.fullName(L.chance(0.6) ? 'MALE' : 'FEMALE');
    const cty = `${L.pick(L.CTY_TEN)}`;
    let uname = `kh.${L.KHONG_DAU(cty)}`;
    while (usedUsername.has(uname)) uname = `kh.${L.KHONG_DAU(cty)}${L.ri(10, 99)}`;
    usedUsername.add(uname);
    customerAccounts.push({
      _id: new ObjectId(),
      username: uname,
      email: `${uname}@${L.KHONG_DAU(cty)}.vn`,
      passwordHash: '123456',
      fullName: `${nm.full} (${cty})`,
      phone: `09${L.ri(10000000, 99999999)}`,
      avatar: L.avatar(uname),
      role: 'CUSTOMER',
      userType: 'CUSTOMER',
      tags: [],
      dataScope: 'ASSIGNED',
      status: 'ACTIVE',
      mustChangePassword: false,
      lastLoginAt: L.chance(0.5) ? L.dAgo(L.ri(0, 40)) : null,
      seededBy: 'seed_enrich',
      employee: null,
      createdAt: L.dAgo(L.ri(10, 300)),
      updatedAt: L.NOW,
    });
  }

  await L.bulkInsert(usersColl, [...newUsers, ...customerAccounts], 'users (mới)');

  // Gán người quản lý trực tiếp: trưởng phòng của chính phòng ban đó, nếu
  // không có thì Tổng Giám Đốc.
  const allUsers = await usersColl.find({ userType: { $ne: 'CUSTOMER' } }).toArray();
  const ceo = allUsers.find((u) => u.employee && u.employee.position && u.employee.position.code === 'CEO');
  const leadByDept = {};
  for (const u of allUsers) {
    if (!u.employee) continue;
    if (['DEPT_MANAGER', 'IT_LEAD', 'ADMIN'].includes(u.role)) {
      const dc = u.employee.department && u.employee.department.code;
      if (dc && !leadByDept[dc]) leadByDept[dc] = u;
    }
  }
  const mgrOps = [];
  for (const u of allUsers) {
    if (!u.employee) continue;
    const dc = u.employee.department && u.employee.department.code;
    const lead = leadByDept[dc];
    const mgr = lead && String(lead._id) !== String(u._id) ? lead : ceo;
    if (mgr && String(mgr._id) !== String(u._id)) {
      mgrOps.push({ updateOne: { filter: { _id: u._id }, update: { $set: { 'employee.directManagerId': mgr._id } } } });
    }
  }
  if (mgrOps.length) await usersColl.bulkWrite(mgrOps, { ordered: false });

  // managerId cho phòng ban
  for (const [code, lead] of Object.entries(leadByDept)) {
    await deptColl.updateOne({ code }, { $set: { managerId: lead._id } });
  }
  if (ceo) await deptColl.updateOne({ code: 'BGD' }, { $set: { managerId: ceo._id } });

  const internal = allUsers.filter((u) => u.employee && u.status === 'ACTIVE' && u.employee.status !== 'RESIGNED');
  L.log(`    tổng nhân sự nội bộ đang hoạt động: ${internal.length}`);

  // -------------------------------------------------------------------------
  // 1.5 Chấm công — 70 ngày gần nhất.
  //     Cố ý phủ đủ 6 trạng thái để báo cáo nhân sự có số thật mà tính.
  // -------------------------------------------------------------------------
  await L.wipe(db, ['attendances']);
  const attDocs = [];
  const DAYS = L.n(70);
  for (const u of internal) {
    for (let k = 0; k < DAYS; k++) {
      const d = L.ymd(L.dAgo(k));
      const dow = d.getUTCDay();
      if (dow === 0 || dow === 6) {
        if (L.chance(0.12)) {
          attDocs.push({
            userId: u._id, date: d, checkIn: '09:00', checkOut: '15:30', status: 'WEEKEND',
            workHours: 6, note: 'Trực cuối tuần theo phân công', createdAt: d, updatedAt: d,
          });
        }
        continue;
      }
      const r = L.rnd();
      if (r < 0.035) {
        attDocs.push({ userId: u._id, date: d, checkIn: null, checkOut: null, status: 'ABSENT', workHours: 0, note: L.pick(['Nghỉ không phép', 'Nghỉ ốm chưa nộp đơn', 'Quên chấm công']), createdAt: d, updatedAt: d });
      } else if (r < 0.14) {
        const m = L.ri(5, 48);
        attDocs.push({ userId: u._id, date: d, checkIn: `08:${L.pad(m, 2)}`, checkOut: `17:${L.pad(L.ri(30, 59), 2)}`, status: 'LATE', workHours: Number((8.5 - m / 60).toFixed(2)), note: `Đi muộn ${m} phút`, createdAt: d, updatedAt: d });
      } else if (r < 0.19) {
        attDocs.push({ userId: u._id, date: d, checkIn: `07:${L.pad(L.ri(40, 59), 2)}`, checkOut: `15:${L.pad(L.ri(0, 59), 2)}`, status: 'EARLY_LEAVE', workHours: Number((7 + L.rnd()).toFixed(2)), note: 'Về sớm có xin phép', createdAt: d, updatedAt: d });
      } else {
        attDocs.push({ userId: u._id, date: d, checkIn: `0${L.ri(7, 8)}:${L.pad(L.ri(0, 59), 2)}`, checkOut: `1${L.ri(7, 9)}:${L.pad(L.ri(0, 59), 2)}`, status: 'ON_TIME', workHours: Number((8 + L.rnd() * 2).toFixed(2)), note: null, createdAt: d, updatedAt: d });
      }
    }
  }
  await L.bulkInsert(C('attendances'), attDocs, 'attendances');

  // -------------------------------------------------------------------------
  // 1.6 Đơn phép
  // -------------------------------------------------------------------------
  await L.wipe(db, ['leaveRequests']);
  const LEAVE_REASON = {
    ANNUAL: ['Nghỉ phép năm về quê', 'Du lịch cùng gia đình', 'Nghỉ phép năm xử lý việc riêng'],
    SICK: ['Bị sốt cao phải nghỉ theo dõi', 'Khám và điều trị dạ dày', 'Nghỉ dưỡng sau tiểu phẫu'],
    UNPAID: ['Xin nghỉ không lương xử lý việc gia đình', 'Nghỉ không lương đi học thêm'],
    MATERNITY: ['Nghỉ chế độ thai sản theo quy định'],
    COMPENSATORY: ['Nghỉ bù sau đợt trực hệ thống cuối tuần', 'Nghỉ bù do làm thêm dự án gấp'],
  };
  const approvers = allUsers.filter((u) => ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'DEPT_MANAGER'].includes(u.role));
  const leaveDocs = [];
  for (let i = 0; i < L.n(160); i++) {
    const u = L.pick(internal);
    const type = L.pick(['ANNUAL', 'ANNUAL', 'ANNUAL', 'SICK', 'SICK', 'UNPAID', 'COMPENSATORY', 'MATERNITY']);
    const start = L.ymd(L.dAgo(L.ri(-30, 120)));
    const days = type === 'MATERNITY' ? L.ri(60, 120) : L.ri(1, 5);
    const end = new Date(start.getTime() + (days - 1) * L.DAY);
    const r = L.rnd();
    const status = r < 0.58 ? 'APPROVED' : r < 0.78 ? 'PENDING' : r < 0.9 ? 'REJECTED' : 'CANCELLED';
    const appr = status === 'APPROVED' || status === 'REJECTED' ? L.pick(approvers) : null;
    leaveDocs.push({
      userId: u._id,
      leaveType: type,
      startDate: start,
      endDate: end,
      totalDays: days,
      reason: L.pick(LEAVE_REASON[type]),
      status,
      approvedBy: appr ? appr._id : null,
      approvedAt: appr ? new Date(start.getTime() - L.ri(1, 6) * L.DAY) : null,
      rejectReason: status === 'REJECTED' ? L.pick(['Trùng lịch bàn giao dự án', 'Đã quá số ngày phép còn lại', 'Phòng đang thiếu người giai đoạn này']) : null,
      createdAt: new Date(start.getTime() - L.ri(2, 14) * L.DAY),
      updatedAt: L.NOW,
    });
  }
  await L.bulkInsert(C('leaveRequests'), leaveDocs, 'leaveRequests');

  // -------------------------------------------------------------------------
  // 1.7 Quyền riêng từng người (userPermissions) + lịch sử cấp quyền
  // -------------------------------------------------------------------------
  await L.wipe(db, ['userPermissions']);
  const roleDocs = await C('roles').find({}).toArray();
  const roleBy = Object.fromEntries(roleDocs.map((r) => [r.code, r]));
  const granter = ceo || allUsers[0];
  const permDocs = [];
  for (const u of allUsers) {
    if (!u.employee) continue;
    const tpl = u.role === 'SUPER_ADMIN' || u.role === 'ADMIN' ? 'ADMIN'
      : u.role === 'IT_LEAD' ? 'IT_LEAD'
        : u.role === 'IT_MEMBER' ? 'IT_MEMBER'
          : (u.employee.department || {}).code === 'SALES' ? 'SALES_STAFF'
            : (u.employee.department || {}).code === 'IT' ? 'WAREHOUSE_STAFF' : null;
    if (!tpl || !roleBy[tpl]) continue;
    const codes = [...(roleBy[tpl].permissionCodes || [])];
    // Một số người được cấp thêm quyền lẻ ngoài khuôn vai trò
    if (L.chance(0.25)) codes.push('crm.view');
    if (L.chance(0.15)) codes.push('pool.view');
    permDocs.push({
      userId: u._id,
      dataScope: u.dataScope || roleBy[tpl].defaultDataScope || 'ASSIGNED',
      permissionCodes: [...new Set(codes)],
      roleTemplate: tpl,
      grantedBy: granter ? granter._id : null,
      history: [
        { action: 'APPLY_ROLE', roleTemplate: tpl, by: granter ? String(granter._id) : null, byName: granter ? granter.fullName : 'Hệ thống', at: L.dAgo(L.ri(30, 300)), note: `Áp khuôn vai trò ${roleBy[tpl].name}` },
        ...(L.chance(0.4) ? [{ action: 'UPDATE', by: granter ? String(granter._id) : null, byName: granter ? granter.fullName : 'Hệ thống', at: L.dAgo(L.ri(1, 29)), note: 'Điều chỉnh quyền lẻ theo đề nghị trưởng phòng' }] : []),
      ],
      createdAt: L.dAgo(L.ri(30, 300)),
      updatedAt: L.NOW,
    });
  }
  await L.bulkInsert(C('userPermissions'), permDocs, 'userPermissions');

  return {
    deptBy, posBy, deptDocs, posDocs,
    users: await usersColl.find({}).toArray(),
    internal: await usersColl.find({ 'employee.employeeCode': { $exists: true }, status: 'ACTIVE' }).toArray(),
    ceo,
    leadByDept,
    baseCodes: [...baseCodes],
  };
};
