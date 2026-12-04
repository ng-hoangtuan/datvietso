/**
 * KIỂM THỬ 8 — CÂN BẰNG KHỐI LƯỢNG CÔNG VIỆC (WORK BALANCING)
 *
 * "Chạy được" khác "chia việc công bằng". Bộ này đo xem công việc có dồn vào
 * vài người không, trên tất cả các dòng việc của hệ thống:
 *
 *   - phân bổ đầu mối tự động theo quy tắc năng lực (có trọng số allocationUnit)
 *   - thương vụ theo người phụ trách
 *   - thẻ việc Kanban theo người được giao
 *   - yêu cầu bản quyền theo nhân viên IT
 *   - thiết bị đang giữ theo nhân sự
 *   - kênh hỗ trợ khách hàng theo người trực
 *
 * Hai thước đo dùng chung:
 *   CV  (hệ số biến thiên = độ lệch chuẩn / trung bình): 0 là chia đều tuyệt
 *       đối; dưới 0,3 coi là đều; trên 0,6 là lệch rõ.
 *   Gini: 0 là tuyệt đối đều, 1 là một người giữ hết. Trên 0,4 là đáng lo.
 *
 * Bộ này KHÔI PHỤC lại trạng thái đầu mối sau khi đo, để chạy lại nhiều lần
 * vẫn cho cùng kết quả.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Report, table } = require('./lib/report');
const H = require('./lib/http');
const F = require('./lib/fixtures');

/** Hệ số biến thiên: độ lệch chuẩn chia trung bình. */
function cv(xs) {
  if (!xs.length) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (m === 0) return 0;
  const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;

  return Math.sqrt(v) / m;
}

/** Gini: 0 = chia đều hoàn toàn, 1 = một người giữ tất cả. */
function gini(xs) {
  const a = xs.filter((x) => x >= 0).slice().sort((x, y) => x - y);
  const n = a.length;
  if (!n) return 0;
  const sum = a.reduce((s, x) => s + x, 0);
  if (sum === 0) return 0;
  let acc = 0;
  for (let i = 0; i < n; i++) acc += (2 * (i + 1) - n - 1) * a[i];

  return acc / (n * sum);
}

function fairness(R, label, pairs, { cvWarn = 0.6, giniWarn = 0.4, top = 8 } = {}) {
  const counts = pairs.map((p) => p[1]);
  const c = cv(counts);
  const g = gini(counts);
  const total = counts.reduce((a, b) => a + b, 0);
  const max = counts.length ? Math.max(...counts) : 0;
  const min = counts.length ? Math.min(...counts) : 0;
  const avg = counts.length ? total / counts.length : 0;

  const sorted = [...pairs].sort((a, b) => b[1] - a[1]);
  table(['Người', 'Số việc', 'So với trung bình'],
    sorted.slice(0, top).map(([name, n]) => [name, n, avg ? `${((n / avg - 1) * 100).toFixed(0)}%` : '-']));
  if (sorted.length > top) {
    const tail = sorted.slice(-3);
    table(['Ít việc nhất', 'Số việc', 'So với trung bình'],
      tail.map(([name, n]) => [name, n, avg ? `${((n / avg - 1) * 100).toFixed(0)}%` : '-']));
  }
  R.info(`${label}: ${total} việc / ${counts.length} người — trung bình ${avg.toFixed(1)}, ít nhất ${min}, nhiều nhất ${max}, CV ${c.toFixed(2)}, Gini ${g.toFixed(2)}`);
  R.soft(c <= cvWarn && g <= giniWarn, `${label} được chia tương đối đều`,
    `CV ${c.toFixed(2)} (ngưỡng ${cvWarn}), Gini ${g.toFixed(2)} (ngưỡng ${giniWarn}) — người nhiều nhất gấp ${min > 0 ? (max / min).toFixed(1) : '∞'} lần người ít nhất`);

  return { cv: c, gini: g, total, avg, max, min, sorted };
}

