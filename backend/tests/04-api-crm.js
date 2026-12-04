/**
 * KIỂM THỬ 4 — CRM: đầu mối, thương vụ, khách hàng, sản phẩm, báo cáo, cấu hình
 *
 * Hai điểm bộ này soi kỹ nhất:
 *   1. Phạm vi xem dữ liệu — nhân viên kinh doanh chỉ được thấy thương vụ của
 *      mình hoặc thương vụ được mời cộng tác. Đây là yêu cầu FR-03.1 và cũng là
 *      chỗ dễ hở nhất vì bộ lọc được ghép bằng tay trong từng endpoint.
 *   2. Chuyển đổi đầu mối -> khách hàng + thương vụ, vì nó ghi vào ba
 *      collection trong một lần gọi.
 *
 * Bản ghi do kiểm thử tạo mang tiền tố [KT] và được dọn ở cuối file.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { ObjectId } = require('mongodb');
const { Report, table } = require('./lib/report');
const H = require('./lib/http');
const F = require('./lib/fixtures');
const K = require('./lib/cleanup');

const MARK = '[KT]';
const oid = (v) => new ObjectId(String(v));

/**
 * Mỗi endpoint CRM gói danh sách dưới một khoá khác nhau: /leads trả
 * {leads,rules,stats,staff}, /deals trả {deals,pipelines,...}, /products trả
 * mảng trần. Hàm này lấy ra đúng mảng dữ liệu để phép kiểm thử khỏi phải biết
 * từng khuôn phản hồi.
 */
function rows(res, ...keys) {
  const d = res && res.data;
  if (Array.isArray(d)) return d;
  if (!d || typeof d !== 'object') return [];
  for (const k of [...keys, 'data', 'items', 'list']) if (Array.isArray(d[k])) return d[k];
  for (const v of Object.values(d)) if (Array.isArray(v)) return v;

  return [];
}
const STAGES = ['CO_NHU_CAU', 'TIEP_CAN', 'DEMO', 'BAO_GIA', 'DAM_PHAN', 'CHOT_HOP_DONG', 'THANH_TOAN'];

