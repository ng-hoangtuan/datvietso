/**
 * KIỂM THỬ 3 — QUẢN LÝ TÀI SẢN: thiết bị, tài sản số, bàn giao, license, bảo hành
 *
 * Bộ này chạy TRỌN vòng đời chứ không chỉ gọi từng endpoint rời: tạo thiết bị →
 * bàn giao → nhân sự xác nhận → thu hồi → kiểm tra 4 bất biến của kho. Lý do:
 * lỗi tài sản hầu hết là lỗi trạng thái lệch nhau giữa hai collection, chỉ hiện
 * ra sau một chuỗi thao tác.
 *
 * Mọi bản ghi do kiểm thử tạo đều mang tiền tố [KT] và được dọn ở cuối file.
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

module.exports = async function run(db, R = new Report('API tài sản')) {
  const { actors, missing } = await F.build(db);
  if (missing.length) R.caution(`Thiếu tài khoản mẫu cho vai trò: ${missing.join(', ')}`);
  const A = actors;
  const admin = A.superAdmin;
  const stamp = Date.now().toString().slice(-7);
  const made = { physical: [], digital: [], assignments: [], requests: [], hardware: [] };

  // =========================================================================
  R.group('3.1 Thiết bị vật lý — đọc, lọc, phân trang');
  // =========================================================================
  const list = await H.get('/api/assets/physical?limit=50', { token: admin.token });
  R.check(list.status === 200, 'GET /assets/physical', `HTTP ${list.status}`);
  const page1 = list.data || {};
  R.check(Array.isArray(page1.data) && page1.data.length > 0, 'Danh sách thiết bị có dữ liệu',
    `nhận ${Array.isArray(page1.data) ? page1.data.length : typeof page1.data}`);
  R.check(page1.pagination && page1.pagination.total >= 100,
    'Kho thiết bị đủ lớn để kiểm thử (>= 100 máy)', `total=${page1.pagination && page1.pagination.total}`);
  R.check(page1.data.length <= 50, 'limit được tôn trọng', `nhận ${page1.data.length} dòng`);

  const over = await H.get('/api/assets/physical?limit=9999', { token: admin.token });
  R.check(over.status === 200 && (over.data.data || []).length <= 200,
    'limit quá lớn bị chặn ở 200 (không cho kéo cả kho)',
    `nhận ${over.status === 200 ? (over.data.data || []).length : `HTTP ${over.status}`}`);

  const p2 = await H.get('/api/assets/physical?limit=10&page=2', { token: admin.token });
  const ids1 = (page1.data || []).slice(0, 10).map((x) => x.id);
  const ids2 = ((p2.data || {}).data || []).map((x) => x.id);
  R.check(ids2.length > 0 && !ids2.some((i) => ids1.includes(i)),
    'Trang 2 không lặp lại bản ghi của trang 1');

  for (const st of ['available', 'assigned', 'maintenance', 'retired']) {
    const r = await H.get(`/api/assets/physical?status=${st}`, { token: admin.token });
    const rows = (r.data || {}).data || [];
    const wrong = rows.filter((x) => x.status !== st);
    R.check(r.status === 200 && wrong.length === 0, `Lọc theo trạng thái "${st}" trả đúng trạng thái`,
      `HTTP ${r.status}, lệch ${wrong.length} dòng`);
  }

  const cat = await H.get('/api/assets/physical?category=laptop', { token: admin.token });
  const catRows = (cat.data || {}).data || [];
  R.check(cat.status === 200 && catRows.length > 0 && catRows.every((x) => x.category === 'laptop'),
    'Lọc theo nhóm thiết bị laptop', `${catRows.length} dòng`);

  const sample = (page1.data || []).find((x) => x.assetCode) || page1.data[0];
  const bySearch = await H.get(`/api/assets/physical?search=${encodeURIComponent(sample.assetCode)}`, { token: admin.token });
  R.check(bySearch.status === 200 && ((bySearch.data || {}).data || []).some((x) => x.assetCode === sample.assetCode),
    'Tìm theo mã tài sản');

  const held = await db.collection('physicalAssets').findOne({ status: 'assigned', currentHolderId: { $ne: null } });
  if (held) {
    const byHolder = await H.get(`/api/assets/physical?holderId=${held.currentHolderId}`, { token: admin.token });
    const rows = (byHolder.data || {}).data || [];
    R.check(byHolder.status === 200 && rows.length > 0
      && rows.every((x) => String(x.currentHolderId) === String(held.currentHolderId)),
      'Lọc theo người đang giữ máy', `${rows.length} dòng`);
  } else R.skipped('Lọc theo người giữ', 'không có máy nào đang bàn giao');

  const detail = await H.get(`/api/assets/physical/${sample.id}`, { token: admin.token });
  R.check(detail.status === 200, 'GET /assets/physical/:id', `HTTP ${detail.status}`);
  R.check(detail.status === 200 && Array.isArray(detail.data.history),
    'Chi tiết thiết bị kèm lịch sử luân chuyển (kể cả phiếu đã thu hồi)');

  const bad1 = await H.get('/api/assets/physical/khong-phai-objectid', { token: admin.token });
  R.check([400, 404].includes(bad1.status), 'id sai định dạng -> 400/404 (không 500)', `nhận HTTP ${bad1.status}`);
  const bad2 = await H.get('/api/assets/physical/0123456789abcdef01234567', { token: admin.token });
  R.check(bad2.status === 404, 'Thiết bị không tồn tại -> 404', `nhận HTTP ${bad2.status}`);

  // =========================================================================
  R.group('3.2 Thiết bị vật lý — tạo, sửa, xoá, chặn theo vai trò');
  // =========================================================================
  const newAsset = {
    assetCode: `KT-MAY-${stamp}`,
    name: `${MARK} Laptop kiểm thử ${stamp}`,
    serialNumber: `KTSN${stamp}`,
    category: 'laptop',
    brand: 'Dell',
    model: 'Latitude 5440',
    condition: 'new',
    purchaseDate: new Date().toISOString(),
    cost: 25000000,
    note: 'Bản ghi do bộ kiểm thử tạo',
  };
  const create = await H.post('/api/assets/physical', { ...newAsset, actorId: admin.id }, { token: admin.token });
  R.check(create.status === 201, 'POST /assets/physical tạo thiết bị',
    `HTTP ${create.status} ${JSON.stringify(create.data).slice(0, 200)}`);
  const assetId = create.status === 201 ? create.data.id : null;
  if (assetId) made.physical.push(assetId);

  if (assetId) {
    const inDb = await db.collection('physicalAssets').findOne({ _id: oid(assetId) });
    R.check(!!inDb && inDb.status === 'available', 'Thiết bị mới mặc định ở trạng thái available',
      inDb ? inDb.status : 'không thấy');
    R.check(!!inDb && !inDb.currentHolderId, 'Thiết bị mới chưa có người giữ');

    const dup = await H.post('/api/assets/physical', { ...newAsset, actorId: admin.id }, { token: admin.token });
    R.check([400, 409].includes(dup.status), 'Trùng mã tài sản / serial -> 400/409 (không 500)',
      `nhận HTTP ${dup.status} ${JSON.stringify(dup.data).slice(0, 160)}`);

    const upd = await H.put(`/api/assets/physical/${assetId}`,
      { name: `${MARK} Laptop đã sửa ${stamp}`, condition: 'good', actorId: admin.id }, { token: admin.token });
    R.check(upd.status === 200, 'PUT /assets/physical/:id', `HTTP ${upd.status} ${JSON.stringify(upd.data).slice(0, 160)}`);
  }

  const noField = await H.post('/api/assets/physical', { actorId: admin.id, name: 'thiếu mã' }, { token: admin.token });
  R.check(noField.status === 400, 'Thiếu assetCode / serial -> 400', `nhận HTTP ${noField.status}`);

  const byEmp = await H.post('/api/assets/physical', { ...newAsset, assetCode: `KT-X-${stamp}`, serialNumber: `KTX${stamp}`, actorId: A.employee.id }, { token: A.employee.token });
  R.check(byEmp.status === 403, 'Nhân viên thường KHÔNG được tạo thiết bị -> 403',
    `nhận HTTP ${byEmp.status} ${JSON.stringify(byEmp.data).slice(0, 140)}`);

  if (A.itLead) {
    const byItLead = await H.post('/api/assets/physical', { ...newAsset, assetCode: `KT-IT-${stamp}`, serialNumber: `KTIT${stamp}`, actorId: A.itLead.id }, { token: A.itLead.token });
    if (byItLead.status === 201) { made.physical.push(byItLead.data.id); R.ok('IT_LEAD tạo được thiết bị'); } else {
      R.caution('IT_LEAD KHÔNG tạo được thiết bị',
        `HTTP ${byItLead.status} — routes/assets.js dòng 97 đặt IT_ROLES = ['SUPER_ADMIN','ADMIN'], không có IT_LEAD / IT_MEMBER, nên trưởng nhóm IT bị chặn khỏi nghiệp vụ IT`);
    }
  } else R.skipped('IT_LEAD tạo thiết bị', 'không có tài khoản IT_LEAD');

  const noActor = await H.post('/api/assets/physical', { ...newAsset, assetCode: `KT-N-${stamp}`, serialNumber: `KTN${stamp}` });
  R.check([401, 403].includes(noActor.status), 'Tạo thiết bị khi chưa đăng nhập -> 401/403',
    `nhận HTTP ${noActor.status}`);

  // =========================================================================
  R.group('3.3 Tài sản số & kho key');
  // =========================================================================
  const dig = await H.get('/api/assets/digital?limit=50', { token: admin.token });
  R.check(dig.status === 200, 'GET /assets/digital', `HTTP ${dig.status}`);
  const digRows = (dig.data || {}).data || dig.data || [];
  R.check(Array.isArray(digRows) && digRows.length > 0, 'Danh sách tài sản số có dữ liệu',
    `nhận ${Array.isArray(digRows) ? digRows.length : typeof digRows}`);
  R.check(!String(dig.raw).match(/"ct"\s*:/) && !String(dig.raw).match(/"iv"\s*:/),
    'Danh sách tài sản số KHÔNG trả về blob key đã mã hoá ra ngoài');

  const poolAsset = await db.collection('digitalAssets').findOne({ fulfillmentMethod: 'discrete_key_pool', 'keyPool.0': { $exists: true } });
  if (poolAsset) {
    const d1 = await H.get(`/api/assets/digital/${poolAsset._id}`, { token: admin.token });
    R.check(d1.status === 200, 'GET /assets/digital/:id', `HTTP ${d1.status}`);
    const keysOut = JSON.stringify(d1.data || {});
    R.check(!keysOut.includes('"ct":'), 'Chi tiết tài sản số che key thật (chỉ trả mã rút gọn)');

    const addKey = await H.post(`/api/assets/digital/${poolAsset._id}/keys`,
      { keys: [`KT-KEY-${stamp}-AAAA-BBBB`], actorId: admin.id }, { token: admin.token });
    R.check([200, 201].includes(addKey.status), 'POST /assets/digital/:id/keys nhập thêm key',
      `HTTP ${addKey.status} ${JSON.stringify(addKey.data).slice(0, 160)}`);
    if ([200, 201].includes(addKey.status)) {
      const after = await db.collection('digitalAssets').findOne({ _id: poolAsset._id });
      const added = (after.keyPool || []).find((k) => k.label && String(k.label).includes(stamp));
      const anyNew = (after.keyPool || []).length === (poolAsset.keyPool || []).length + 1;
      R.check(anyNew, 'Kho key tăng đúng 1 bản ghi',
        `${(poolAsset.keyPool || []).length} -> ${(after.keyPool || []).length}`);
      const raw = JSON.stringify(after.keyPool || []);
      R.check(!raw.includes(`KT-KEY-${stamp}`), 'Key mới được LƯU DẠNG MÃ HOÁ, không phải chữ thường');
      // Dọn lại kho key về đúng số lượng ban đầu
      if (anyNew) {
        const last = (after.keyPool || [])[(after.keyPool || []).length - 1];
        await db.collection('digitalAssets').updateOne({ _id: poolAsset._id }, { $pull: { keyPool: { keyId: last.keyId } } });
      }
      void added;
    }
  } else R.skipped('Kho key rời', 'không có tài sản số loại discrete_key_pool');

  const sharedAcc = await db.collection('digitalAssets').findOne({ fulfillmentMethod: { $ne: 'discrete_key_pool' } });
  if (sharedAcc) {
    const wrongAdd = await H.post(`/api/assets/digital/${sharedAcc._id}/keys`,
      { keys: ['KT-SAI-LOAI'], actorId: admin.id }, { token: admin.token });
    R.check(wrongAdd.status === 400, 'Nhập key vào tài sản KHÔNG phải kho key rời -> 400',
      `nhận HTTP ${wrongAdd.status}`);
  }

  const emptyKeys = poolAsset
    ? await H.post(`/api/assets/digital/${poolAsset._id}/keys`, { keys: [], actorId: admin.id }, { token: admin.token })
    : null;
  if (emptyKeys) R.check(emptyKeys.status === 400, 'Nhập danh sách key rỗng -> 400', `nhận HTTP ${emptyKeys.status}`);

  const poolSum = await H.get('/api/assets/pool-summary', { token: admin.token });
  R.check(poolSum.status === 200, 'GET /assets/pool-summary', `HTTP ${poolSum.status}`);
  const poolKeys = await H.get('/api/assets/pool-keys', { token: admin.token });
  R.check(poolKeys.status === 200, 'GET /assets/pool-keys', `HTTP ${poolKeys.status}`);
  R.check(!String(poolKeys.raw).match(/"ct"\s*:\s*"[0-9a-f]{20,}/),
    'Danh sách key trong pool không rò blob mã hoá');

  const stats = await H.get('/api/assets/stats', { token: admin.token });
  R.check(stats.status === 200, 'GET /assets/stats (thẻ tổng quan)', `HTTP ${stats.status}`);

  // =========================================================================
  R.group('3.4 Vòng đời bàn giao — cấp, xác nhận, thu hồi, bất biến kho');
  // =========================================================================
  const receiver = A.employee;
  if (assetId) {
    const asg = await H.post('/api/assignments/physical',
      { physicalAssetId: assetId, employeeId: receiver.id, note: `${MARK} bàn giao kiểm thử`, actorId: admin.id },
      { token: admin.token });
    R.check(asg.status === 201, 'POST /assignments/physical bàn giao máy',
      `HTTP ${asg.status} ${JSON.stringify(asg.data).slice(0, 200)}`);
    const asgId = asg.status === 201 ? asg.data.id : null;
    if (asgId) made.assignments.push(asgId);

    if (asgId) {
      const pa = await db.collection('physicalAssets').findOne({ _id: oid(assetId) });
      R.check(pa.status === 'assigned', 'Bất biến 1 — máy chuyển sang assigned', `nhận ${pa.status}`);
      R.check(String(pa.currentHolderId) === String(receiver.id),
        'Bất biến 2 — currentHolderId trỏ đúng người nhận');
      R.check(pa.currentHolderName === receiver.fullName,
        'Bất biến 3 — tên người giữ được chụp lại (không phải lookup lúc đọc)',
        `${pa.currentHolderName} / ${receiver.fullName}`);
      const openCount = await db.collection('assetAssignments').countDocuments({
        physicalAssetId: oid(assetId), status: { $in: ['active', 'pending_activation'] },
      });
      R.check(openCount === 1, 'Bất biến 4 — một máy chỉ có đúng 1 phiếu còn hiệu lực', `đang có ${openCount}`);

      const dupAsg = await H.post('/api/assignments/physical',
        { physicalAssetId: assetId, employeeId: A.employee2 ? A.employee2.id : receiver.id, actorId: admin.id },
        { token: admin.token });
      R.check([400, 409].includes(dupAsg.status), 'Bàn giao máy đã có người giữ -> 400/409 (khoá lạc quan)',
        `nhận HTTP ${dupAsg.status} ${JSON.stringify(dupAsg.data).slice(0, 160)}`);

      const inList = await H.get(`/api/assignments?employeeId=${receiver.id}&status=OPEN`, { token: admin.token });
      R.check(inList.status === 200 && (inList.data || []).some((x) => String(x.id) === String(asgId)),
        'Phiếu mới xuất hiện trong GET /assignments?status=OPEN');

      const byEmployee = await H.get(`/api/assets/by-employee/${receiver.id}`, { token: admin.token });
      R.check(byEmployee.status === 200, 'GET /assets/by-employee/:id (người này đang giữ gì)',
        `HTTP ${byEmployee.status}`);

      const otherConfirm = A.employee2
        ? await H.patch(`/api/assignments/${asgId}/confirm-activation`, { userId: A.employee2.id }, { token: A.employee2.token })
        : null;
      if (otherConfirm) {
        R.check([400, 403, 404].includes(otherConfirm.status),
          'Người khác KHÔNG xác nhận kích hoạt hộ được', `nhận HTTP ${otherConfirm.status}`);
      }

      const revoke = await H.post(`/api/assignments/${asgId}/revoke`,
        { reason: `${MARK} thu hồi kiểm thử`, conditionAfter: 'good', actorId: admin.id }, { token: admin.token });
      R.check(revoke.status === 200, 'POST /assignments/:id/revoke thu hồi',
        `HTTP ${revoke.status} ${JSON.stringify(revoke.data).slice(0, 200)}`);
      if (revoke.status === 200) {
        const pa2 = await db.collection('physicalAssets').findOne({ _id: oid(assetId) });
        R.check(pa2.status === 'available', 'Sau thu hồi máy quay lại available', `nhận ${pa2.status}`);
        R.check(!pa2.currentHolderId, 'Sau thu hồi không còn người giữ',
          pa2.currentHolderId ? String(pa2.currentHolderId) : '');
        const stillOpen = await db.collection('assetAssignments').countDocuments({
          physicalAssetId: oid(assetId), status: { $in: ['active', 'pending_activation'] },
        });
        R.check(stillOpen === 0, 'Sau thu hồi không còn phiếu nào hiệu lực', `còn ${stillOpen}`);
        const hist = await H.get(`/api/assets/physical/${assetId}`, { token: admin.token });
        R.check(((hist.data || {}).history || []).length >= 1,
          'Phiếu đã thu hồi vẫn nằm trong lịch sử máy (không bị xoá)');
      }

      const reRevoke = await H.post(`/api/assignments/${asgId}/revoke`, { reason: 'lặp lại', actorId: admin.id }, { token: admin.token });
      R.check([400, 404, 409].includes(reRevoke.status), 'Thu hồi hai lần -> 400/404/409 (không 500)',
        `nhận HTTP ${reRevoke.status}`);
    }
  } else R.skipped('Vòng đời bàn giao', 'không tạo được thiết bị kiểm thử');

  const bundleBad = await H.post('/api/assignments/handover-bundle', { employeeId: receiver.id, items: [], actorId: admin.id }, { token: admin.token });
  R.check([200, 201, 400].includes(bundleBad.status), 'handover-bundle với danh sách rỗng không gây 500',
    `nhận HTTP ${bundleBad.status}`);

  // =========================================================================
  R.group('3.5 Vòng đời yêu cầu bản quyền (license) — 5 bước, 5 trạng thái');
  // =========================================================================
  const customer = await db.collection('crmCustomers').findOne({});
  const keyAsset = await db.collection('digitalAssets').findOne({
    fulfillmentMethod: 'discrete_key_pool', keyPool: { $elemMatch: { status: 'Available' } },
  });
  const itMemberDoc = await db.collection('users').findOne({ role: { $in: ['IT_MEMBER', 'IT_LEAD'] }, status: 'ACTIVE' });

  if (customer && keyAsset && itMemberDoc) {
    const freeKey = (keyAsset.keyPool || []).find((k) => k.status === 'Available');
    const cr = await H.post('/api/assets/license-requests',
      { customerId: String(customer._id), digitalAssetId: String(keyAsset._id), requestType: 'NEW', note: `${MARK} yêu cầu kiểm thử`, actorId: admin.id },
      { token: admin.token });
    R.check(cr.status === 201, 'Bước 1 — POST /assets/license-requests',
      `HTTP ${cr.status} ${JSON.stringify(cr.data).slice(0, 200)}`);
    const reqId = cr.status === 201 ? (cr.data._id || cr.data.id) : null;
    if (reqId) made.requests.push(reqId);

    if (reqId) {
      const r0 = await db.collection('licenseRequests').findOne({ _id: oid(reqId) });
      R.check(r0.status === 'PENDING_ASSIGNMENT', 'Yêu cầu mới ở trạng thái PENDING_ASSIGNMENT', r0.status);
      R.check(/^REQ-\d{4}-\d{4}$/.test(r0.code || ''), 'Mã yêu cầu theo đúng khuôn REQ-YYYY-NNNN', r0.code);

      const asgMem = await H.post(`/api/assets/license-requests/${reqId}/assign-member`,
        { memberId: String(itMemberDoc._id), note: `${MARK} phân công`, actorId: admin.id }, { token: admin.token });
      R.check(asgMem.status === 200, 'Bước 2 — assign-member (IT Lead phân công)',
        `HTTP ${asgMem.status} ${JSON.stringify(asgMem.data).slice(0, 200)}`);
      const r1 = await db.collection('licenseRequests').findOne({ _id: oid(reqId) });
      R.check(r1.status === 'ASSIGNED_MEMBER', 'Trạng thái chuyển ASSIGNED_MEMBER', r1.status);
      R.check(String(r1.assignedMemberId) === String(itMemberDoc._id) && !!r1.assignedMemberName,
        'Người thực thi được ghi cả id và tên (snapshot)');

      const alloc = await H.post(`/api/assets/license-requests/${reqId}/allocate-key`,
        { digitalAssetId: String(keyAsset._id), keyId: String(freeKey.keyId), actorId: admin.id }, { token: admin.token });
      R.check(alloc.status === 200, 'Bước 3 — allocate-key (xuất key từ pool)',
        `HTTP ${alloc.status} ${JSON.stringify(alloc.data).slice(0, 200)}`);
      const r2 = await db.collection('licenseRequests').findOne({ _id: oid(reqId) });
      R.check(r2.status === 'KEY_ALLOCATED', 'Trạng thái chuyển KEY_ALLOCATED', r2.status);
      const ka = await db.collection('digitalAssets').findOne({ _id: keyAsset._id });
      const theKey = (ka.keyPool || []).find((k) => String(k.keyId) === String(freeKey.keyId));
      R.check(theKey && theKey.status !== 'Available', 'Key đã xuất không còn Available trong pool',
        theKey ? theKey.status : 'không thấy');

      const act = await H.post(`/api/assets/license-requests/${reqId}/activate`, { actorId: itMemberDoc._id }, { token: H.tokenFor(itMemberDoc._id) });
      R.check(act.status === 200, 'Bước 4 — activate (IT Member kích hoạt & đối soát)',
        `HTTP ${act.status} ${JSON.stringify(act.data).slice(0, 200)}`);
      const r3 = await db.collection('licenseRequests').findOne({ _id: oid(reqId) });
      R.check(r3.status === 'ACTIVE', 'Trạng thái chuyển ACTIVE', r3.status);

      const reveal = await H.post(`/api/assets/license-requests/${reqId}/reveal-key`, { actorId: admin.id }, { token: admin.token });
      R.check([200, 403].includes(reveal.status), 'Bước 5 — reveal-key trả 200 (hoặc 403 khi bật DEMO_MODE)',
        `HTTP ${reveal.status} ${JSON.stringify(reveal.data).slice(0, 160)}`);
      if (reveal.status === 200) {
        const logged = await db.collection('assetAuditLogs').countDocuments({
          action: { $in: ['VIEW_SECRET', 'REVEAL_KEY'] }, createdAt: { $gte: new Date(Date.now() - 120000) },
        });
        R.check(logged > 0, 'Mỗi lần xem key thật đều ghi nhật ký kiểm toán', `tìm thấy ${logged} bản ghi mới`);
      }

      const revealByEmp = await H.post(`/api/assets/license-requests/${reqId}/reveal-key`, { actorId: A.employee.id }, { token: A.employee.token });
      R.check(revealByEmp.status !== 200, 'Nhân viên thường KHÔNG xem được key thật',
        `nhận HTTP ${revealByEmp.status} — nếu 200 thì ai đăng nhập cũng giải mã được key bản quyền`);
      R.soft([401, 403].includes(revealByEmp.status), 'Chặn xem key trả đúng mã 401/403',
        `nhận HTTP ${revealByEmp.status}: ${JSON.stringify(revealByEmp.data).slice(0, 120)} — vẫn bị chặn nhưng trả 500 nên giao diện không hiện được lý do`);

      const ret = await H.post(`/api/assets/license-requests/${reqId}/return-key`,
        { reason: `${MARK} thu hồi`, actorId: admin.id }, { token: admin.token });
      R.check(ret.status === 200, 'Bước 6 — return-key (trả key về pool)',
        `HTTP ${ret.status} ${JSON.stringify(ret.data).slice(0, 200)}`);
      const r4 = await db.collection('licenseRequests').findOne({ _id: oid(reqId) });
      R.check(r4.status === 'RETURNED', 'Trạng thái chuyển RETURNED', r4.status);
      const ka2 = await db.collection('digitalAssets').findOne({ _id: keyAsset._id });
      const theKey2 = (ka2.keyPool || []).find((k) => String(k.keyId) === String(freeKey.keyId));
      R.check(theKey2 && theKey2.status === 'Available', 'Key quay về pool ở trạng thái Available',
        theKey2 ? theKey2.status : 'không thấy');
      R.check(theKey2 && !theKey2.assignedToMemberId && !theKey2.customerId,
        'Key trả về pool được xoá sạch thông tin người dùng cũ',
        theKey2 ? `member=${theKey2.assignedToMemberId} customer=${theKey2.customerId}` : '');
    }
  } else {
    R.skipped('Vòng đời license', `thiếu dữ liệu: khách=${!!customer} key=${!!keyAsset} IT=${!!itMemberDoc}`);
  }

  const badReq = await H.post('/api/assets/license-requests', { customerId: 'rac', actorId: admin.id }, { token: admin.token });
  R.check([400, 404].includes(badReq.status), 'Tạo yêu cầu với customerId rác -> 400/404',
    `nhận HTTP ${badReq.status} — services/poolLicense.js ném Error thường thay vì AssetError, nên lỗi nhập liệu bị trả thành 500`);

  const lrList = await H.get('/api/assets/license-requests?limit=50', { token: admin.token });
  R.check(lrList.status === 200, 'GET /assets/license-requests', `HTTP ${lrList.status}`);
  const lrRows = (lrList.data || {}).data || lrList.data || [];
  R.check((Array.isArray(lrRows) ? lrRows.length : 0) > 0, 'Danh sách yêu cầu license có dữ liệu');
  R.check(!String(lrList.raw).match(/"ct"\s*:\s*"[0-9a-f]{16,}/),
    'Danh sách yêu cầu không rò key đã mã hoá');

  const memberList = await H.get('/api/assets/license-helpers/members', { token: admin.token });
  R.check(memberList.status === 200, 'GET /assets/license-helpers/members', `HTTP ${memberList.status}`);
  const custList = await H.get('/api/assets/license-helpers/customers', { token: admin.token });
  R.check(custList.status === 200, 'GET /assets/license-helpers/customers', `HTTP ${custList.status}`);

  // =========================================================================
  R.group('3.6 Phần cứng & bảo hành');
  // =========================================================================
  const hw = await H.get('/api/assets/hardware?limit=50', { token: admin.token });
  R.check(hw.status === 200, 'GET /assets/hardware', `HTTP ${hw.status}`);
  const hwRows = (hw.data || {}).data || hw.data || [];
  R.check((Array.isArray(hwRows) ? hwRows.length : 0) > 0, 'Danh sách phần cứng có dữ liệu',
    `nhận ${Array.isArray(hwRows) ? hwRows.length : typeof hwRows}`);
  R.check(Array.isArray(hwRows) && hwRows.some((x) => 'canModify' in x || 'canEdit' in x),
    'Mỗi dòng phần cứng cho biết còn trong hạn sửa 3 ngày hay không',
    Array.isArray(hwRows) && hwRows[0] ? Object.keys(hwRows[0]).join(',').slice(0, 160) : '');

  const alerts = await H.get('/api/assets/hardware/alerts', { token: admin.token });
  R.check(alerts.status === 200, 'GET /assets/hardware/alerts (sắp hết bảo hành)', `HTTP ${alerts.status}`);
  const wsum = await H.get('/api/assets/warranty/summary', { token: admin.token });
  R.check(wsum.status === 200, 'GET /assets/warranty/summary', `HTTP ${wsum.status}`);
  if (wsum.status === 200) {
    const s = wsum.data || {};
    const nums = Object.values(s).filter((v) => typeof v === 'number');
    R.check(nums.some((v) => v > 0), 'Tổng quan bảo hành có số liệu khác 0', JSON.stringify(s).slice(0, 200));
  }

  // -------------------------------------------------------------------------
  // Trạng thái "đã đọc" của cảnh báo bảo hành.
  //
  // Cảnh báo bảo hành được tính ra từ ngày hết hạn, không phải bản ghi thông
  // báo, nên trước đây badge trên header không bao giờ giảm dù đã xem. Phần
  // này kiểm tra mốc đã đọc ghi trên users.warrantyReadIds hoạt động đúng.
  // Dùng tài khoản nhân viên để không làm bẩn trạng thái của quản trị viên.
  const wu = A.employee;
  await db.collection('users').updateOne({ _id: oid(wu.id) }, { $unset: { warrantyReadIds: '' } });

  const w0 = await H.get('/api/assets/warranty/summary', { token: wu.token });
  const d0 = w0.data || {};
  R.check(w0.status === 200 && typeof d0.unreadWarrantyCount === 'number',
    'Tổng quan bảo hành trả về số CHƯA đọc', `HTTP ${w0.status}, unread=${d0.unreadWarrantyCount}`);
  R.check(d0.unreadWarrantyCount === d0.totalWarrantyCount,
    'Chưa đọc gì thì số chưa đọc = tổng số cảnh báo',
    `${d0.unreadWarrantyCount} / ${d0.totalWarrantyCount}`);

  const firstAlert = (d0.hardwareAlerts || [])[0] || (d0.softwareAlerts || [])[0];
  if (firstAlert) {
    const one = await H.post('/api/assets/warranty/read', { ids: [firstAlert.id] }, { token: wu.token });
    R.check(one.status === 200 && one.data && one.data.unreadWarrantyCount === d0.unreadWarrantyCount - 1,
      'POST /assets/warranty/read 1 cảnh báo -> số chưa đọc giảm đúng 1',
      `${d0.unreadWarrantyCount} -> ${one.data && one.data.unreadWarrantyCount}`);

    const w1 = await H.get('/api/assets/warranty/summary', { token: wu.token });
    const all1 = [...((w1.data || {}).hardwareAlerts || []), ...((w1.data || {}).softwareAlerts || [])];
    const marked = all1.find((a) => String(a.id) === String(firstAlert.id));
    R.check(marked && marked.isRead === true, 'Cảnh báo vừa đọc mang cờ isRead = true',
      marked ? `isRead=${marked.isRead}` : 'không tìm lại được cảnh báo');
    R.check((w1.data || {}).totalWarrantyCount === d0.totalWarrantyCount,
      'Đánh dấu đã đọc KHÔNG làm mất cảnh báo khỏi danh sách',
      `${d0.totalWarrantyCount} -> ${(w1.data || {}).totalWarrantyCount}`);
  } else {
    R.caution('Không có cảnh báo bảo hành nào để thử đánh dấu đã đọc');
  }

  const wAll = await H.post('/api/assets/warranty/read', { all: true }, { token: wu.token });
  R.check(wAll.status === 200 && wAll.data && wAll.data.unreadWarrantyCount === 0,
    'POST /assets/warranty/read { all: true } -> không còn cảnh báo chưa đọc (nút "Đọc hết")',
    `HTTP ${wAll.status}, unread=${wAll.data && wAll.data.unreadWarrantyCount}`);

  const w2 = await H.get('/api/assets/warranty/summary', { token: wu.token });
  R.check((w2.data || {}).unreadWarrantyCount === 0, 'Tải lại tổng quan vẫn thấy đã đọc hết (mốc lưu trong DB)',
    `unread=${(w2.data || {}).unreadWarrantyCount}`);

  const wuDoc = await db.collection('users').findOne({ _id: oid(wu.id) }, { projection: { warrantyReadIds: 1 } });
  R.check(Array.isArray(wuDoc && wuDoc.warrantyReadIds)
    && wuDoc.warrantyReadIds.length === (w2.data || {}).totalWarrantyCount,
    '"Đọc hết" ghi THAY cả mảng nên không phình to theo thời gian',
    `${wuDoc && wuDoc.warrantyReadIds ? wuDoc.warrantyReadIds.length : 'null'} id / ${(w2.data || {}).totalWarrantyCount} cảnh báo`);

  const wBad = await H.post('/api/assets/warranty/read', {}, { token: wu.token });
  R.check(wBad.status === 400, 'POST /assets/warranty/read không có ids lẫn all -> 400', `HTTP ${wBad.status}`);

  const wAnon = await H.post('/api/assets/warranty/read', { all: true });
  R.check(wAnon.status === 401, 'POST /assets/warranty/read ẩn danh -> 401', `HTTP ${wAnon.status}`);

  await db.collection('users').updateOne({ _id: oid(wu.id) }, { $unset: { warrantyReadIds: '' } });

  const exp = await H.get('/api/assets/hardware/export', { token: admin.token });
  R.check(exp.status === 200, 'GET /assets/hardware/export', `HTTP ${exp.status}`);
  R.check(exp.status === 200 && exp.bytes > 200, 'Tệp xuất phần cứng có nội dung', `${exp.bytes} byte`);

  const hwNew = {
    name: `${MARK} Màn hình kiểm thử ${stamp}`,
    productCode: `KTHW${stamp}`,
    quantity: 2,
    warrantyPeriodMonths: 24,
    startDate: new Date().toISOString(),
    supplier: 'Dell Việt Nam',
    note: 'Bản ghi do bộ kiểm thử tạo',
    actorId: admin.id,
  };
  const hwCreate = await H.post('/api/assets/hardware', hwNew, { token: admin.token });
  R.check([200, 201].includes(hwCreate.status), 'POST /assets/hardware',
    `HTTP ${hwCreate.status} ${JSON.stringify(hwCreate.data).slice(0, 200)}`);
  const hwId = [200, 201].includes(hwCreate.status) ? (hwCreate.data.id || hwCreate.data._id) : null;
  if (hwId) {
    made.hardware.push(hwId);
    const hwDb = await db.collection('hardwareAssets').findOne({ _id: oid(hwId) });
    const wantEnd = new Date(hwNew.startDate);
    wantEnd.setMonth(wantEnd.getMonth() + 24);
    R.check(!!hwDb && hwDb.endDate && Math.abs(hwDb.endDate - wantEnd) < 86400000,
      'Ngày hết bảo hành được tự tính = ngày bắt đầu + số tháng',
      hwDb && hwDb.endDate ? `${hwDb.startDate.toISOString().slice(0, 10)} + ${hwDb.warrantyPeriodMonths} tháng -> ${hwDb.endDate.toISOString().slice(0, 10)}` : '');
    const hwUpd = await H.put(`/api/assets/hardware/${hwId}`, { name: hwNew.name, startDate: hwNew.startDate, warrantyPeriodMonths: 24, supplier: 'HP Việt Nam', actorId: admin.id }, { token: admin.token });
    R.check(hwUpd.status === 200, 'PUT /assets/hardware/:id trong hạn 3 ngày', `HTTP ${hwUpd.status}`);

    // Giả lập bản ghi tạo cách đây 10 ngày để kiểm cửa sổ sửa 3 ngày
    await db.collection('hardwareAssets').updateOne({ _id: oid(hwId) }, { $set: { createdAt: new Date(Date.now() - 10 * 86400000) } });
    const lateByEmp = await H.put(`/api/assets/hardware/${hwId}`, { name: hwNew.name, startDate: hwNew.startDate, warrantyPeriodMonths: 24, supplier: 'Asus', actorId: A.employee.id }, { token: A.employee.token });
    R.soft([400, 403].includes(lateByEmp.status), 'Quá 3 ngày thì người không phải admin không sửa được phần cứng',
      `nhận HTTP ${lateByEmp.status}`);
    const lateByAdmin = await H.put(`/api/assets/hardware/${hwId}`, { name: hwNew.name, startDate: hwNew.startDate, warrantyPeriodMonths: 24, supplier: 'Asus', actorId: admin.id }, { token: admin.token });
    R.check(lateByAdmin.status === 200, 'Admin vẫn sửa được phần cứng quá 3 ngày', `HTTP ${lateByAdmin.status}`);
  }

  const hwImport = await H.post('/api/assets/hardware/import', { rows: [], actorId: admin.id }, { token: admin.token });
  R.check([200, 201, 400].includes(hwImport.status), 'POST /assets/hardware/import danh sách rỗng không gây 500',
    `nhận HTTP ${hwImport.status}`);

  // =========================================================================
  R.group('3.7 Nhật ký kiểm toán');
  // =========================================================================
  const logs = await H.get('/api/assets/audit-logs?limit=50', { token: admin.token });
  R.check(logs.status === 200, 'GET /assets/audit-logs', `HTTP ${logs.status}`);
  const logRows = (logs.data || {}).data || logs.data || [];
  R.check((Array.isArray(logRows) ? logRows.length : 0) > 0, 'Nhật ký có dữ liệu');
  const recent = await db.collection('assetAuditLogs').countDocuments({ createdAt: { $gte: new Date(Date.now() - 300000) } });
  R.check(recent > 0, 'Thao tác của bộ kiểm thử đã được ghi nhật ký', `${recent} bản ghi trong 5 phút qua`);

  const actionStats = await db.collection('assetAuditLogs').aggregate([
    { $group: { _id: '$action', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 },
  ]).toArray();
  R.info('Nhóm hành động được ghi nhiều nhất:');
  table(['Hành động', 'Số bản ghi'], actionStats.map((x) => [x._id, x.n]));

  // =========================================================================
  // Dọn dẹp
  // =========================================================================
  // Yêu cầu bản quyền kéo theo thẻ Kanban + sự kiện lịch, phải xoá cả chùm
  for (const id of made.requests) await K.dropLicenseRequest(db, id);
  for (const id of made.assignments) {
    try { await db.collection('assetAssignments').deleteOne({ _id: oid(id) }); } catch (e) { /* bỏ qua */ }
  }
  for (const id of made.physical) {
    try { await db.collection('physicalAssets').deleteOne({ _id: oid(id) }); } catch (e) { /* bỏ qua */ }
  }
  for (const id of made.hardware) {
    try { await db.collection('hardwareAssets').deleteOne({ _id: oid(id) }); } catch (e) { /* bỏ qua */ }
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
    const R = await module.exports(db, new Report('KIỂM THỬ 3 — QUẢN LÝ TÀI SẢN'));
    const s = R.summary();
    await closeMongo();
    process.exit(s.fail > 0 ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
