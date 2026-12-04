/**
 * KIỂM THỬ 6 — TỐC ĐỘ XỬ LÝ & PHẢN HỒI
 *
 * Cách đo:
 *   - Mỗi endpoint được gọi WARMUP lần trước khi tính, để không đo lẫn chi phí
 *     lần đầu (mở kết nối tới MongoDB, nạp module, biên dịch JIT).
 *   - Dùng Agent keepAlive nên số đo là thời gian xử lý thật, không phải chi
 *     phí bắt tay TCP.
 *   - Báo cáo p50 / p90 / p95 / p99 chứ không chỉ trung bình: người dùng cảm
 *     nhận được cái đuôi chậm, còn trung bình thì luôn trông đẹp.
 *
 * Ngưỡng đánh giá (độ trễ p95, mạng nội bộ, máy lập trình):
 *   <= 200ms  tốt           -> PASS
 *   <= 800ms  chấp nhận được -> PASS kèm ghi chú
 *   <= 2000ms chậm          -> WARN
 *   >  2000ms không dùng được -> FAIL
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Report, table, C } = require('./lib/report');
const H = require('./lib/http');
const F = require('./lib/fixtures');
const K = require('./lib/cleanup');

const WARMUP = Number(process.env.PERF_WARMUP || 3);
const SAMPLES = Number(process.env.PERF_SAMPLES || 15);
const GOOD = 200;
const OK = 800;
const SLOW = 2000;

async function measure(label, path_, opts = {}, samples = SAMPLES) {
  for (let i = 0; i < WARMUP; i++) await H.get(path_, opts);
  const times = [];
  let status = 0;
  let bytes = 0;
  for (let i = 0; i < samples; i++) {
    const r = await H.get(path_, opts);
    times.push(r.ms);
    status = r.status;
    bytes = r.bytes;
  }

  return { label, path: path_, status, bytes, ...H.stats(times) };
}

function verdict(p95) {
  if (p95 <= GOOD) return 'tốt';
  if (p95 <= OK) return 'được';
  if (p95 <= SLOW) return 'chậm';

  return 'quá chậm';
}

module.exports = async function run(db, R = new Report('Hiệu năng')) {
  const { actors, missing } = await F.build(db);
  if (missing.length) R.caution(`Thiếu tài khoản mẫu cho vai trò: ${missing.join(', ')}`);
  const A = actors;
  const admin = A.superAdmin;
  const tok = { token: admin.token };

  R.info(`Mỗi endpoint: ${WARMUP} lần làm nóng + ${SAMPLES} lần đo. Máy chủ: ${H.BASE}`);

  const counts = {};
  for (const c of ['users', 'physicalAssets', 'digitalAssets', 'assetAssignments', 'assetAuditLogs',
    'messages', 'conversations', 'crmDeals', 'crmLeads', 'crmCustomers', 'calendarEvents', 'kanbanCards']) {
    counts[c] = await db.collection(c).countDocuments();
  }
  R.info(`Khối lượng dữ liệu: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(', ')}`);

  // =========================================================================
  R.group('6.1 Độ trễ từng endpoint đọc dữ liệu');
  // =========================================================================
  const bigConv = await db.collection('conversations').aggregate([
    { $lookup: { from: 'messages', localField: '_id', foreignField: 'conversationId', as: 'm' } },
    { $addFields: { n: { $size: '$m' } } }, { $sort: { n: -1 } }, { $limit: 1 },
    { $project: { members: 1, n: 1 } },
  ]).toArray();
  const conv = bigConv[0];
  const anyUser = await db.collection('users').findOne({ status: 'ACTIVE', 'employee.departmentId': { $ne: null } });
  const anyAsset = await db.collection('physicalAssets').findOne({});
  const anyDeal = await db.collection('crmDeals').findOne({ deletedAt: null });

  const ENDPOINTS = [
    ['Cấu hình hệ thống', '/api/config', {}],
    ['Phiên đăng nhập (auth/me)', '/api/auth/me', tok],
    ['Danh sách nhân sự (50)', '/api/users?limit=50', tok],
    ['Thẻ thống kê nhân sự', '/api/users/stats', tok],
    ['Hồ sơ 360 độ một nhân sự', `/api/users/${anyUser._id}/profile`, tok],
    ['Quyền của tôi', '/api/permissions/my-permissions', tok],
    ['Ma trận phân quyền', '/api/permissions/matrix', tok],
    ['Kho thiết bị (50)', '/api/assets/physical?limit=50', tok],
    ['Kho thiết bị (200)', '/api/assets/physical?limit=200', tok],
    ['Chi tiết thiết bị + lịch sử', `/api/assets/physical/${anyAsset._id}`, tok],
    ['Tài sản số', '/api/assets/digital?limit=50', tok],
    ['Thẻ tổng quan tài sản', '/api/assets/stats', tok],
    ['Tổng quan kho key', '/api/assets/pool-summary', tok],
    ['Yêu cầu bản quyền', '/api/assets/license-requests?limit=50', tok],
    ['Phần cứng & bảo hành', '/api/assets/hardware?limit=50', tok],
    ['Cảnh báo hết bảo hành', '/api/assets/hardware/alerts', tok],
    ['Nhật ký kiểm toán (50)', '/api/assets/audit-logs?limit=50', tok],
    ['Phiếu bàn giao (100)', '/api/assignments?limit=100', tok],
    ['Danh sách phòng chat', `/api/chat/conversations?userId=${admin.id}`, tok],
    ['Tin nhắn một phòng (30)', conv ? `/api/chat/messages/${conv._id}?userId=${conv.members[0].userId}&limit=30` : '/api/config', tok],
    ['Danh bạ nội bộ', `/api/chat/contacts?userId=${admin.id}`, tok],
    ['Sự kiện lịch', '/api/calendar/events', tok],
    ['Đầu mối CRM', '/api/crm/leads', tok],
    ['Thương vụ CRM (toàn bộ)', '/api/crm/deals', tok],
    ['Chi tiết thương vụ', anyDeal ? `/api/crm/deals/${anyDeal._id}` : '/api/config', tok],
    ['Khách hàng CRM', '/api/crm/accounts', tok],
    ['Người liên hệ CRM', '/api/crm/contacts', tok],
    ['Báo cáo phân tích CRM', '/api/crm/reports/analytics', tok],
    ['Cấu hình CRM', '/api/crm/settings', tok],
  ];

  const results = [];
  for (const [label, p, o] of ENDPOINTS) {
    results.push(await measure(label, p, o));
  }

  const sorted = [...results].sort((a, b) => b.p95 - a.p95);
  table(
    ['Endpoint', 'HTTP', 'KB', 'avg', 'p50', 'p90', 'p95', 'p99', 'max', 'Đánh giá'],
    sorted.map((r) => [
      r.label, r.status, (r.bytes / 1024).toFixed(1),
      r.avg.toFixed(1), r.p50.toFixed(1), r.p90.toFixed(1),
      r.p95.toFixed(1), r.p99.toFixed(1), r.max.toFixed(1), verdict(r.p95),
    ]),
  );

  const broken = results.filter((r) => r.status >= 400 || r.status === 0);
  R.check(broken.length === 0, 'Mọi endpoint đo hiệu năng đều trả 2xx',
    broken.map((r) => `${r.label} -> ${r.status}`).join(', '));

  const unusable = results.filter((r) => r.p95 > SLOW);
  R.check(unusable.length === 0, `Không endpoint nào có p95 vượt ${SLOW}ms`,
    unusable.map((r) => `${r.label} p95=${r.p95.toFixed(0)}ms`).join(', '));

  const slow = results.filter((r) => r.p95 > OK && r.p95 <= SLOW);
  R.soft(slow.length === 0, `Không endpoint nào có p95 trong khoảng ${OK}-${SLOW}ms`,
    slow.map((r) => `${r.label} p95=${r.p95.toFixed(0)}ms`).join(', '));

  const good = results.filter((r) => r.p95 <= GOOD).length;
  R.check(good >= Math.ceil(results.length * 0.7),
    `Ít nhất 70% endpoint có p95 <= ${GOOD}ms`,
    `chỉ ${good}/${results.length} endpoint đạt`);

  const jitter = results.filter((r) => r.max > r.p50 * 8 && r.max > 150);
  R.soft(jitter.length === 0, 'Độ trễ ổn định (max không vượt 8 lần p50)',
    jitter.map((r) => `${r.label}: p50=${r.p50.toFixed(0)} max=${r.max.toFixed(0)}ms`).join(', '));

  // =========================================================================
  R.group('6.2 Kích thước phản hồi — chi phí đường truyền');
  // =========================================================================
  const heavy = [...results].sort((a, b) => b.bytes - a.bytes).slice(0, 8);
  table(['Endpoint', 'KB', 'p95 ms', 'KB/ms'], heavy.map((r) => [
    r.label, (r.bytes / 1024).toFixed(1), r.p95.toFixed(1), (r.bytes / 1024 / Math.max(r.p95, 0.1)).toFixed(2),
  ]));

  const tooBig = results.filter((r) => r.bytes > 500 * 1024);
  R.soft(tooBig.length === 0, 'Không phản hồi nào vượt 500 KB',
    tooBig.map((r) => `${r.label} ${(r.bytes / 1024).toFixed(0)} KB`).join(', '));

  const noPaging = results.filter((r) => r.bytes > 200 * 1024 && !r.path.includes('limit='));
  R.soft(noPaging.length === 0, 'Phản hồi lớn đều có tham số phân trang',
    noPaging.map((r) => `${r.label} ${(r.bytes / 1024).toFixed(0)} KB — ${r.path}`).join('; '));

  // =========================================================================
  R.group('6.3 Chỉ số bên trong MongoDB');
  // =========================================================================
  const explainOf = async (coll, filter, sort) => {
    let cur = db.collection(coll).find(filter);
    if (sort) cur = cur.sort(sort);
    const ex = await cur.explain('executionStats');
    const st = ex.executionStats || {};
    const plan = JSON.stringify(ex.queryPlanner && ex.queryPlanner.winningPlan || {});
    const stage = plan.includes('IXSCAN') ? 'IXSCAN' : (plan.includes('COLLSCAN') ? 'COLLSCAN' : '?');

    return {
      coll,
      stage,
      ms: st.executionTimeMillis,
      examined: st.totalDocsExamined,
      returned: st.nReturned,
      keys: st.totalKeysExamined,
    };
  };

  const QUERIES = [
    ['users theo phòng ban', 'users', { 'employee.departmentId': anyUser.employee.departmentId }, null],
    ['users theo vai trò', 'users', { role: 'EMPLOYEE', status: 'ACTIVE' }, null],
    ['thiết bị theo trạng thái', 'physicalAssets', { status: 'available' }, { updatedAt: -1 }],
    ['phiếu còn hiệu lực của 1 người', 'assetAssignments', { employeeId: anyUser._id, status: 'active' }, null],
    ['tin nhắn 1 phòng', 'messages', conv ? { conversationId: conv._id } : {}, { createdAt: -1 }],
    ['phòng chat của 1 người', 'conversations', { 'members.userId': String(admin.id) }, { updatedAt: -1 }],
    ['thương vụ đang mở', 'crmDeals', { deletedAt: null, status: 'OPEN' }, { updatedAt: -1 }],
    ['đầu mối chưa phân bổ', 'crmLeads', { deletedAt: null, status: 'NEW', assignedTo: null }, null],
    ['nhật ký theo hành động', 'assetAuditLogs', { action: 'ASSIGN' }, { createdAt: -1 }],
    ['sự kiện lịch trong tuần', 'calendarEvents', { startTime: { $gte: new Date(Date.now() - 7 * 86400000) } }, { startTime: 1 }],
    ['thẻ việc của 1 người', 'kanbanCards', { 'assignees.userId': String(anyUser._id) }, null],
  ];

  const plans = [];
  for (const [label, coll, filter, sort] of QUERIES) {
    const e = await explainOf(coll, filter, sort);
    plans.push([label, e.coll, e.stage, e.ms, e.examined, e.returned,
      e.returned > 0 ? (e.examined / e.returned).toFixed(1) : '-']);
  }
  table(['Truy vấn', 'Collection', 'Kế hoạch', 'ms', 'Đọc', 'Trả', 'Đọc/Trả'], plans);

  const collscans = plans.filter((p) => p[2] === 'COLLSCAN');
  R.soft(collscans.length === 0, 'Mọi truy vấn mẫu đều dùng index (không quét cả collection)',
    collscans.map((p) => `${p[0]} (${p[1]}) đọc ${p[4]} doc để trả ${p[5]}`).join('; '));

  const wasteful = plans.filter((p) => p[5] > 0 && p[4] / p[5] > 50);
  R.soft(wasteful.length === 0, 'Không truy vấn nào đọc quá 50 lần số bản ghi cần trả',
    wasteful.map((p) => `${p[0]}: ${p[6]}x`).join('; '));

  const noIndex = [];
  for (const c of await db.listCollections().toArray()) {
    const n = await db.collection(c.name).countDocuments();
    if (n < 50) continue;
    const idx = await db.collection(c.name).indexes();
    if (idx.length <= 1) noIndex.push(`${c.name} (${n} doc)`);
  }
  R.soft(noIndex.length === 0, 'Collection nhiều dữ liệu đều có index ngoài _id',
    `chỉ có index _id: ${noIndex.join(', ')}`);

  // =========================================================================
  R.group('6.4 Thao tác ghi — độ trễ đường ghi');
  // =========================================================================
  const stamp = Date.now().toString().slice(-7);
  const writeTimes = [];
  const createdIds = [];
  for (let i = 0; i < 10; i++) {
    const r = await H.post('/api/crm/leads', {
      fullName: `[KT] Đo ghi ${stamp}-${i}`,
      company: `[KT] Công ty ${stamp}-${i}`,
      email: `kt.perf.${stamp}.${i}@kiemthu.vn`,
      phone: '0900000000',
      region: 'TP. Hồ Chí Minh',
    }, { token: admin.token });
    writeTimes.push(r.ms);
    if (r.status === 201) createdIds.push(r.data.id || r.data._id);
  }
  const ws = H.stats(writeTimes);
  R.info(`POST /crm/leads (10 lần): avg ${ws.avg.toFixed(1)}ms, p50 ${ws.p50.toFixed(1)}ms, p95 ${ws.p95.toFixed(1)}ms, max ${ws.max.toFixed(1)}ms`);
  R.check(ws.p95 < SLOW, `Ghi một đầu mối có p95 dưới ${SLOW}ms`, `p95 = ${ws.p95.toFixed(0)}ms`);
  R.soft(ws.p95 < OK, `Ghi một đầu mối có p95 dưới ${OK}ms`, `p95 = ${ws.p95.toFixed(0)}ms`);

  const txTimes = [];
  const freeAssets = await db.collection('physicalAssets').find({ status: 'available' }).limit(6).toArray();
  const emp = A.employee;
  const txIds = [];
  for (const a of freeAssets.slice(0, 5)) {
    const r = await H.post('/api/assignments/physical',
      { physicalAssetId: String(a._id), employeeId: emp.id, note: '[KT] đo hiệu năng', actorId: admin.id },
      { token: admin.token });
    txTimes.push(r.ms);
    if (r.status === 201) txIds.push({ id: r.data.id, assetId: String(a._id) });
  }
  if (txTimes.length) {
    const ts = H.stats(txTimes);
    R.info(`POST /assignments/physical — ghi có transaction (${txTimes.length} lần): avg ${ts.avg.toFixed(1)}ms, p95 ${ts.p95.toFixed(1)}ms, max ${ts.max.toFixed(1)}ms`);
    R.check(ts.p95 < SLOW, `Bàn giao thiết bị (transaction) có p95 dưới ${SLOW}ms`, `p95 = ${ts.p95.toFixed(0)}ms`);
    R.info(`Ghi có transaction chậm hơn ghi thường khoảng ${(ts.avg / Math.max(ws.avg, 0.1)).toFixed(1)} lần`);
  }

  // Hoàn nguyên dữ liệu
  for (const t of txIds) {
    await H.post(`/api/assignments/${t.id}/revoke`, { reason: '[KT] dọn sau đo hiệu năng', actorId: admin.id }, { token: admin.token });
    await db.collection('assetAssignments').deleteOne({ _id: new (require('mongodb').ObjectId)(String(t.id)) });
  }
  await K.sweep(db);
  void createdIds;

  R.info(`${C.dim}Ngưỡng dùng trong bộ này: tốt <= ${GOOD}ms, được <= ${OK}ms, chậm <= ${SLOW}ms (tính theo p95).${C.reset}`);

  return R;
};

if (require.main === module) {
  (async () => {
    const { connectMongo, closeMongo } = require('../db/mongo');
    const ready = await H.waitReady();
    if (!ready) { console.error(`Backend không phản hồi ở ${H.BASE}. Chạy "npm run dev" trước.`); process.exit(1); }
    const db = await connectMongo();
    const R = await module.exports(db, new Report('KIỂM THỬ 6 — TỐC ĐỘ XỬ LÝ & PHẢN HỒI'));
    const s = R.summary();
    await closeMongo();
    process.exit(s.fail > 0 ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