module.exports = async function run(db, R = new Report('API CRM')) {
  const { actors, missing } = await F.build(db);
  if (missing.length) R.caution(`Thiếu tài khoản mẫu cho vai trò: ${missing.join(', ')}`);
  const A = actors;
  const admin = A.superAdmin;
  const sales = A.employee;
  const sales2 = A.employee2;
  const stamp = Date.now().toString().slice(-7);
  const made = { leads: [], deals: [], accounts: [], contacts: [], products: [], settings: [], reports: [] };

  // =========================================================================
  R.group('4.1 Đầu mối (Lead) — đọc, lọc, tạo, sửa, xoá mềm');
  // =========================================================================
  const leads = await H.get('/api/crm/leads', { token: admin.token });
  R.check(leads.status === 200, 'GET /crm/leads', `HTTP ${leads.status}`);
  const leadRows = rows(leads, 'leads');
  R.check(leadRows.length > 0, 'Danh sách đầu mối có dữ liệu', `nhận ${leadRows.length} dòng`);
  R.check(Array.isArray((leads.data || {}).rules) && Array.isArray((leads.data || {}).staff),
    'Phản hồi /crm/leads kèm sẵn quy tắc phân bổ và danh sách nhân sự (giảm số lần gọi)');

  const unassignedDb = await db.collection('crmLeads').countDocuments({
    deletedAt: null, status: { $in: ['NEW', 'CONTACTED'] },
    $or: [{ assignedTo: null }, { assignedTo: { $exists: false } }],
  });
  R.check(unassignedDb > 0, 'Có đầu mối chưa phân bổ để kiểm thử phân việc tự động',
    `${unassignedDb} đầu mối đang chờ phân bổ`);

  for (const st of ['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED']) {
    const r = await H.get(`/api/crm/leads?status=${st}`, { token: admin.token });
    const rs = rows(r, 'leads');
    const wrong = rs.filter((x) => x.status !== st);
    R.soft(r.status === 200 && wrong.length === 0, `Lọc đầu mối theo trạng thái ${st}`,
      `HTTP ${r.status}, ${rs.length} dòng, lệch ${wrong.length}`);
  }

  const newLead = {
    fullName: `${MARK} Trần Thị Đầu Mối ${stamp}`,
    company: `${MARK} Công ty Kiểm Thử ${stamp}`,
    email: `kt.lead.${stamp}@kiemthu.vn`,
    phone: '0901234567',
    jobTitle: 'Giám đốc Công nghệ',
    sourceChannel: 'WEBSITE',
    demand: 'Cần phần mềm quản lý tài sản',
    companySize: '51 - 200',
    region: 'TP. Hồ Chí Minh',
    estimatedBudget: 450000000,
  };
  const cl = await H.post('/api/crm/leads', newLead, { token: admin.token });
  R.check(cl.status === 201, 'POST /crm/leads', `HTTP ${cl.status} ${JSON.stringify(cl.data).slice(0, 200)}`);
  const leadId = cl.status === 201 ? (cl.data.id || cl.data._id) : null;
  if (leadId) made.leads.push(leadId);

  if (leadId) {
    const ld = await db.collection('crmLeads').findOne({ _id: oid(leadId) });
    R.check(/^LD-\d{4}-\d{3}$/.test(ld.code || ''), 'Mã đầu mối theo khuôn LD-YYYY-NNN', ld.code);
    R.check(ld.status === 'NEW', 'Đầu mối mới ở trạng thái NEW', ld.status);
    R.check(ld.deletedAt === null, 'Đầu mối mới có deletedAt = null (dùng cho xoá mềm)');

    const upd = await H.put(`/api/crm/leads/${leadId}`, { status: 'CONTACTED', demand: 'Đã gọi lần 1' }, { token: admin.token });
    R.check(upd.status === 200, 'PUT /crm/leads/:id', `HTTP ${upd.status}`);
    const ld2 = await db.collection('crmLeads').findOne({ _id: oid(leadId) });
    R.check(ld2.status === 'CONTACTED', 'Cập nhật trạng thái ghi được xuống database', ld2.status);
  }

  const noName = await H.post('/api/crm/leads', { company: 'thiếu tên' }, { token: admin.token });
  R.check(noName.status === 400, 'Tạo đầu mối thiếu họ tên -> 400', `nhận HTTP ${noName.status}`);
  const badId = await H.put('/api/crm/leads/khong-hop-le', { status: 'NEW' }, { token: admin.token });
  R.check(badId.status === 400, 'Sửa đầu mối với id sai định dạng -> 400', `nhận HTTP ${badId.status}`);

  // =========================================================================
  R.group('4.2 Chuyển đổi đầu mối thành khách hàng + thương vụ');
  // =========================================================================
  if (leadId) {
    const accBefore = await db.collection('crmCustomers').countDocuments();
    const dealBefore = await db.collection('crmDeals').countDocuments();
    const conv = await H.post(`/api/crm/leads/${leadId}/convert`, {}, { token: admin.token });
    R.check([200, 201].includes(conv.status), 'POST /crm/leads/:id/convert',
      `HTTP ${conv.status} ${JSON.stringify(conv.data).slice(0, 220)}`);

    if ([200, 201].includes(conv.status)) {
      const accAfter = await db.collection('crmCustomers').countDocuments();
      const dealAfter = await db.collection('crmDeals').countDocuments();
      R.check(accAfter === accBefore + 1, 'Chuyển đổi sinh đúng 1 khách hàng mới',
        `${accBefore} -> ${accAfter}`);
      R.check(dealAfter === dealBefore + 1, 'Chuyển đổi sinh đúng 1 thương vụ mới',
        `${dealBefore} -> ${dealAfter}`);
      const ld3 = await db.collection('crmLeads').findOne({ _id: oid(leadId) });
      R.check(ld3.status === 'CONVERTED', 'Đầu mối chuyển sang trạng thái CONVERTED', ld3.status);

      const newAcc = await db.collection('crmCustomers').findOne({ companyName: newLead.company });
      if (newAcc) made.accounts.push(String(newAcc._id));
      const newDeal = await db.collection('crmDeals').findOne({ accountId: newAcc ? newAcc._id : null }, { sort: { createdAt: -1 } });
      if (newDeal) made.deals.push(String(newDeal._id));
      R.check(!!newAcc && !!newDeal, 'Khách hàng và thương vụ mới gắn với nhau');
      R.check(!!newDeal && newDeal.stageCode === 'CO_NHU_CAU',
        'Thương vụ mới bắt đầu ở giai đoạn đầu tiên (CO_NHU_CAU)', newDeal ? newDeal.stageCode : '');

      const again = await H.post(`/api/crm/leads/${leadId}/convert`, {}, { token: admin.token });
      R.check(again.status === 400, 'Chuyển đổi lần hai -> 400 (không nhân đôi khách hàng)',
        `nhận HTTP ${again.status}`);
    }
  } else R.skipped('Chuyển đổi đầu mối', 'không tạo được đầu mối kiểm thử');

  const convGhost = await H.post('/api/crm/leads/0123456789abcdef01234567/convert', {}, { token: admin.token });
  R.check(convGhost.status === 404, 'Chuyển đổi đầu mối không tồn tại -> 404', `nhận HTTP ${convGhost.status}`);

  // =========================================================================
  R.group('4.3 Quy tắc phân bổ đầu mối (lead rules)');
  // =========================================================================
  const rulesDb = await db.collection('crmLeadRules').find({}).toArray();
  R.check(rulesDb.length > 0, 'Có quy tắc phân bổ trong database', `${rulesDb.length} quy tắc`);
  const weighted = rulesDb.filter((r) => (r.memberAllocations || []).some((m) => Number(m.allocationUnit) > 1));
  R.check(weighted.length > 0, 'Có quy tắc dùng trọng số allocationUnit khác nhau',
    `${weighted.length}/${rulesDb.length} quy tắc có trọng số > 1`);

  const ruleBody = {
    name: `${MARK} Quy tắc kiểm thử ${stamp}`,
    criteriaType: 'REGION',
    criteriaValue: `vung-kiem-thu-${stamp}`,
    priority: 99,
    isActive: true,
    memberAllocations: [{ userId: sales.id, fullName: sales.fullName, allocationUnit: 2 }],
  };
  const cr = await H.post('/api/crm/lead-rules', ruleBody, { token: admin.token });
  R.check([200, 201].includes(cr.status), 'POST /crm/lead-rules', `HTTP ${cr.status} ${JSON.stringify(cr.data).slice(0, 180)}`);
  const ruleId = [200, 201].includes(cr.status) ? (cr.data.id || cr.data._id) : null;
  if (ruleId) {
    const ur = await H.put(`/api/crm/lead-rules/${ruleId}`, { priority: 50, isActive: false }, { token: admin.token });
    R.check(ur.status === 200, 'PUT /crm/lead-rules/:id', `HTTP ${ur.status}`);
    const dr = await H.del(`/api/crm/lead-rules/${ruleId}`, { token: admin.token });
    R.check([200, 204].includes(dr.status), 'DELETE /crm/lead-rules/:id', `HTTP ${dr.status}`);
  }

  // =========================================================================
  R.group('4.4 Thương vụ — danh sách, giai đoạn, phạm vi xem');
  // =========================================================================
  const pipes = await H.get('/api/crm/pipelines', { token: admin.token });
  R.check(pipes.status === 200, 'GET /crm/pipelines', `HTTP ${pipes.status}`);
  const pipeList = Array.isArray(pipes.data) ? pipes.data : [];
  R.check(pipeList.length >= 1, 'Có ít nhất 1 quy trình bán hàng', `${pipeList.length} quy trình`);
  const stage7 = pipeList[0] && (pipeList[0].stages || []).map((s) => s.code);
  R.check(Array.isArray(stage7) && STAGES.every((s) => stage7.includes(s)),
    'Quy trình có đủ 7 giai đoạn theo đặc tả', Array.isArray(stage7) ? stage7.join(' > ') : '');

  const dealsAdmin = await H.get('/api/crm/deals', { token: admin.token });
  R.check(dealsAdmin.status === 200, 'GET /crm/deals (quản lý)', `HTTP ${dealsAdmin.status}`);
  const adminDeals = rows(dealsAdmin, 'deals');
  R.check(adminDeals.length > 0, 'Quản lý thấy danh sách thương vụ', `${adminDeals.length} thương vụ`);
  R.soft(!!(dealsAdmin.data || {}).pagination, 'GET /crm/deals có phân trang',
    `routes/crm.js dòng 601 gọi find(filter).toArray() không giới hạn — trả thẳng ${adminDeals.length} thương vụ (${(dealsAdmin.bytes / 1024).toFixed(0)} KB) mỗi lần mở bảng Kanban`);

  const dealsSales = await H.get('/api/crm/deals', { token: sales.token });
  R.check(dealsSales.status === 200, 'GET /crm/deals (nhân viên kinh doanh)', `HTTP ${dealsSales.status}`);
  const salesDeals = rows(dealsSales, 'deals');
  const notMine = salesDeals.filter((d) => {
    const own = String(d.ownerId || (d.owner && d.owner.id) || '');
    const isCollab = (d.collaborators || []).some((c) => String(c.userId) === String(sales.id));
    return own !== String(sales.id) && !isCollab;
  });
  R.check(notMine.length === 0,
    'FR-03.1 — nhân viên chỉ thấy thương vụ của mình hoặc được mời cộng tác',
    `lọt ${notMine.length}/${salesDeals.length} thương vụ không phải của họ: ${notMine.slice(0, 3).map((d) => d.code || d.title).join(', ')}`);
  R.check(salesDeals.length < adminDeals.length, 'Nhân viên thấy ít thương vụ hơn quản lý',
    `${salesDeals.length} so với ${adminDeals.length}`);

  const myDeal = await db.collection('crmDeals').findOne({ ownerId: oid(sales.id), deletedAt: null });
  const otherDeal = await db.collection('crmDeals').findOne({
    ownerId: { $nin: [oid(sales.id)] }, deletedAt: null, collaborators: { $not: { $elemMatch: { userId: String(sales.id) } } },
  });

  if (myDeal) {
    const d1 = await H.get(`/api/crm/deals/${myDeal._id}`, { token: sales.token });
    R.check(d1.status === 200, 'Nhân viên mở được thương vụ của mình', `HTTP ${d1.status}`);
    R.check(d1.status === 200 && d1.data.deal && Array.isArray(d1.data.activities),
      'Chi tiết thương vụ kèm hoạt động, bình luận, từ điển cấu hình');
  } else R.skipped('Thương vụ của nhân viên', 'nhân viên này không sở hữu thương vụ nào');

  if (otherDeal) {
    const d2 = await H.get(`/api/crm/deals/${otherDeal._id}`, { token: sales.token });
    R.check(d2.status === 403, 'Mở thương vụ của người khác -> 403', `nhận HTTP ${d2.status}`);
    const s2 = await H.patch(`/api/crm/deals/${otherDeal._id}/stage`, { stageCode: 'DEMO' }, { token: sales.token });
    R.check(s2.status === 403, 'Chuyển giai đoạn thương vụ của người khác -> 403', `nhận HTTP ${s2.status}`);
  } else R.skipped('Chặn thương vụ của người khác', 'không tìm được thương vụ ngoài phạm vi');

  const partial = await db.collection('crmDeals').findOne({ collaborators: { $elemMatch: { visibilityScope: 'PARTIAL' } } });
  if (partial) {
    const col = (partial.collaborators || []).find((c) => c.visibilityScope === 'PARTIAL');
    const colTok = H.tokenFor(col.userId);
    const dp = await H.get(`/api/crm/deals/${partial._id}`, { token: colTok });
    R.check(dp.status === 200, 'Cộng tác viên quyền PARTIAL mở được thương vụ', `HTTP ${dp.status}`);
    if (dp.status === 200) {
      const prods = (dp.data.deal || {}).products || [];
      const leaked = prods.filter((p) => p.unitPrice !== null && p.unitPrice !== undefined);
      R.check(dp.data.access && dp.data.access.isPartialView === true,
        'Phản hồi báo rõ đang ở chế độ xem một phần');
      R.check(leaked.length === 0, 'Quyền PARTIAL bị che giá sản phẩm / giá báo',
        `còn lộ ${leaked.length} dòng giá`);
    }
  } else R.skipped('Cộng tác viên quyền PARTIAL', 'không có thương vụ nào có cộng tác viên PARTIAL');

  // =========================================================================
  R.group('4.5 Thương vụ — tạo, chuyển giai đoạn, cộng tác, hoạt động');
  // =========================================================================
  const anyAcc = await db.collection('crmCustomers').findOne({});
  const cd = await H.post('/api/crm/deals', {
    title: `${MARK} Thương vụ kiểm thử ${stamp}`,
    accountId: String(anyAcc._id),
    expectedValue: 780000000,
    demand: 'Triển khai trọn bộ',
    region: 'TP. Hồ Chí Minh',
  }, { token: admin.token });
  R.check(cd.status === 201, 'POST /crm/deals', `HTTP ${cd.status} ${JSON.stringify(cd.data).slice(0, 200)}`);
  const dealId = cd.status === 201 ? (cd.data.id || cd.data._id) : null;
  if (dealId) made.deals.push(dealId);

  if (dealId) {
    const dd = await db.collection('crmDeals').findOne({ _id: oid(dealId) });
    R.check(/^TV-\d{4}-\d{3}$/.test(dd.code || ''), 'Mã thương vụ theo khuôn TV-YYYY-NNN', dd.code);

    const moved = [];
    for (const st of STAGES) {
      const r = await H.patch(`/api/crm/deals/${dealId}/stage`, { stageCode: st }, { token: admin.token });
      const after = await db.collection('crmDeals').findOne({ _id: oid(dealId) });
      moved.push([st, r.status, after.stageCode, after.probability, after.status]);
    }
    const allOk = moved.every((m) => m[1] === 200 && m[2] === m[0]);
    R.check(allOk, 'Chuyển qua đủ 7 giai đoạn đều thành công',
      moved.filter((m) => m[1] !== 200 || m[2] !== m[0]).map((m) => `${m[0]}->HTTP${m[1]}/${m[2]}`).join(', '));
    const last = moved[moved.length - 1];
    R.check(last[4] === 'WON', 'Vào giai đoạn THANH_TOAN thì thương vụ tự chuyển WON', `status=${last[4]}`);
    R.info('Xác suất thắng theo từng giai đoạn:');
    table(['Giai đoạn', 'HTTP', 'Xác suất %', 'Trạng thái'], moved.map((m) => [m[0], m[1], m[3], m[4]]));

    const badStage = await H.patch(`/api/crm/deals/${dealId}/stage`, { stageCode: 'GIAI_DOAN_LA' }, { token: admin.token });
    R.check(badStage.status === 400, 'Chuyển sang giai đoạn không tồn tại -> 400', `nhận HTTP ${badStage.status}`);

    const addCol = await H.post(`/api/crm/deals/${dealId}/collaborators`,
      { userId: sales2 ? sales2.id : sales.id, collaborationRole: 'Giải pháp', visibilityScope: 'FULL' }, { token: admin.token });
    R.check(addCol.status === 200, 'POST /crm/deals/:id/collaborators mời cộng tác',
      `HTTP ${addCol.status} ${JSON.stringify(addCol.data).slice(0, 160)}`);
    if (addCol.status === 200 && sales2) {
      const seen = await H.get('/api/crm/deals', { token: sales2.token });
      R.check(rows(seen, 'deals').some((d) => String(d.id || d._id) === String(dealId)),
        'Cộng tác viên vừa được mời đã thấy thương vụ trong danh sách của mình');
      const delCol = await H.del(`/api/crm/deals/${dealId}/collaborators/${sales2.id}`, { token: admin.token });
      R.check([200, 204].includes(delCol.status), 'DELETE cộng tác viên', `HTTP ${delCol.status}`);
      const gone = await H.get(`/api/crm/deals/${dealId}`, { token: sales2.token });
      R.check(gone.status === 403, 'Sau khi bị xoá khỏi cộng tác thì không xem được nữa -> 403',
        `nhận HTTP ${gone.status}`);
    }

    const colByOther = sales2 ? await H.post(`/api/crm/deals/${dealId}/collaborators`, { userId: sales.id }, { token: sales2.token }) : null;
    if (colByOther) {
      R.check(colByOther.status === 403, 'Người ngoài KHÔNG được tự mời cộng tác vào thương vụ -> 403',
        `nhận HTTP ${colByOther.status}`);
    }

    const act = await H.post(`/api/crm/deals/${dealId}/activities`, {
      activityType: 'CALL', title: `${MARK} Gọi khách lần 1`, summary: 'Khách quan tâm bản Enterprise',
      occurredAt: new Date().toISOString(),
    }, { token: admin.token });
    R.check([200, 201].includes(act.status), 'POST /crm/deals/:id/activities ghi nhận hoạt động',
      `HTTP ${act.status} ${JSON.stringify(act.data).slice(0, 160)}`);
    const actId = [200, 201].includes(act.status) ? (act.data.id || act.data._id) : null;

    if (actId) {
      const sig = await H.post(`/api/crm/deals/${dealId}/activities/${actId}/signal`, {
        signalType: 'PAIN_POINT', content: 'Chi phí cấp phép tăng theo đầu người',
      }, { token: admin.token });
      R.check([200, 201].includes(sig.status), 'POST .../signal gắn tín hiệu Base Signal vào hoạt động',
        `HTTP ${sig.status} ${JSON.stringify(sig.data).slice(0, 160)}`);
      const actDb = await db.collection('crmDealActivities').findOne({ _id: oid(actId) });
      R.check(actDb && Array.isArray(actDb.signals) && actDb.signals.length > 0,
        'Tín hiệu được lưu vào mảng signals của hoạt động',
        actDb ? `${(actDb.signals || []).length} tín hiệu` : 'không thấy');
    }

    const cmt = await H.post(`/api/crm/deals/${dealId}/comments`, { body: `${MARK} Ghi chú nội bộ ${stamp}` }, { token: admin.token });
    R.check([200, 201].includes(cmt.status), 'POST /crm/deals/:id/comments', `HTTP ${cmt.status}`);

    const putDeal = await H.put(`/api/crm/deals/${dealId}`, { expectedValue: 900000000, demand: 'Mở rộng thêm 50 chỗ' }, { token: admin.token });
    R.check(putDeal.status === 200, 'PUT /crm/deals/:id', `HTTP ${putDeal.status}`);
  }

  const noTitle = await H.post('/api/crm/deals', { accountId: String(anyAcc._id) }, { token: admin.token });
  R.check(noTitle.status === 400, 'Tạo thương vụ thiếu tên -> 400', `nhận HTTP ${noTitle.status}`);

  // =========================================================================
  R.group('4.6 Khách hàng & người liên hệ');
  // =========================================================================
  const accs = await H.get('/api/crm/accounts', { token: admin.token });
  R.check(accs.status === 200, 'GET /crm/accounts', `HTTP ${accs.status}`);
  const accRows = rows(accs, 'accounts');
  R.check(accRows.length > 0, 'Danh sách khách hàng có dữ liệu', `${accRows.length} khách hàng`);

  const accDetail = await H.get(`/api/crm/accounts/${anyAcc._id}`, { token: admin.token });
  R.check(accDetail.status === 200, 'GET /crm/accounts/:id', `HTTP ${accDetail.status}`);
  if (accDetail.status === 200) {
    const d = accDetail.data || {};
    R.check(JSON.stringify(d).length > 200, 'Chi tiết khách hàng có nội dung', `${JSON.stringify(d).length} byte`);
  }

  const ca = await H.post('/api/crm/accounts', {
    companyName: `${MARK} Tập đoàn Kiểm Thử ${stamp}`,
    contactName: 'Nguyễn Văn Quyết',
    email: `kt.acc.${stamp}@kiemthu.vn`,
    phone: '0912345678',
    industry: 'Sản xuất',
  }, { token: admin.token });
  R.check(ca.status === 201, 'POST /crm/accounts', `HTTP ${ca.status} ${JSON.stringify(ca.data).slice(0, 180)}`);
  const accId = ca.status === 201 ? (ca.data.id || ca.data._id) : null;
  if (accId) {
    made.accounts.push(accId);
    const tree = await H.put(`/api/crm/accounts/${accId}/decision-tree`, {
      decisionTree: [{ id: 'n1', name: 'Nguyễn Văn Quyết', role: 'PRIMARY_DECISION_MAKER', children: [] }],
    }, { token: admin.token });
    R.check([200, 201].includes(tree.status), 'PUT /crm/accounts/:id/decision-tree (sơ đồ ra quyết định)',
      `HTTP ${tree.status} ${JSON.stringify(tree.data).slice(0, 160)}`);
    const enrich = await H.post(`/api/crm/accounts/${accId}/enrich`, {}, { token: admin.token });
    R.check([200, 201].includes(enrich.status), 'POST /crm/accounts/:id/enrich (làm giàu thông tin)',
      `HTTP ${enrich.status}`);

    const cc = await H.post('/api/crm/contacts', {
      accountId: accId, fullName: `${MARK} Lê Thị Liên Hệ ${stamp}`,
      titleOrRole: 'Trưởng phòng IT', decisionRole: 'TECHNICAL_EVALUATOR',
      email: `kt.ct.${stamp}@kiemthu.vn`, phone: '0987654321',
    }, { token: admin.token });
    R.check(cc.status === 201, 'POST /crm/contacts', `HTTP ${cc.status} ${JSON.stringify(cc.data).slice(0, 160)}`);
    const ctId = cc.status === 201 ? (cc.data.id || cc.data._id) : null;
    if (ctId) {
      made.contacts.push(ctId);
      const byAcc = await H.get(`/api/crm/contacts?accountId=${accId}`, { token: admin.token });
      R.check(byAcc.status === 200 && rows(byAcc, 'contacts').some((x) => String(x.id || x._id) === String(ctId)),
        'GET /crm/contacts?accountId= lọc đúng theo khách hàng');
      const dc = await H.del(`/api/crm/contacts/${ctId}`, { token: admin.token });
      R.check([200, 204].includes(dc.status), 'DELETE /crm/contacts/:id', `HTTP ${dc.status}`);
    }
  }

  const noCompany = await H.post('/api/crm/accounts', { contactName: 'thiếu tên công ty' }, { token: admin.token });
  R.check(noCompany.status === 400, 'Tạo khách hàng thiếu tên tổ chức -> 400', `nhận HTTP ${noCompany.status}`);

  // =========================================================================
  R.group('4.7 Sản phẩm, đào tạo, phản hồi');
  // =========================================================================
  const prods = await H.get('/api/crm/products', { token: admin.token });
  R.check(prods.status === 200, 'GET /crm/products', `HTTP ${prods.status}`);
  const prodRows = rows(prods, 'products');
  R.check(prodRows.length >= 10, 'Danh mục sản phẩm đủ phong phú', `${prodRows.length} sản phẩm`);

  const cp = await H.post('/api/crm/products', {
    name: `${MARK} Gói kiểm thử ${stamp}`, category: 'Phần mềm B2B', basePrice: 120000000,
    description: 'Sản phẩm do bộ kiểm thử tạo', story: 'Dùng để kiểm tra API',
  }, { token: admin.token });
  R.check([200, 201].includes(cp.status), 'POST /crm/products', `HTTP ${cp.status} ${JSON.stringify(cp.data).slice(0, 160)}`);
  const prodId = [200, 201].includes(cp.status) ? (cp.data.id || cp.data._id) : null;
  if (prodId) {
    made.products.push(prodId);
    const up = await H.put(`/api/crm/products/${prodId}`, { basePrice: 150000000 }, { token: admin.token });
    R.check(up.status === 200, 'PUT /crm/products/:id', `HTTP ${up.status}`);
    const tr = await H.post(`/api/crm/products/${prodId}/trainings`, {
      title: `${MARK} Buổi đào tạo ${stamp}`, content: 'Hướng dẫn demo sản phẩm', trainer: admin.fullName,
    }, { token: admin.token });
    R.check([200, 201].includes(tr.status), 'POST /crm/products/:id/trainings', `HTTP ${tr.status}`);
    const fb = await H.post(`/api/crm/products/${prodId}/feedbacks`, {
      content: 'Khách muốn thêm báo cáo động', rating: 4, authorName: admin.fullName,
    }, { token: admin.token });
    R.check([200, 201].includes(fb.status), 'POST /crm/products/:id/feedbacks', `HTTP ${fb.status}`);
  }

  // =========================================================================
  R.group('4.8 Báo cáo phân tích & báo cáo đã lưu');
  // =========================================================================
  const rep = await H.get('/api/crm/reports/analytics', { token: admin.token });
  R.check(rep.status === 200, 'GET /crm/reports/analytics', `HTTP ${rep.status}`);
  if (rep.status === 200) {
    const d = rep.data || {};
    const keys = Object.keys(d);
    R.check(keys.length >= 3, 'Báo cáo trả nhiều khối số liệu', keys.join(', ').slice(0, 200));
    const numbers = JSON.stringify(d).match(/\d+/g) || [];
    R.check(numbers.length > 20, 'Báo cáo có số liệu thật (không rỗng)', `${numbers.length} con số`);
    R.info(`Kích thước phản hồi báo cáo: ${(rep.bytes / 1024).toFixed(1)} KB trong ${rep.ms.toFixed(0)}ms`);
  }

  const repSales = await H.get('/api/crm/reports/analytics', { token: sales.token });
  R.check(repSales.status === 200, 'Nhân viên cũng xem được báo cáo (phạm vi của họ)', `HTTP ${repSales.status}`);
  R.soft(repSales.bytes <= rep.bytes, 'Báo cáo của nhân viên không lớn hơn báo cáo của quản lý',
    `nhân viên ${repSales.bytes} byte so với quản lý ${rep.bytes} byte — nếu bằng nhau thì báo cáo không lọc theo phạm vi dữ liệu`);

  const sr = await H.post('/api/crm/reports/saved', {
    name: `${MARK} Báo cáo kiểm thử ${stamp}`, type: 'PIPELINE', filters: { status: 'OPEN' },
  }, { token: admin.token });
  R.check([200, 201].includes(sr.status), 'POST /crm/reports/saved', `HTTP ${sr.status} ${JSON.stringify(sr.data).slice(0, 160)}`);
  const srId = [200, 201].includes(sr.status) ? (sr.data.id || sr.data._id) : null;
  if (srId) {
    const dsr = await H.del(`/api/crm/reports/saved/${srId}`, { token: admin.token });
    R.check([200, 204].includes(dsr.status), 'DELETE /crm/reports/saved/:id', `HTTP ${dsr.status}`);
  }

  // =========================================================================
  R.group('4.9 Cấu hình CRM (8 danh mục từ điển)');
  // =========================================================================
  const CATS = ['competitors', 'painPoints', 'valuePropositions', 'icpProfiles',
    'contactSegments', 'accountSegments', 'emailTemplates', 'entityFields'];
  const st = await H.get('/api/crm/settings', { token: admin.token });
  R.check(st.status === 200, 'GET /crm/settings', `HTTP ${st.status}`);
  const stData = st.data || {};
  const emptyCats = CATS.filter((c) => !Array.isArray(stData[c]) || stData[c].length === 0);
  R.soft(emptyCats.length === 0, 'Cả 8 danh mục cấu hình đều có dữ liệu mẫu',
    `còn rỗng: ${emptyCats.join(', ')}`);

  const addCat = await H.post('/api/crm/settings/competitors',
    { name: `${MARK} Đối thủ kiểm thử ${stamp}`, notes: 'Bản ghi kiểm thử' }, { token: admin.token });
  R.check(addCat.status === 201, 'POST /crm/settings/competitors', `HTTP ${addCat.status} ${JSON.stringify(addCat.data).slice(0, 160)}`);
  const itemId = addCat.status === 201 ? addCat.data.id : null;
  if (itemId) {
    const putCat = await H.put(`/api/crm/settings/competitors/${itemId}`, { notes: 'Đã sửa' }, { token: admin.token });
    R.check(putCat.status === 200, 'PUT /crm/settings/:category/:itemId', `HTTP ${putCat.status}`);
    const delCat = await H.del(`/api/crm/settings/competitors/${itemId}`, { token: admin.token });
    R.check([200, 204].includes(delCat.status), 'DELETE /crm/settings/:category/:itemId', `HTTP ${delCat.status}`);
    const after = await H.get('/api/crm/settings', { token: admin.token });
    R.check(!((after.data || {}).competitors || []).some((c) => c.id === itemId),
      'Mục cấu hình đã bị xoá khỏi danh sách');
  }

  const badCat = await H.post('/api/crm/settings/danh-muc-la', { name: 'x' }, { token: admin.token });
  R.check(badCat.status === 400, 'Thêm vào danh mục không hợp lệ -> 400', `nhận HTTP ${badCat.status}`);
  const noNameCat = await H.post('/api/crm/settings/competitors', {}, { token: admin.token });
  R.check(noNameCat.status === 400, 'Thêm mục cấu hình thiếu tên -> 400', `nhận HTTP ${noNameCat.status}`);

  // =========================================================================
  R.group('4.10 Xác thực phân hệ CRM');
  // =========================================================================
  const anon = await H.get('/api/crm/deals');
  R.check(anon.status === 401,
    'Gọi /crm/deals khi KHÔNG đăng nhập -> 401',
    `nhận HTTP ${anon.status} — routes/crm.js dòng 64: auth() rơi về tài khoản SUPER_ADMIN đầu tiên khi không có token, nên khách ẩn danh đọc được toàn bộ CRM với quyền quản lý`);
  const forged = await H.get('/api/crm/deals', { token: `dvs_token_${'0'.repeat(24)}_${Date.now()}` });
  R.soft(forged.status === 401, 'Token trỏ tới user không tồn tại -> 401',
    `nhận HTTP ${forged.status} — vẫn rơi về SUPER_ADMIN`);

  // =========================================================================
  // Dọn dẹp
  // =========================================================================
  for (const id of made.deals) await K.dropDeal(db, id);
  for (const id of made.products) await K.dropProduct(db, id);
  for (const [coll, ids] of [['crmLeads', made.leads], ['crmCustomers', made.accounts],
    ['crmContacts', made.contacts], ['crmSavedReports', made.reports]]) {
    for (const id of ids) { try { await db.collection(coll).deleteOne({ _id: oid(id) }); } catch (e) { /* bỏ qua */ } }
  }
  await K.sweep(db);

  return R;
};

if (require.main === module) {
  (async () => {
    const { connectMongo, closeMongo } = require('../db/mongo');
    const ready = await H.waitReady();
    if (!ready) { console.error(`Backend không phản hồi ở ${H.BASE}. Chạy "npm run dev" trước.`); process.exit(1); }
    const db = await connectMongo();
    const R = await module.exports(db, new Report('KIỂM THỬ 4 — CRM'));
    const s = R.summary();
    await closeMongo();
    process.exit(s.fail > 0 ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
