/**
 * Lấy sẵn các "nhân vật" dùng chung cho mọi bộ kiểm thử API: mỗi vai trò một
 * tài khoản thật trong database kèm token đăng nhập.
 *
 * Đăng nhập qua đúng POST /api/auth/login chứ không tự ghép token, để nếu tầng
 * xác thực thay đổi (ví dụ chuyển sang JWT có chữ ký) thì bộ kiểm thử vẫn chạy.
 */
const H = require('./http');

async function loginAs(user) {
  const code = (user.employee && user.employee.employeeCode) || user.username || user.email;
  const r = await H.post('/api/auth/login', { employee_code: code, password: '123456' });
  if (r.status !== 200 || !r.data || !r.data.token) {
    throw new Error(`Không đăng nhập được ${code}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 160)}`);
  }

  return { ...user, id: String(user._id), code, token: r.data.token, loginMs: r.ms, profile: r.data.user };
}

/** @param {import('mongodb').Db} db */
async function build(db) {
  const users = db.collection('users');
  const pickRole = async (q) => users.findOne(q);
  const deptOf = (u) => ((u.employee || {}).department || {}).code;

  const superAdmin = await pickRole({ role: 'SUPER_ADMIN', status: 'ACTIVE' });
  const itLead = await pickRole({ role: 'IT_LEAD', status: 'ACTIVE' });
  const itMember = await pickRole({ role: 'IT_MEMBER', status: 'ACTIVE' });
  const hrManager = await pickRole({ role: 'HR_MANAGER', status: 'ACTIVE' });
  const deptManager = await pickRole({ role: 'DEPT_MANAGER', status: 'ACTIVE' });
  const customer = await pickRole({ role: 'CUSTOMER', status: 'ACTIVE' });
  const inactive = await pickRole({ status: { $in: ['INACTIVE', 'SUSPENDED'] } });

  // Hai nhân viên kinh doanh khác nhau — cần cho phép kiểm thử "Sales chỉ thấy
  // deal của mình": một người là chủ deal, người kia phải KHÔNG thấy deal đó.
  const salesList = await users.find({
    role: 'EMPLOYEE', status: 'ACTIVE', 'employee.department.code': 'SALES',
  }).limit(4).toArray();
  const employee = salesList[0] || await pickRole({ role: 'EMPLOYEE', status: 'ACTIVE' });
  const employee2 = salesList[1] || await users.findOne({ role: 'EMPLOYEE', status: 'ACTIVE', _id: { $ne: employee._id } });

  const want = { superAdmin, itLead, itMember, hrManager, deptManager, employee, employee2, customer };
  const actors = {};
  const missing = [];
  for (const [k, u] of Object.entries(want)) {
    if (!u) { missing.push(k); continue; }
    actors[k] = await loginAs(u);
  }
  if (inactive) actors.inactive = { ...inactive, id: String(inactive._id), token: H.tokenFor(inactive._id) };

  return { actors, missing, deptOf };
}

module.exports = { build, loginAs };
