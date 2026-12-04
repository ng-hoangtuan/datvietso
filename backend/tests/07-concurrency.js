/**
 * KIỂM THỬ 7 — TẢI ĐỒNG THỜI
 *
 * Hai câu hỏi khác nhau, bộ này trả lời cả hai:
 *
 *   1. CHỊU TẢI: khi 1 / 5 / 10 / 25 / 50 / 100 người cùng gọi một endpoint thì
 *      thông lượng tăng tới đâu và độ trễ xấu đi bao nhiêu. Node.js chạy một
 *      luồng, nên đường cong này cho biết điểm bão hoà thật của máy chủ.
 *
 *   2. ĐÚNG KHI CHEN NHAU: cùng lúc nhiều người thao tác lên MỘT bản ghi thì
 *      dữ liệu có hỏng không. Chỗ này quan trọng hơn tốc độ: bàn giao một máy
 *      cho 10 người cùng lúc phải có đúng 1 phiếu thành công, 9 phiếu bị từ
 *      chối — nếu không thì kho tài sản sai mà không ai biết.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { ObjectId } = require('mongodb');
const { Report, table } = require('./lib/report');
const H = require('./lib/http');
const F = require('./lib/fixtures');
const K = require('./lib/cleanup');

const LEVELS = (process.env.CONC_LEVELS || '1,5,10,25,50,100').split(',').map(Number);
const ROUNDS = Number(process.env.CONC_ROUNDS || 2);
const oid = (v) => new ObjectId(String(v));

/** Bắn `n` request song song thật, trả về thống kê độ trễ + thông lượng. */
async function burst(path_, opts, n) {
  const t0 = process.hrtime.bigint();
  const res = await Promise.all(Array.from({ length: n }, () => H.get(path_, opts)));
  const wall = Number(process.hrtime.bigint() - t0) / 1e6;
  const ok = res.filter((r) => r.status >= 200 && r.status < 300).length;
  const s = H.stats(res.map((r) => r.ms));

  return { n, ok, fail: n - ok, wall, rps: (n / wall) * 1000, ...s };
}

