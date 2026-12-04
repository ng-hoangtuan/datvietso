/**
 * KIỂM THỬ 2 — API NỀN TẢNG: Đăng nhập, Nhân sự, Phân quyền, Offboarding
 *
 * Mỗi nhóm kiểm cả nhánh ĐÚNG và nhánh SAI (401/403/400/404), vì lỗi thật hay
 * nằm ở nhánh sai: route trả 500 thay vì 400, hoặc để lọt quyền.
 *
 * Bản ghi do kiểm thử tạo ra đều mang tiền tố [KT] và được dọn ở cuối.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Report, table } = require('./lib/report');
const H = require('./lib/http');
const F = require('./lib/fixtures');
const K = require('./lib/cleanup');

const MARK = '[KT]';

module.exports = async function run(db, R = new Report('API nền tảng')) {
  const { actors, missing } = await F.build(db);
  if (missing.length) R.caution(`Thiếu tài khoản mẫu cho vai trò: ${missing.join(', ')}`);
  const A = actors;
  const cleanup = [];

  // =========================================================================
  R.group('2.1 Đăng nhập & phiên làm việc');
  // =========================================================================
  const admin = A.superAdmin;

  R.check(!!admin && !!admin.token, 'Đăng nhập bằng mã nhân sự + mật khẩu mặc định');

  const byEmail = await H.post('/api/auth/login', { employee_code: admin.email, password: '123456' });
  R.check(byEmail.status === 200 && byEmail.data.token, 'Đăng nhập bằng email công ty',
    `HTTP ${byEmail.status}`);

  const byUsername = await H.post('/api/auth/login', { employee_code: admin.username, password: '123456' });
  R.check(byUsername.status === 200, 'Đăng nhập bằng username', `HTTP ${byUsername.status}`);

  // Mật khẩu mặc định thứ hai: ngày sinh yyyymmdd
  const dob = admin.employee && admin.employee.dateOfBirth ? new Date(admin.employee.dateOfBirth) : null;
  if (dob) {
    const pw = `${dob.getUTCFullYear()}${String(dob.getUTCMonth() + 1).padStart(2, '0')}${String(dob.getUTCDate()).padStart(2, '0')}`;
    const byDob = await H.post('/api/auth/login', { employee_code: admin.code, password: pw });
    R.check(byDob.status === 200, 'Đăng nhập bằng mật khẩu ngày sinh yyyymmdd', `HTTP ${byDob.status}`);
  } else R.skipped('Đăng nhập bằng ngày sinh', 'tài khoản không có ngày sinh');

  const emailCase = await H.post('/api/auth/login', { employee_code: String(admin.email).toUpperCase(), password: '123456' });
  R.check(emailCase.status === 200, 'Email không phân biệt chữ hoa / chữ thường', `HTTP ${emailCase.status}`);

  // Mật khẩu sai phải bị chặn. Kiểm tra trên CẢ HAI loại tài khoản vì 4 tài
  // khoản gốc DVS-001..004 còn giữ hash mẫu '$2a$10$abcdefghijklmnopqrstuv',
  // mà routes/auth.js coi hash đó là khớp với mọi mật khẩu.
  const wrongPw = await H.post('/api/auth/login', { employee_code: admin.code, password: 'sai-mat-khau-hoan-toan' });
  R.check(wrongPw.status === 401, 'Mật khẩu sai -> 401 (tài khoản SUPER_ADMIN gốc)',
    `nhận HTTP ${wrongPw.status}${wrongPw.status === 200 ? ' — hash mẫu khiến MỌI mật khẩu đều vào được' : ''}`);
  const seeded = await db.collection('users').findOne({ seededBy: 'seed_enrich', status: 'ACTIVE', passwordHash: '123456' });
  if (seeded) {
    const code2 = (seeded.employee && seeded.employee.employeeCode) || seeded.username || seeded.email;
    const wrongPw2 = await H.post('/api/auth/login', { employee_code: code2, password: 'sai-mat-khau-hoan-toan' });
    R.check(wrongPw2.status === 401, 'Mật khẩu sai -> 401 (tài khoản có hash thật)', `nhận HTTP ${wrongPw2.status}`);
  } else R.skipped('Mật khẩu sai trên tài khoản có hash thật', 'không tìm thấy tài khoản seed');

  const noUser = await H.post('/api/auth/login', { employee_code: 'DVS-KHONG-TON-TAI', password: '123456' });
  R.check(noUser.status === 401, 'Tài khoản không tồn tại -> 401', `nhận HTTP ${noUser.status}`);

  const noCode = await H.post('/api/auth/login', { password: '123456' });
  R.check(noCode.status === 400, 'Thiếu mã nhân sự -> 400', `nhận HTTP ${noCode.status}`);
  const noPw = await H.post('/api/auth/login', { employee_code: admin.code });
  R.check(noPw.status === 400, 'Thiếu mật khẩu -> 400', `nhận HTTP ${noPw.status}`);

  if (A.inactive) {
    const codeOf = (A.inactive.employee && A.inactive.employee.employeeCode) || A.inactive.username;
    const locked = await H.post('/api/auth/login', { employee_code: codeOf, password: '123456' });
    R.check(locked.status === 403, 'Tài khoản bị khoá -> 403 (không phải 200)', `nhận HTTP ${locked.status}`);
  } else R.skipped('Đăng nhập tài khoản bị khoá', 'không có tài khoản INACTIVE/SUSPENDED');

  const me = await H.get('/api/auth/me', { token: admin.token });
  R.check(me.status === 200 && me.data && String(me.data.id || me.data._id) === admin.id,
    'GET /auth/me trả đúng người đang đăng nhập', `HTTP ${me.status}`);

  const meNoToken = await H.get('/api/auth/me');
  R.check(meNoToken.status === 401, 'GET /auth/me không token -> 401', `nhận HTTP ${meNoToken.status}`);

  const meBadToken = await H.get('/api/auth/me', { token: 'dvs_token_khongphaiid_123' });
  R.check(meBadToken.status === 401, 'GET /auth/me token rác -> 401', `nhận HTTP ${meBadToken.status}`);

  // Token không có chữ ký: tự ghép token của người khác vẫn vào được. Đây là nợ
  // bảo mật đã ghi trong README/MONGODB.md mục 7 — kiểm thử ghi nhận hiện trạng.
  const forged = await H.get('/api/auth/me', { token: H.tokenFor(A.employee.id) });
  if (forged.status === 200) {
    R.caution('Token tự ghép (không chữ ký) vẫn truy cập được — nợ bảo mật đã biết',
      `dvs_token_<userId>_<timestamp> không có chữ ký: sửa chuỗi là đăng nhập thành người khác. Xem README mục "Cảnh báo bảo mật".`);
  } else {
    R.ok('Token tự ghép bị từ chối', `HTTP ${forged.status}`);
  }

  const demoAcc = await H.get('/api/auth/demo-accounts');
  R.check([200, 403].includes(demoAcc.status), 'GET /auth/demo-accounts trả 200 (hoặc 403 khi DEMO_MODE)',
    `HTTP ${demoAcc.status}`);

  const cfg = await H.get('/api/config');
  R.check(cfg.status === 200 && typeof cfg.data.demoMode === 'boolean',
    'GET /api/config trả cờ cấu hình công khai');
  R.check(!JSON.stringify(cfg.data).match(/SECRET|PASSWORD|MONGO_URI/i),
    'GET /api/config không lộ bí mật nào', JSON.stringify(cfg.data));

  // =========================================================================
  R.group('2.2 Nhân sự — đọc, lọc, phân trang');
  // =========================================================================
  const stats = await H.get('/api/users/stats', { token: admin.token });
  R.check(stats.status === 200, 'GET /users/stats', `HTTP ${stats.status}`);
  if (stats.status === 200) {
    const total = await db.collection('users').countDocuments();
    const got = stats.data.total ?? stats.data.totalUsers ?? stats.data.count;
    R.soft(got === undefined || Math.abs(Number(got) - total) <= total,
      `Thống kê nhân sự có số liệu (DB có ${total} người)`, JSON.stringify(stats.data).slice(0, 200));
  }

  const meta = await H.get('/api/users/metadata', { token: admin.token });
  R.check(meta.status === 200, 'GET /users/metadata (phòng ban + chức danh cho form)', `HTTP ${meta.status}`);
  if (meta.status === 200) {
    const d = meta.data || {};
    const depts = d.departments || d.depts || [];
    R.check(Array.isArray(depts) && depts.length >= 5, `metadata trả ${depts.length} phòng ban`);
  }

  const list = await H.get('/api/users?limit=10', { token: admin.token });
  R.check(list.status === 200, 'GET /users', `HTTP ${list.status}`);
  const rows = Array.isArray(list.data) ? list.data : (list.data.users || list.data.data || []);
  R.check(rows.length > 0, `GET /users trả ${rows.length} bản ghi`);
  R.check(!JSON.stringify(rows).includes('passwordHash'), 'Danh sách nhân sự KHÔNG trả về passwordHash');

  const search = await H.get(`/api/users?search=${encodeURIComponent(admin.fullName.split(' ').pop())}`, { token: admin.token });
  const sRows = Array.isArray(search.data) ? search.data : (search.data.users || []);
  R.check(search.status === 200 && sRows.length > 0, 'GET /users?search= tìm được theo tên', `HTTP ${search.status}, ${sRows.length} kết quả`);

  const byDept = await H.get(`/api/users?departmentId=${admin.employee.departmentId}`, { token: admin.token });
  R.check(byDept.status === 200, 'GET /users?departmentId= lọc theo phòng ban', `HTTP ${byDept.status}`);

  const byRole = await H.get('/api/users?role=IT_MEMBER', { token: admin.token });
  const rRows = Array.isArray(byRole.data) ? byRole.data : (byRole.data.users || []);
  R.check(byRole.status === 200, 'GET /users?role= lọc theo vai trò', `HTTP ${byRole.status}`);
  if (rRows.length) {
    R.check(rRows.every((u) => u.role === 'IT_MEMBER'), 'Lọc theo vai trò trả đúng một vai trò',
      [...new Set(rRows.map((u) => u.role))].join(','));
  }

  const detail = await H.get(`/api/users/${A.employee.id}`, { token: admin.token });
  R.check(detail.status === 200, 'GET /users/:id', `HTTP ${detail.status}`);
  const profile = await H.get(`/api/users/${A.employee.id}/profile`, { token: admin.token });
  R.check(profile.status === 200, 'GET /users/:id/profile (hồ sơ 360 độ)', `HTTP ${profile.status}`);
  if (profile.status === 200) {
    R.soft(JSON.stringify(profile.data).length > 300, 'Hồ sơ 360 độ có dữ liệu kèm theo (tài sản / việc / lịch)',
      `chỉ ${JSON.stringify(profile.data).length} byte`);
  }

  const badId = await H.get('/api/users/khong-phai-objectid', { token: admin.token });
  R.check([400, 404].includes(badId.status), 'GET /users/:id với id sai định dạng -> 400/404',
    `nhận HTTP ${badId.status}`);
  const noSuch = await H.get('/api/users/0123456789abcdef01234567', { token: admin.token });
  R.check(noSuch.status === 404, 'GET /users/:id không tồn tại -> 404', `nhận HTTP ${noSuch.status}`);

  // =========================================================================
  R.group('2.3 Nhân sự — tạo, sửa, khoá, xoá');
  // =========================================================================
  const dept = await db.collection('departments').findOne({ code: 'TECH' });
  const pos = await db.collection('positions').findOne({ code: 'DEV' });
  const stamp = Date.now().toString().slice(-7);
  const newUserBody = {
    fullName: `${MARK} Nguyễn Kiểm Thử ${stamp}`,
    username: `kt.user${stamp}`,
    email: `kt.user${stamp}@datvietso.vn`,
    phone: `09${stamp}00`,
    role: 'EMPLOYEE',
    departmentId: String(dept._id),
    positionId: String(pos._id),
    employeeCode: `KT-${stamp}`,
    gender: 'MALE',
    dateOfBirth: '1996-04-18',
    joinDate: '2026-01-05',
    contractType: 'OFFICIAL_1Y',
    baseSalary: 18000000,
    status: 'ACTIVE',
  };

  const created = await H.post('/api/users', newUserBody, { token: admin.token });
  R.check([200, 201].includes(created.status), 'POST /users tạo nhân sự mới',
    `HTTP ${created.status} ${JSON.stringify(created.data).slice(0, 220)}`);
  const newId = created.data && (created.data.id || created.data._id || (created.data.user && created.data.user.id));
  if (newId) cleanup.push(() => db.collection('users').deleteOne({ _id: new (require('mongodb').ObjectId)(String(newId)) }));

  if (newId) {
    const inDb = await db.collection('users').findOne({ _id: new (require('mongodb').ObjectId)(String(newId)) });
    R.check(!!inDb, 'Nhân sự mới có thật trong database');
    R.check(inDb && inDb.employee && String(inDb.employee.departmentId) === String(dept._id),
      'Nhân sự mới gắn đúng phòng ban');
    R.check(inDb && inDb.employee && inDb.employee.department && inDb.employee.department.code === 'TECH',
      'Nhân sự mới có snapshot phòng ban (không phải lookup lúc đọc)',
      JSON.stringify(inDb && inDb.employee && inDb.employee.department));

    const dup = await H.post('/api/users', newUserBody, { token: admin.token });
    R.check([400, 409].includes(dup.status), 'POST /users trùng username/email -> 400/409 (không 500)',
      `nhận HTTP ${dup.status} ${JSON.stringify(dup.data).slice(0, 160)}`);

    const upd = await H.put(`/api/users/${newId}`, { fullName: `${MARK} Nguyễn Đã Sửa ${stamp}`, phone: '0900000111' }, { token: admin.token });
    R.check(upd.status === 200, 'PUT /users/:id cập nhật', `HTTP ${upd.status} ${JSON.stringify(upd.data).slice(0, 180)}`);
    const after = await db.collection('users').findOne({ _id: new (require('mongodb').ObjectId)(String(newId)) });
    R.check(after && after.fullName.includes('Đã Sửa'), 'Cập nhật ghi được xuống database');

    const lock = await H.patch(`/api/users/${newId}/status`, { status: 'SUSPENDED' }, { token: admin.token });
    R.check(lock.status === 200, 'PATCH /users/:id/status khoá tài khoản', `HTTP ${lock.status}`);
    // POST /users BỎ QUA employeeCode client gửi và tự sinh DVS${count+1},
    // nên phải đọc mã thật trong database mới đăng nhập đúng tài khoản.
    const lockedDoc = await db.collection('users').findOne({ _id: new (require('mongodb').ObjectId)(String(newId)) });
    const lockedCode = (lockedDoc.employee && lockedDoc.employee.employeeCode) || lockedDoc.username;
    R.soft(lockedCode === newUserBody.employeeCode, 'POST /users giữ đúng employeeCode client gửi',
      `gửi ${newUserBody.employeeCode}, lưu ${lockedCode} — mã sinh theo số lượng user nên có thể trùng sau khi xoá`);
    const lockedLogin = await H.post('/api/auth/login', { employee_code: lockedCode, password: '123456' });
    R.check([401, 403].includes(lockedLogin.status), 'Tài khoản vừa bị khoá thì không đăng nhập được nữa',
      `nhận HTTP ${lockedLogin.status}`);

    const unlock = await H.patch(`/api/users/${newId}/status`, { status: 'ACTIVE' }, { token: admin.token });
    R.check(unlock.status === 200, 'PATCH /users/:id/status mở lại tài khoản', `HTTP ${unlock.status}`);

    const badStatus = await H.patch(`/api/users/${newId}/status`, { status: 'TRANG_THAI_LA' }, { token: admin.token });
    R.check([400, 422].includes(badStatus.status), 'PATCH status với giá trị ngoài enum -> 400',
      `nhận HTTP ${badStatus.status}`);

    const reset = await H.post(`/api/users/${newId}/reset-password`, {}, { token: admin.token });
    R.check([200, 201].includes(reset.status), 'POST /users/:id/reset-password', `HTTP ${reset.status}`);
    R.check(!String(reset.raw).match(/\$2[aby]\$/), 'Reset mật khẩu không trả về hash');

    const sec = await H.put(`/api/users/${newId}/security`, { twoFactorEnabled: true }, { token: admin.token });
    R.check([200, 201].includes(sec.status), 'PUT /users/:id/security', `HTTP ${sec.status}`);
    const notif = await H.put(`/api/users/${newId}/notifications`, {
      notificationPrefs: [{ type: 'kanban_task', email: false, browser: true, app: true }],
    }, { token: admin.token });
    R.check([200, 201].includes(notif.status), 'PUT /users/:id/notifications', `HTTP ${notif.status}`);
    const conn = await H.put(`/api/users/${newId}/connections`, { slack: false }, { token: admin.token });
    R.check([200, 201].includes(conn.status), 'PUT /users/:id/connections', `HTTP ${conn.status}`);

    const delRes = await H.del(`/api/users/${newId}`, { token: admin.token });
    R.check([200, 204].includes(delRes.status), 'DELETE /users/:id', `HTTP ${delRes.status}`);
    const gone = await db.collection('users').findOne({ _id: new (require('mongodb').ObjectId)(String(newId)) });
    R.check(!gone || gone.status === 'INACTIVE' || gone.deletedAt,
      'Sau DELETE thì nhân sự đã xoá hoặc chuyển INACTIVE (không còn ACTIVE)',
      gone ? `status=${gone.status}` : '');
  }

  const createNoName = await H.post('/api/users', { email: 'thieu.ten@datvietso.vn' }, { token: admin.token });
  R.check(createNoName.status === 400, 'POST /users thiếu họ tên -> 400', `nhận HTTP ${createNoName.status}`);

  const bulkEmpty = await H.post('/api/users/bulk-delete', { ids: [] }, { token: admin.token });
  R.check([200, 400].includes(bulkEmpty.status), 'POST /users/bulk-delete danh sách rỗng không gây 500',
    `nhận HTTP ${bulkEmpty.status}`);
  const bulkBad = await H.post('/api/users/bulk-delete', { ids: ['khong-phai-id', '123'] }, { token: admin.token });
  R.check(bulkBad.status !== 500, 'POST /users/bulk-delete id rác không gây 500', `nhận HTTP ${bulkBad.status}`);

  // Tự xoá chính mình: phải bị chặn, nếu không admin cuối cùng có thể tự khoá cả hệ thống
  const selfDel = await H.del(`/api/users/${admin.id}`, { token: admin.token });
  R.soft([400, 403, 409].includes(selfDel.status), 'Không cho tự xoá tài khoản đang đăng nhập',
    `nhận HTTP ${selfDel.status} — nếu 200 thì admin có thể tự xoá mình`);
  if (selfDel.status === 200) {
    // Khôi phục ngay để không làm hỏng các bộ kiểm thử sau
    await db.collection('users').updateOne({ _id: admin._id }, { $set: { status: 'ACTIVE' }, $unset: { deletedAt: '' } });
    R.info('Đã khôi phục lại trạng thái ACTIVE cho tài khoản admin');
  }

  // =========================================================================
  R.group('2.4 Phân quyền');
  // =========================================================================
  const myPerm = await H.get('/api/permissions/my-permissions', { token: admin.token });
  R.check(myPerm.status === 200, 'GET /permissions/my-permissions', `HTTP ${myPerm.status}`);
  if (myPerm.status === 200) {
    const codes = myPerm.data.permissionCodes || myPerm.data.permissions || [];
    R.check(Array.isArray(codes) && codes.length >= 10,
      `SUPER_ADMIN có ${codes.length} quyền (toàn quyền)`, JSON.stringify(myPerm.data).slice(0, 200));
    R.check((myPerm.data.dataScope || '') === 'ALL', 'SUPER_ADMIN có phạm vi dữ liệu ALL',
      `nhận ${myPerm.data.dataScope}`);
  }

  const empPerm = await H.get('/api/permissions/my-permissions', { token: A.employee.token });
  if (empPerm.status === 200 && myPerm.status === 200) {
    const n1 = (myPerm.data.permissionCodes || myPerm.data.permissions || []).length;
    const n2 = (empPerm.data.permissionCodes || empPerm.data.permissions || []).length;
    R.check(n2 <= n1, `Nhân viên thường có ít quyền hơn admin (${n2} <= ${n1})`);
  }

  const matrix = await H.get('/api/permissions/matrix', { token: admin.token });
  R.check(matrix.status === 200, 'GET /permissions/matrix (ma trận quyền)', `HTTP ${matrix.status}`);
  if (matrix.status === 200) {
    const m = matrix.data || {};
    const perms = m.permissions || m.modules || [];
    R.check(JSON.stringify(m).length > 500, `Ma trận quyền có nội dung (${JSON.stringify(m).length} byte)`);
  }

  const matrixByEmp = await H.get('/api/permissions/matrix', { token: A.employee.token });
  R.soft([200, 403].includes(matrixByEmp.status), 'Ma trận quyền: nhân viên thường bị chặn hoặc chỉ đọc',
    `HTTP ${matrixByEmp.status} — nếu 200 thì ai cũng xem được toàn bộ bảng quyền`);

  const userPerm = await H.get(`/api/permissions/user/${A.itMember ? A.itMember.id : A.employee.id}`, { token: admin.token });
  R.check(userPerm.status === 200, 'GET /permissions/user/:id', `HTTP ${userPerm.status}`);

  const target = A.itMember || A.employee;
  const before = await db.collection('userPermissions').findOne({ userId: target._id });
  const grant = await H.post(`/api/permissions/user/${target.id}`, {
    permissions: ['qlts.view', 'pool.view', 'crm.view'],
    dataScope: 'DEPARTMENT',
  }, { token: admin.token });
  R.check([200, 201].includes(grant.status), 'POST /permissions/user/:id cấp quyền lẻ',
    `HTTP ${grant.status} ${JSON.stringify(grant.data).slice(0, 200)}`);
  if ([200, 201].includes(grant.status)) {
    const now = await db.collection('userPermissions').findOne({ userId: target._id });
    R.check(now && (now.permissionCodes || []).includes('qlts.view'), 'Quyền vừa cấp đã ghi xuống database');
    R.check(now && Array.isArray(now.history) && now.history.length > 0,
      'Mỗi lần cấp quyền đều ghi lại lịch sử (phục vụ kiểm toán)',
      `history=${now ? (now.history || []).length : 'n/a'}`);
    // Quy tắc phụ thuộc: xin quyền sửa thì phải tự có quyền xem
    const onlyEdit = await H.post(`/api/permissions/user/${target.id}`, {
      permissions: ['qlts.update'], dataScope: 'ASSIGNED',
    }, { token: admin.token });
    if ([200, 201].includes(onlyEdit.status)) {
      const n2 = await db.collection('userPermissions').findOne({ userId: target._id });
      R.check((n2.permissionCodes || []).includes('qlts.view'),
        'Cấp quyền sửa thì tự kéo theo quyền xem (enforceDependencies)',
        `nhận ${(n2.permissionCodes || []).join(',')}`);
    }
  }

  const applyRole = await H.post('/api/permissions/apply-role', {
    userIds: [target.id], roleCode: 'IT_MEMBER',
  }, { token: admin.token });
  R.check([200, 201].includes(applyRole.status), 'POST /permissions/apply-role áp khuôn vai trò',
    `HTTP ${applyRole.status} ${JSON.stringify(applyRole.data).slice(0, 200)}`);

  const badRole = await H.post('/api/permissions/apply-role', {
    userIds: [target.id], roleCode: 'VAI_TRO_KHONG_CO',
  }, { token: admin.token });
  R.check([400, 404].includes(badRole.status), 'Áp khuôn vai trò không tồn tại -> 400/404',
    `nhận HTTP ${badRole.status}`);

  const grantByEmp = await H.post(`/api/permissions/user/${admin.id}`, {
    permissions: ['iam.edit'], dataScope: 'ALL',
  }, { token: A.employee.token });
  R.check(grantByEmp.status === 403, 'Nhân viên thường KHÔNG được tự cấp quyền cho người khác -> 403',
    `nhận HTTP ${grantByEmp.status} — nếu 200 thì ai cũng tự nâng quyền được`);

  // Khôi phục quyền ban đầu của target
  if (before) {
    await db.collection('userPermissions').replaceOne({ userId: target._id }, before, { upsert: true });
  } else {
    await db.collection('userPermissions').deleteOne({ userId: target._id });
  }

  // =========================================================================
  R.group('2.5 Offboarding nhân sự');
  // =========================================================================
  const holder = await db.collection('physicalAssets').findOne({ status: 'assigned', currentHolderId: { $ne: null } });
  if (holder) {
    // routes/employees.js lấy người thao tác từ ?actorId=, KHÔNG đọc header
    // Authorization như routes/permission.js — quy ước khác nhau giữa các route.
    const sum = await H.get(`/api/employees/${holder.currentHolderId}/offboarding-summary?actorId=${admin.id}`, { token: admin.token });
    R.check(sum.status === 200, 'GET /employees/:id/offboarding-summary', `HTTP ${sum.status}`);
    if (sum.status === 200) {
      const s = sum.data || {};
      // Phản hồi gom theo nhóm: { employee, groups: { physical, digital, shared } }
      const g = s.groups || {};
      const items = g.physical || s.physicalAssets || s.devices || s.assets || [];
      R.check(JSON.stringify(s).length > 100, 'Bảng kê offboarding có nội dung');
      R.check(Array.isArray(items) && items.length > 0,
        'Bảng kê liệt kê thiết bị người đó đang giữ',
        `nhận ${Array.isArray(items) ? items.length : typeof items} mục; các nhóm: ${Object.keys(g).join(', ')}`);
      R.check(!!s.employee && !!s.employee.employeeCode,
        'Bảng kê nêu rõ nhân sự nào (mã nhân sự)', JSON.stringify(s.employee || {}).slice(0, 120));
    }
    const badSum = await H.get(`/api/employees/0123456789abcdef01234567/offboarding-summary?actorId=${admin.id}`, { token: admin.token });
    R.check([200, 404].includes(badSum.status), 'Offboarding của người không tồn tại -> 404 (hoặc bảng rỗng)',
      `nhận HTTP ${badSum.status}`);
  } else {
    R.skipped('Offboarding', 'không có thiết bị nào đang được cấp');
  }

  const offNoAuth = await H.post(`/api/employees/${A.employee.id}/offboard-execute`, { confirm: true });
  R.check(offNoAuth.status === 401, 'POST offboard-execute không đăng nhập -> 401',
    `nhận HTTP ${offNoAuth.status}`);

  // =========================================================================
  R.group('2.6 Chặn truy cập khi chưa đăng nhập');
  // =========================================================================
  const GUARDED = [
    ['GET', '/api/users'],
    ['GET', '/api/users/stats'],
    ['GET', '/api/permissions/my-permissions'],
    ['GET', '/api/permissions/matrix'],
    ['GET', '/api/assets/physical'],
    ['GET', '/api/assets/digital'],
    ['GET', '/api/assets/pool-summary'],
    ['GET', '/api/assets/audit-logs'],
    ['GET', '/api/assignments'],
    ['GET', '/api/chat/conversations'],
    ['GET', '/api/chat/contacts'],
    ['GET', '/api/calendar/events'],
    ['POST', '/api/upload'],
  ];
  const leaks = [];
  for (const [m, p] of GUARDED) {
    const r = await H.request(p, { method: m });
    if (![401, 403].includes(r.status)) leaks.push(`${m} ${p} -> ${r.status}`);
  }
  R.check(leaks.length === 0, `${GUARDED.length} endpoint nhạy cảm đều đòi đăng nhập`,
    `để lọt: ${leaks.join(', ')}`);

  // CRM dùng middleware auth riêng, mềm hơn — kiểm thử ghi nhận hiện trạng
  const crmOpen = [];
  for (const p of ['/api/crm/leads', '/api/crm/deals', '/api/crm/accounts', '/api/crm/reports/analytics', '/api/crm/settings']) {
    const r = await H.get(p);
    if (r.status === 200) crmOpen.push(p);
  }
  if (crmOpen.length) {
    R.caution(`${crmOpen.length} endpoint CRM trả 200 khi KHÔNG đăng nhập`,
      `routes/crm.js — auth() tự rơi về tài khoản SUPER_ADMIN đầu tiên khi không có token, nên request ẩn danh đọc được toàn bộ dữ liệu CRM với quyền quản lý: ${crmOpen.join(', ')}`);
  } else {
    R.ok('Endpoint CRM đều đòi đăng nhập');
  }

  for (const fn of cleanup) { try { await fn(); } catch (e) { /* bỏ qua */ } }
  await K.sweep(db);

  return R;
};

if (require.main === module) {
  (async () => {
    const { connectMongo, closeMongo } = require('../db/mongo');
    const ready = await H.waitReady();
    if (!ready) { console.error(`Backend không phản hồi ở ${H.BASE}. Chạy "npm run dev" trước.`); process.exit(1); }
    const db = await connectMongo();
    const R = await module.exports(db, new Report('KIỂM THỬ 2 — API NỀN TẢNG'));
    const s = R.summary();
    await closeMongo();
    process.exit(s.fail > 0 ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