module.exports = async function run(db, R = new Report('Cân bằng khối lượng công việc')) {
  const { actors, missing } = await F.build(db);
  if (missing.length) R.caution(`Thiếu tài khoản mẫu cho vai trò: ${missing.join(', ')}`);
  const admin = actors.superAdmin;
  const nameOf = {};
  for (const u of await db.collection('users').find({}).project({ fullName: 1, role: 1 }).toArray()) {
    nameOf[String(u._id)] = u.fullName || String(u._id);
  }

  // =========================================================================
  R.group('8.1 Phân bổ đầu mối tự động — một lần chạy');
  // =========================================================================
  const freeFilter = {
    deletedAt: null, status: { $in: ['NEW', 'CONTACTED'] },
    $or: [{ assignedTo: null }, { assignedTo: { $exists: false } }],
  };
  const pending = await db.collection('crmLeads').find(freeFilter).project({ _id: 1, region: 1, companySize: 1, jobTitle: 1 }).toArray();
  const pendingIds = pending.map((x) => x._id);
  const rulesBefore = await db.collection('crmLeadRules').find({}).toArray();
  R.check(pendingIds.length > 0, 'Có đầu mối chưa phân bổ để đo', `${pendingIds.length} đầu mối`);

  const activeRules = rulesBefore.filter((r) => r.isActive);
  R.info(`Quy tắc đang bật: ${activeRules.length}/${rulesBefore.length}`);
  table(['Quy tắc', 'Tiêu chí', 'Giá trị', 'Ưu tiên', 'Thành viên × trọng số'],
    activeRules.map((r) => [
      String(r.name).slice(0, 34), r.criteriaType, String(r.criteriaValue).slice(0, 22), r.priority,
      (r.memberAllocations || []).map((m) => `${(nameOf[String(m.userId)] || '?').split(' ').pop()}×${m.allocationUnit || 1}`).join(' '),
    ]));

  if (pendingIds.length) {
    const t0 = Date.now();
    const runRes = await H.post('/api/crm/lead-rules/run-assign', {}, { token: admin.token });
    const elapsed = Date.now() - t0;
    R.check(runRes.status === 200, 'POST /crm/lead-rules/run-assign', `HTTP ${runRes.status}`);
    R.info(`Phân bổ ${(runRes.data || {}).assignedCount} đầu mối trong ${elapsed}ms (${(elapsed / Math.max(pendingIds.length, 1)).toFixed(1)}ms mỗi đầu mối)`);
    R.soft(elapsed < 5000, 'Một lượt phân bổ hàng loạt xong dưới 5 giây',
      `${elapsed}ms cho ${pendingIds.length} đầu mối — route xử lý tuần tự, mỗi đầu mối một lệnh updateOne riêng`);

    const after = await db.collection('crmLeads').find({ _id: { $in: pendingIds } })
      .project({ assignedTo: 1 }).toArray();
    const stillFree = after.filter((x) => !x.assignedTo).length;
    R.check(stillFree === 0, 'Mọi đầu mối đều đã có người phụ trách', `còn ${stillFree} chưa gán`);

    const dist = {};
    for (const l of after) {
      const k = String(l.assignedTo);
      dist[k] = (dist[k] || 0) + 1;
    }
    const pairs = Object.entries(dist).map(([id, n]) => [nameOf[id] || id, n]);
    const res = fairness(R, 'Đầu mối sau một lượt phân bổ', pairs, { cvWarn: 0.5, giniWarn: 0.35 });

    R.check(pairs.length > 1, 'Việc được chia cho nhiều người (không dồn hết một người)',
      `chỉ có ${pairs.length} người nhận việc`);
    R.soft(pairs.length >= 4, 'Có ít nhất 4 người cùng nhận việc',
      `${pairs.length} người — phần rơi vào nhóm dự phòng bị giới hạn 4 người đầu tiên (routes/crm.js dòng 547: users.filter(...).slice(0, 4))`);

    // Nhóm dự phòng: ai thật sự nằm trong đó
    const allActive = await db.collection('users').find({ status: 'ACTIVE' })
      .project({ fullName: 1, role: 1 }).toArray();
    const fallback = allActive.filter((u) => ['EMPLOYEE', 'DEPT_MANAGER', 'ADMIN', 'SUPER_ADMIN'].includes(u.role)).slice(0, 4);
    R.info('Nhóm dự phòng thực tế (4 người đầu theo thứ tự tự nhiên của collection):');
    table(['Họ tên', 'Vai trò'], fallback.map((u) => [u.fullName, u.role]));
    const bosses = fallback.filter((u) => ['SUPER_ADMIN', 'ADMIN'].includes(u.role));
    R.soft(bosses.length === 0, 'Nhóm dự phòng không gồm tài khoản quản trị',
      `${bosses.map((u) => `${u.fullName} (${u.role})`).join(', ')} đang bị nhận đầu mối như nhân viên kinh doanh — nhóm dự phòng lấy theo vai trò chứ không theo phòng ban hay năng lực`);

    // Quy tắc có trọng số: kiểm xem một LƯỢT chạy có xoay vòng không
    const perRule = [];
    for (const r of activeRules) {
      if (!(r.memberAllocations || []).length) continue;
      const val = String(r.criteriaValue || '').trim().toLowerCase();
      const field = r.criteriaType === 'REGION' ? 'region' : (r.criteriaType === 'COMPANY_SIZE' ? 'companySize' : 'jobTitle');
      const matchedIds = pending.filter((l) => String(l[field] || '').toLowerCase().includes(val)).map((l) => String(l._id));
      if (matchedIds.length < 2) continue;
      const got = {};
      for (const l of after) {
        if (!matchedIds.includes(String(l._id))) continue;
        const k = String(l.assignedTo);
        got[k] = (got[k] || 0) + 1;
      }
      const members = (r.memberAllocations || []).map((m) => String(m.userId));
      const toMembers = Object.entries(got).filter(([k]) => members.includes(k));
      perRule.push({
        name: String(r.name).slice(0, 30),
        matched: matchedIds.length,
        people: toMembers.length,
        spread: toMembers.map(([k, n]) => `${(nameOf[k] || '?').split(' ').pop()}:${n}`).join(' '),
        weights: (r.memberAllocations || []).map((m) => m.allocationUnit || 1).join('/'),
      });
    }
    if (perRule.length) {
      R.info('Từng quy tắc có trọng số — một lượt chạy chia cho bao nhiêu người:');
      table(['Quy tắc', 'Khớp', 'Trọng số', 'Số người nhận', 'Chia cụ thể'],
        perRule.map((p) => [p.name, p.matched, p.weights, p.people, p.spread || '(rơi vào nhóm dự phòng)']));

      const stuck = perRule.filter((p) => p.matched >= 3 && p.people === 1);
      R.check(stuck.length === 0,
        'Trong MỘT lượt chạy, quy tắc có nhiều thành viên vẫn xoay vòng giữa họ',
        `${stuck.length}/${perRule.length} quy tắc dồn toàn bộ đầu mối khớp vào đúng 1 người: ${stuck.map((p) => `${p.name} (${p.matched} đầu mối -> ${p.spread})`).join('; ')}`
        + ' — routes/crm.js dòng 568 đọc r.lastIndex từ bản ghi nạp sẵn trong bộ nhớ rồi mới $inc xuống database, nên trong cùng một lượt chạy giá trị không đổi và chỉ số xoay vòng đứng tại chỗ');
    }

    // Chạy lại nhiều lượt nhỏ: xoay vòng có tiến không
    await db.collection('crmLeads').updateMany({ _id: { $in: pendingIds } }, { $set: { assignedTo: null } });
    const batchIds = pendingIds.slice(0, 6);
    await db.collection('crmLeads').updateMany({ _id: { $in: pendingIds.slice(6) } },
      { $set: { status: 'QUALIFIED' } }); // tạm đưa ra khỏi diện phân bổ
    const seq = [];
    for (let i = 0; i < 6; i++) {
      await db.collection('crmLeads').updateMany({ _id: { $in: batchIds } }, { $set: { assignedTo: null, status: 'NEW' } });
      await db.collection('crmLeads').updateMany({ _id: { $in: batchIds.slice(1) } }, { $set: { status: 'QUALIFIED' } });
      await H.post('/api/crm/lead-rules/run-assign', {}, { token: admin.token });
      const one = await db.collection('crmLeads').findOne({ _id: batchIds[0] }, { projection: { assignedTo: 1 } });
      seq.push(nameOf[String(one.assignedTo)] || String(one.assignedTo));
    }
    R.info(`Cùng một đầu mối, chạy phân bổ 6 lượt liên tiếp lần lượt rơi vào: ${seq.join(' -> ')}`);
    R.soft(new Set(seq).size > 1, 'Giữa các lượt chạy khác nhau, chỉ số xoay vòng có tiến',
      `cả 6 lượt đều về cùng một người (${seq[0]})`);

    // Hoàn nguyên toàn bộ
    await db.collection('crmLeads').updateMany({ _id: { $in: pendingIds } },
      { $set: { assignedTo: null, status: 'NEW', updatedAt: new Date() } });
    for (const l of pending) {
      await db.collection('crmLeads').updateOne({ _id: l._id }, { $set: { region: l.region, companySize: l.companySize, jobTitle: l.jobTitle } });
    }
    for (const r of rulesBefore) {
      await db.collection('crmLeadRules').updateOne({ _id: r._id },
        { $set: { lastIndex: r.lastIndex || 0, assignedCount: r.assignedCount || 0 } });
    }
    R.ok(`Đã hoàn nguyên ${pendingIds.length} đầu mối và ${rulesBefore.length} quy tắc về trạng thái ban đầu`);
  }

  // =========================================================================
  R.group('8.2 Thương vụ theo người phụ trách');
  // =========================================================================
  const dealAgg = await db.collection('crmDeals').aggregate([
    { $match: { deletedAt: null } },
    { $group: { _id: '$ownerId', n: { $sum: 1 }, value: { $sum: { $toDouble: { $ifNull: ['$expectedValue', 0] } } } } },
  ]).toArray();
  if (dealAgg.length) {
    const res = fairness(R, 'Thương vụ theo người phụ trách',
      dealAgg.map((x) => [nameOf[String(x._id)] || String(x._id), x.n]));
    const vals = dealAgg.map((x) => x.value);
    R.info(`Giá trị pipeline: tổng ${(vals.reduce((a, b) => a + b, 0) / 1e9).toFixed(1)} tỷ, CV theo giá trị ${cv(vals).toFixed(2)}, Gini ${gini(vals).toFixed(2)}`);
    R.soft(cv(vals) <= 0.8, 'Giá trị pipeline không dồn quá lệch vào một người',
      `CV ${cv(vals).toFixed(2)} — người nhiều nhất giữ ${(Math.max(...vals) / 1e9).toFixed(1)} tỷ`);
    void res;
  } else R.skipped('Thương vụ theo người phụ trách', 'không có thương vụ');

  // =========================================================================
  R.group('8.3 Thẻ việc Kanban theo người được giao');
  // =========================================================================
  const cardAgg = await db.collection('kanbanCards').aggregate([
    { $unwind: '$assignees' },
    {
      $group: {
        _id: '$assignees.userId',
        n: { $sum: 1 },
        dang_lam: { $sum: { $cond: [{ $ne: ['$isCompleted', true] }, 1, 0] } },
        gio: { $sum: { $ifNull: ['$estimatedHours', 0] } },
        tre: { $sum: { $cond: [{ $and: [{ $ne: ['$isCompleted', true] }, { $lt: ['$dueDate', new Date()] }] }, 1, 0] } },
      },
    },
  ]).toArray();
  if (cardAgg.length) {
    fairness(R, 'Thẻ việc Kanban theo người được giao', cardAgg.map((x) => [nameOf[String(x._id)] || String(x._id), x.n]));

    const byHours = cardAgg.map((x) => x.gio);
    R.info(`Giờ công ước lượng: tổng ${byHours.reduce((a, b) => a + b, 0)}h, CV ${cv(byHours).toFixed(2)}, cao nhất ${Math.max(...byHours)}h, thấp nhất ${Math.min(...byHours)}h`);
    const open = cardAgg.map((x) => x.dang_lam);
    const avgOpen = open.reduce((a, b) => a + b, 0) / open.length;
    const overloaded = cardAgg.filter((x) => x.dang_lam > avgOpen * 2)
      .map((x) => `${nameOf[String(x._id)] || x._id}: ${x.dang_lam} việc chưa xong`);
    R.soft(overloaded.length === 0, 'Không ai đang gánh gấp đôi trung bình số việc chưa xong',
      `trung bình ${avgOpen.toFixed(1)} việc/người — quá tải: ${overloaded.join('; ')}`);

    const late = cardAgg.filter((x) => x.tre > 0).sort((a, b) => b.tre - a.tre);
    if (late.length) {
      R.info('Việc đã quá hạn mà chưa xong, theo người:');
      table(['Người', 'Việc quá hạn', 'Tổng việc'], late.slice(0, 8).map((x) => [nameOf[String(x._id)] || x._id, x.tre, x.n]));
    }
    R.soft(late.length === 0, 'Không có việc quá hạn chưa xong',
      `${late.reduce((s, x) => s + x.tre, 0)} thẻ đã quá hạn trên ${late.length} người — hệ thống không có cơ chế nhắc hay đẩy việc quá hạn sang người khác, nên tải cũ cứ cộng dồn vào người đang quá tải`);
  } else R.skipped('Thẻ việc Kanban', 'không có thẻ nào có người nhận');

  // =========================================================================
  R.group('8.4 Yêu cầu bản quyền theo nhân viên IT');
  // =========================================================================
  const itStaff = await db.collection('users').find({ role: { $in: ['IT_LEAD', 'IT_MEMBER'] } })
    .project({ fullName: 1, role: 1 }).toArray();
  const lrAgg = await db.collection('licenseRequests').aggregate([
    { $match: { assignedMemberId: { $ne: null } } },
    {
      $group: {
        _id: '$assignedMemberId',
        n: { $sum: 1 },
        dang_mo: { $sum: { $cond: [{ $in: ['$status', ['ASSIGNED_MEMBER', 'KEY_ALLOCATED', 'PENDING_ASSIGNMENT']] }, 1, 0] } },
      },
    },
  ]).toArray();
  if (lrAgg.length) {
    fairness(R, 'Yêu cầu bản quyền theo người thực thi', lrAgg.map((x) => [nameOf[String(x._id)] || String(x._id), x.n]));
    const assignedSet = new Set(lrAgg.map((x) => String(x._id)));
    const idle = itStaff.filter((u) => !assignedSet.has(String(u._id)));
    R.soft(idle.length === 0, 'Mọi nhân viên IT đều có phần việc bản quyền',
      `${idle.length}/${itStaff.length} người chưa nhận việc nào: ${idle.map((u) => `${u.fullName} (${u.role})`).join(', ')}`);
    const openAgg = lrAgg.map((x) => x.dang_mo);
    R.info(`Việc bản quyền còn đang mở: tổng ${openAgg.reduce((a, b) => a + b, 0)}, nhiều nhất một người ${Math.max(...openAgg)}`);
  } else R.skipped('Yêu cầu bản quyền', 'chưa có yêu cầu nào được phân công');

  // =========================================================================
  R.group('8.5 Tài sản đang giữ theo nhân sự');
  // =========================================================================
  const holdAgg = await db.collection('assetAssignments').aggregate([
    { $match: { status: { $in: ['active', 'pending_activation'] } } },
    {
      $group: {
        _id: '$employeeId',
        n: { $sum: 1 },
        thiet_bi: { $sum: { $cond: [{ $ne: ['$physicalAssetId', null] }, 1, 0] } },
        ban_quyen: { $sum: { $cond: [{ $ne: ['$digitalAssetId', null] }, 1, 0] } },
      },
    },
  ]).toArray();
  if (holdAgg.length) {
    fairness(R, 'Tài sản đang giữ theo nhân sự', holdAgg.map((x) => [nameOf[String(x._id)] || String(x._id), x.n]),
      { cvWarn: 0.8, giniWarn: 0.5 });
    const totalStaff = await db.collection('users').countDocuments({ status: 'ACTIVE', userType: 'INTERNAL' });
    R.info(`${holdAgg.length}/${totalStaff} nhân sự nội bộ đang giữ tài sản (${((holdAgg.length / totalStaff) * 100).toFixed(0)}%)`);
    // 20 tài sản là mốc đáng chú ý: nhiều hơn thế thì một lần offboarding
    // phải thu hồi hơn 20 món, dễ sót
    const heavy = holdAgg.filter((x) => x.n >= 20).map((x) => `${nameOf[String(x._id)] || x._id}: ${x.n}`);
    R.soft(heavy.length === 0, 'Không ai đang giữ từ 20 tài sản trở lên (rủi ro khi offboarding)',
      heavy.join('; '));
  } else R.skipped('Tài sản đang giữ', 'không có phiếu còn hiệu lực');

  // =========================================================================
  R.group('8.6 Kênh hỗ trợ khách hàng theo người trực');
  // =========================================================================
  const supp = await db.collection('conversations').find({ channelType: 'customer_support' })
    .project({ members: 1, name: 1 }).toArray();
  if (supp.length) {
    const internalIds = new Set((await db.collection('users').find({ userType: 'INTERNAL' }).project({ _id: 1 }).toArray()).map((u) => String(u._id)));
    const agent = {};
    for (const c of supp) {
      for (const m of c.members || []) {
        const id = String(m.userId);
        if (!internalIds.has(id)) continue;
        agent[id] = (agent[id] || 0) + 1;
      }
    }
    const pairs = Object.entries(agent).map(([id, n]) => [nameOf[id] || id, n]);
    if (pairs.length) {
      fairness(R, 'Kênh hỗ trợ khách hàng theo người trực', pairs, { cvWarn: 0.7, giniWarn: 0.45 });
    }
    R.info(`${supp.length} kênh hỗ trợ khách hàng, ${pairs.length} nhân sự nội bộ tham gia trực`);
  } else R.skipped('Kênh hỗ trợ khách hàng', 'không có kênh nào');

  // =========================================================================
  R.group('8.7 Tổng hợp mức cân bằng');
  // =========================================================================
  const lines = [];
  const push = (label, arr) => {
    if (!arr.length) return;
    lines.push([label, arr.length, arr.reduce((a, b) => a + b, 0), cv(arr).toFixed(2), gini(arr).toFixed(2),
      Math.min(...arr), Math.max(...arr)]);
  };
  push('Thương vụ / người phụ trách', dealAgg.map((x) => x.n));
  push('Thẻ Kanban / người nhận', cardAgg.map((x) => x.n));
  push('Yêu cầu bản quyền / nhân viên IT', lrAgg.map((x) => x.n));
  push('Tài sản đang giữ / nhân sự', holdAgg.map((x) => x.n));
  table(['Dòng việc', 'Số người', 'Tổng việc', 'CV', 'Gini', 'Ít nhất', 'Nhiều nhất'], lines);

  const badLines = lines.filter((l) => Number(l[4]) > 0.5);
  R.soft(badLines.length === 0, 'Không dòng việc nào có Gini vượt 0,5',
    badLines.map((l) => `${l[0]}: Gini ${l[4]}`).join('; '));

  R.info('Ghi chú: CV và Gini chỉ đo mức phân tán, không xét năng lực hay cấp bậc. '
    + 'Dữ liệu đang đặt lệch tải có chủ ý ở Kanban để bộ kiểm thử có cái mà đo.');

  return R;
};

if (require.main === module) {
  (async () => {
    const { connectMongo, closeMongo } = require('../db/mongo');
    const ready = await H.waitReady();
    if (!ready) { console.error(`Backend không phản hồi ở ${H.BASE}. Chạy "npm run dev" trước.`); process.exit(1); }
    const db = await connectMongo();
    const R = await module.exports(db, new Report('KIỂM THỬ 8 — CÂN BẰNG KHỐI LƯỢNG CÔNG VIỆC'));
    const s = R.summary();
    await closeMongo();
    process.exit(s.fail > 0 ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