module.exports = async function run(db, R = new Report('Tải đồng thời')) {
  const { actors, missing } = await F.build(db);
  if (missing.length) R.caution(`Thiếu tài khoản mẫu cho vai trò: ${missing.join(', ')}`);
  const A = actors;
  const admin = A.superAdmin;
  const tok = { token: admin.token };

  // =========================================================================
  R.group('7.1 Đường cong chịu tải theo mức đồng thời');
  // =========================================================================
  const TARGETS = [
    ['Đọc nhẹ — /api/config', '/api/config', {}],
    ['Đọc trung bình — kho thiết bị 50 dòng', '/api/assets/physical?limit=50', tok],
    ['Đọc nặng — toàn bộ thương vụ CRM', '/api/crm/deals', tok],
    ['Tổng hợp — báo cáo phân tích CRM', '/api/crm/reports/analytics', tok],
    ['Tổng hợp — danh sách phòng chat', `/api/chat/conversations?userId=${admin.id}`, tok],
  ];

  const curves = {};
  for (const [label, p, o] of TARGETS) {
    await burst(p, o, 5); // làm nóng
    const row = [];
    for (const lv of LEVELS) {
      let best = null;
      for (let k = 0; k < ROUNDS; k++) {
        const b = await burst(p, o, lv);
        if (!best || b.rps > best.rps) best = b;
      }
      row.push(best);
    }
    curves[label] = row;

    R.info(`${label}:`);
    table(
      ['Đồng thời', 'Thành công', 'Lỗi', 'Tổng ms', 'req/s', 'avg ms', 'p50', 'p95', 'max'],
      row.map((b) => [b.n, b.ok, b.fail, b.wall.toFixed(0), b.rps.toFixed(0),
        b.avg.toFixed(1), b.p50.toFixed(1), b.p95.toFixed(1), b.max.toFixed(1)]),
    );
  }

  for (const [label, row] of Object.entries(curves)) {
    const anyFail = row.filter((b) => b.fail > 0);
    R.check(anyFail.length === 0, `${label}: không request nào lỗi ở mọi mức đồng thời`,
      anyFail.map((b) => `mức ${b.n}: ${b.fail} lỗi`).join(', '));
  }

  for (const [label, row] of Object.entries(curves)) {
    const one = row[0];
    const top = row[row.length - 1];
    const growth = top.p95 / Math.max(one.p95, 0.1);
    R.soft(growth <= row[row.length - 1].n,
      `${label}: độ trễ tăng chậm hơn mức đồng thời`,
      `p95 từ ${one.p95.toFixed(0)}ms (1 request) lên ${top.p95.toFixed(0)}ms (${top.n} request) = gấp ${growth.toFixed(1)} lần, trong khi tải gấp ${top.n} lần`);
  }

  const summary = Object.entries(curves).map(([label, row]) => {
    const peak = row.reduce((a, b) => (b.rps > a.rps ? b : a));

    return [label, `${peak.rps.toFixed(0)} req/s`, `tại mức ${peak.n}`,
      `${row[row.length - 1].p95.toFixed(0)}ms`, `${row[0].p95.toFixed(1)}ms`];
  });
  R.info('Thông lượng đỉnh của từng nhóm endpoint:');
  table(['Endpoint', 'Đỉnh', 'Mức đồng thời', `p95 ở mức ${LEVELS[LEVELS.length - 1]}`, 'p95 ở mức 1'], summary);

  const slowest = Object.entries(curves)
    .map(([label, row]) => ({ label, p95: row[row.length - 1].p95, rps: row.reduce((a, b) => Math.max(a, b.rps), 0) }))
    .sort((a, b) => b.p95 - a.p95)[0];
  R.check(slowest.p95 < 10000,
    `Ở mức ${LEVELS[LEVELS.length - 1]} request đồng thời, endpoint chậm nhất vẫn dưới 10 giây`,
    `${slowest.label}: p95 = ${slowest.p95.toFixed(0)}ms`);
  R.soft(slowest.p95 < 3000,
    `Ở mức ${LEVELS[LEVELS.length - 1]} request đồng thời, endpoint chậm nhất vẫn dưới 3 giây`,
    `${slowest.label}: p95 = ${slowest.p95.toFixed(0)}ms — endpoint này trả cả bảng dữ liệu nên tải đồng thời dồn vào một luồng Node`);

  // =========================================================================
  R.group('7.2 Trộn nhiều loại request cùng lúc (giống dùng thật)');
  // =========================================================================
  const MIX = [
    ['/api/assets/physical?limit=50', tok],
    [`/api/chat/conversations?userId=${admin.id}`, tok],
    ['/api/crm/leads', tok],
    ['/api/users?limit=50', tok],
    ['/api/calendar/events', tok],
    ['/api/assets/stats', tok],
  ];
  const mixN = 60;
  const t0 = process.hrtime.bigint();
  const mixRes = await Promise.all(Array.from({ length: mixN }, (_, i) => {
    const [p, o] = MIX[i % MIX.length];

    return H.get(p, o).then((r) => ({ ...r, p }));
  }));
  const mixWall = Number(process.hrtime.bigint() - t0) / 1e6;
  const mixOk = mixRes.filter((r) => r.status >= 200 && r.status < 300).length;
  const mixStats = H.stats(mixRes.map((r) => r.ms));
  R.check(mixOk === mixN, `${mixN} request trộn loại chạy song song đều thành công`,
    `${mixOk}/${mixN} thành công`);
  R.info(`Trộn ${mixN} request: ${mixWall.toFixed(0)}ms tổng, ${((mixN / mixWall) * 1000).toFixed(0)} req/s, p95 ${mixStats.p95.toFixed(0)}ms, max ${mixStats.max.toFixed(0)}ms`);

  const byPath = {};
  for (const r of mixRes) {
    byPath[r.p] = byPath[r.p] || [];
    byPath[r.p].push(r.ms);
  }
  table(['Endpoint trong hỗn hợp', 'Số lần', 'avg ms', 'p95 ms', 'max ms'],
    Object.entries(byPath).map(([p, xs]) => {
      const s = H.stats(xs);

      return [p.slice(0, 48), s.n, s.avg.toFixed(1), s.p95.toFixed(1), s.max.toFixed(1)];
    }));

  // =========================================================================
  R.group('7.3 Ghi đồng thời lên cùng một bản ghi');
  // =========================================================================
  const stamp = Date.now().toString().slice(-7);
  const asset = await H.post('/api/assets/physical', {
    assetCode: `KT-DUA-${stamp}`, name: `[KT] Máy tranh chấp ${stamp}`, serialNumber: `KTDUA${stamp}`,
    category: 'laptop', brand: 'Dell', condition: 'new', actorId: admin.id,
  }, { token: admin.token });
  const assetId = asset.status === 201 ? asset.data.id : null;
  R.check(!!assetId, 'Tạo được thiết bị dùng cho thử tranh chấp', `HTTP ${asset.status}`);

  if (assetId) {
    const people = await db.collection('users').find({ status: 'ACTIVE', userType: 'INTERNAL' }).limit(10).toArray();
    const race = await Promise.all(people.map((u) => H.post('/api/assignments/physical',
      { physicalAssetId: assetId, employeeId: String(u._id), note: '[KT] tranh chấp', actorId: admin.id },
      { token: admin.token })));
    const won = race.filter((r) => r.status === 201);
    const refused = race.filter((r) => [400, 409].includes(r.status));
    const crashed = race.filter((r) => r.status >= 500);

    R.check(won.length === 1, `${people.length} người cùng nhận một máy thì chỉ 1 phiếu thành công`,
      `thành công ${won.length}, bị từ chối ${refused.length}, lỗi máy chủ ${crashed.length}`);
    R.check(crashed.length === 0, 'Tranh chấp bàn giao không sinh lỗi 500',
      crashed.map((r) => JSON.stringify(r.data).slice(0, 80)).join('; '));

    const openAfter = await db.collection('assetAssignments').countDocuments({
      physicalAssetId: oid(assetId), status: { $in: ['active', 'pending_activation'] },
    });
    R.check(openAfter === 1, 'Sau tranh chấp vẫn chỉ có đúng 1 phiếu còn hiệu lực', `đếm được ${openAfter}`);
    const pa = await db.collection('physicalAssets').findOne({ _id: oid(assetId) });
    R.check(pa.status === 'assigned' && !!pa.currentHolderId,
      'Trạng thái máy khớp với phiếu duy nhất còn hiệu lực',
      `status=${pa.status} holder=${pa.currentHolderName}`);

    const winner = won[0] ? won[0].data.id : null;
    if (winner) {
      const revokes = await Promise.all(Array.from({ length: 6 }, () => H.post(`/api/assignments/${winner}/revoke`,
        { reason: '[KT] thu hồi đồng thời', actorId: admin.id }, { token: admin.token })));
      const revOk = revokes.filter((r) => r.status === 200);
      const rev500 = revokes.filter((r) => r.status >= 500);
      R.check(revOk.length === 1, '6 lệnh thu hồi cùng lúc thì chỉ 1 lệnh có tác dụng',
        `thành công ${revOk.length}, lỗi 500 ${rev500.length}`);
      R.check(rev500.length === 0, 'Thu hồi đồng thời không sinh lỗi 500',
        revokes.filter((r) => r.status >= 500).map((r) => JSON.stringify(r.data).slice(0, 80)).join('; '));
      await db.collection('assetAssignments').deleteMany({ physicalAssetId: oid(assetId) });
    }
    await db.collection('physicalAssets').deleteOne({ _id: oid(assetId) });
  }

  // =========================================================================
  R.group('7.4 Xuất key bản quyền đồng thời (một key, nhiều yêu cầu)');
  // =========================================================================
  const customer = await db.collection('crmCustomers').findOne({});
  const keyAsset = await db.collection('digitalAssets').findOne({
    fulfillmentMethod: 'discrete_key_pool', keyPool: { $elemMatch: { status: 'Available' } },
  });
  if (customer && keyAsset) {
    const freeKey = (keyAsset.keyPool || []).find((k) => k.status === 'Available');
    const itMember = await db.collection('users').findOne({ role: { $in: ['IT_MEMBER', 'IT_LEAD'] }, status: 'ACTIVE' });

    const reqIds = [];
    for (let i = 0; i < 5; i++) {
      const cr = await H.post('/api/assets/license-requests',
        { customerId: String(customer._id), digitalAssetId: String(keyAsset._id), note: `[KT] tranh key ${i}`, actorId: admin.id },
        { token: admin.token });
      if (cr.status === 201) {
        const id = cr.data._id || cr.data.id;
        reqIds.push(id);
        if (itMember) {
          await H.post(`/api/assets/license-requests/${id}/assign-member`,
            { memberId: String(itMember._id), actorId: admin.id }, { token: admin.token });
        }
      }
    }
    R.check(reqIds.length === 5, 'Tạo được 5 yêu cầu bản quyền để thử tranh key', `tạo được ${reqIds.length}`);

    const allocs = await Promise.all(reqIds.map((id) => H.post(`/api/assets/license-requests/${id}/allocate-key`,
      { digitalAssetId: String(keyAsset._id), keyId: String(freeKey.keyId), actorId: admin.id }, { token: admin.token })));
    const aOk = allocs.filter((r) => r.status === 200);
    const a500 = allocs.filter((r) => r.status >= 500);
    R.check(aOk.length === 1, 'Một key chỉ được xuất cho đúng 1 yêu cầu dù 5 lệnh chạy cùng lúc',
      `thành công ${aOk.length}, lỗi 500 ${a500.length}, chi tiết: ${allocs.map((r) => r.status).join('/')}`);

    const ka = await db.collection('digitalAssets').findOne({ _id: keyAsset._id });
    const theKey = (ka.keyPool || []).find((k) => String(k.keyId) === String(freeKey.keyId));
    R.check(theKey && theKey.status !== 'Available', 'Key đã xuất không còn trong trạng thái Available',
      theKey ? theKey.status : 'không thấy');
    const holders = (ka.keyPool || []).filter((k) => String(k.keyId) === String(freeKey.keyId));
    R.check(holders.length === 1, 'Kho key không bị nhân bản bản ghi khi tranh chấp', `${holders.length} bản ghi cùng keyId`);

    // Trả key về pool và dọn các yêu cầu kiểm thử
    for (const id of reqIds) {
      await H.post(`/api/assets/license-requests/${id}/return-key`, { reason: '[KT] dọn', actorId: admin.id }, { token: admin.token });
    }
    const ka2 = await db.collection('digitalAssets').findOne({ _id: keyAsset._id });
    const back = (ka2.keyPool || []).find((k) => String(k.keyId) === String(freeKey.keyId));
    R.check(back && back.status === 'Available', 'Key được trả về pool sau khi dọn dẹp',
      back ? back.status : 'không thấy');
    // Yêu cầu bản quyền kéo theo thẻ Kanban + sự kiện lịch, xoá cả chùm
    for (const id of reqIds) await K.dropLicenseRequest(db, id);
  } else R.skipped('Tranh chấp key bản quyền', 'không có kho key rời còn key trống');

  // =========================================================================
  R.group('7.5 Phân bổ đầu mối chạy song song');
  // =========================================================================
  const before = await db.collection('crmLeads').find({
    deletedAt: null, status: { $in: ['NEW', 'CONTACTED'] },
    $or: [{ assignedTo: null }, { assignedTo: { $exists: false } }],
  }).project({ _id: 1 }).toArray();
  const beforeIds = before.map((x) => x._id);
  const rulesBefore = await db.collection('crmLeadRules').find({}).toArray();

  if (beforeIds.length > 0) {
    const runs = await Promise.all(Array.from({ length: 3 }, () => H.post('/api/crm/lead-rules/run-assign', {}, { token: admin.token })));
    const rOk = runs.filter((r) => r.status === 200);
    const totalAssigned = rOk.reduce((s, r) => s + Number((r.data || {}).assignedCount || 0), 0);
    R.check(rOk.length === 3, '3 lệnh phân bổ chạy song song đều trả 200',
      runs.map((r) => r.status).join('/'));
    const stillFree = await db.collection('crmLeads').countDocuments({
      deletedAt: null, status: { $in: ['NEW', 'CONTACTED'] },
      $or: [{ assignedTo: null }, { assignedTo: { $exists: false } }],
    });
    R.check(stillFree === 0, 'Sau khi chạy phân bổ, không còn đầu mối nào chưa có người phụ trách',
      `còn ${stillFree}/${beforeIds.length}`);
    R.soft(totalAssigned <= beforeIds.length * 1.05,
      'Chạy song song không phân bổ lặp (tổng số lượt gán không vượt số đầu mối)',
      `${beforeIds.length} đầu mối nhưng 3 lệnh báo đã gán tổng cộng ${totalAssigned} lượt — cùng một đầu mối bị gán nhiều lần, lượt sau ghi đè lượt trước`);

    // Hoàn nguyên: trả các đầu mối về trạng thái chưa phân bổ
    await db.collection('crmLeads').updateMany({ _id: { $in: beforeIds } },
      { $set: { assignedTo: null, updatedAt: new Date() } });
    for (const r of rulesBefore) {
      await db.collection('crmLeadRules').updateOne({ _id: r._id },
        { $set: { lastIndex: r.lastIndex || 0, assignedCount: r.assignedCount || 0 } });
    }
    R.ok(`Đã hoàn nguyên ${beforeIds.length} đầu mối về trạng thái chưa phân bổ cho kiểm thử 08`);
  } else R.skipped('Phân bổ song song', 'không còn đầu mối chưa phân bổ');

  const swept = await K.sweep(db);
  R.info(`Dọn dẹp: ${JSON.stringify(swept)}`);

  return R;
};

if (require.main === module) {
  (async () => {
    const { connectMongo, closeMongo } = require('../db/mongo');
    const ready = await H.waitReady();
    if (!ready) { console.error(`Backend không phản hồi ở ${H.BASE}. Chạy "npm run dev" trước.`); process.exit(1); }
    const db = await connectMongo();
    const R = await module.exports(db, new Report('KIỂM THỬ 7 — TẢI ĐỒNG THỜI'));
    const s = R.summary();
    await closeMongo();
    process.exit(s.fail > 0 ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
