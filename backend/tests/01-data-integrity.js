/**
 * KIỂM THỬ 1 — TOÀN VẸN DỮ LIỆU (đọc trực tiếp MongoDB, không qua API)
 *
 * Kiểm những bất biến mà validator $jsonSchema KHÔNG diễn đạt được: quan hệ
 * giữa các collection, snapshot có khớp bản gốc, số đếm cache có đúng, và dữ
 * liệu có phủ hết các nhánh nghiệp vụ để phần kiểm thử API sau có cái mà chạy.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { ObjectId } = require('mongodb');
const { Report, table } = require('./lib/report');

module.exports = async function run(db, R = new Report('Toàn vẹn dữ liệu')) {
  const C = (n) => db.collection(n);
  const S = (v) => (v == null ? null : String(v));

  // =========================================================================
  R.group('1.1 Khối lượng & độ phủ dữ liệu');
  // =========================================================================
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  const counts = {};
  for (const nm of names) counts[nm] = await C(nm).countDocuments();

  const REQUIRED_MIN = {
    users: 20, departments: 5, positions: 10, attendances: 500, leaveRequests: 30,
    physicalAssets: 50, digitalAssets: 10, assetAssignments: 100, assetMaintenances: 20,
    assetAuditLogs: 100, licenseRequests: 30, hardwareAssets: 30,
    conversations: 20, messages: 500,
    kanbanBoards: 3, kanbanCards: 50, calendarCategories: 4, calendarEvents: 50,
    crmCustomers: 20, crmContacts: 40, crmLeads: 50, crmDeals: 40,
    crmDealActivities: 100, crmDealComments: 20, crmActivities: 50,
    crmProducts: 10, crmProductTrainings: 20, crmProductFeedbacks: 10,
    crmLeadRules: 2, crmPipelines: 3, crmSavedReports: 2,
    permissions: 15, roles: 5, userPermissions: 5, departmentTags: 5,
  };
  const thin = [];
  for (const [nm, min] of Object.entries(REQUIRED_MIN)) {
    if ((counts[nm] || 0) < min) thin.push(`${nm}=${counts[nm] || 0} (<${min})`);
  }
  R.check(thin.length === 0, `Mọi collection đều đủ dữ liệu (${Object.keys(REQUIRED_MIN).length} collection)`,
    `Còn mỏng: ${thin.join(', ')}`);
  R.info(`Tổng ${Object.values(counts).reduce((a, b) => a + b, 0)} doc / ${names.length} collection`);

  // =========================================================================
  R.group('1.2 Nhân sự, phòng ban, phân quyền');
  // =========================================================================
  const users = await C('users').find({}).toArray();
  const depts = await C('departments').find({}).toArray();
  const positions = await C('positions').find({}).toArray();
  const deptIds = new Set(depts.map((d) => S(d._id)));
  const posIds = new Set(positions.map((p) => S(p._id)));
  const userIds = new Set(users.map((u) => S(u._id)));
  const internal = users.filter((u) => u.employee);

  R.check(
    internal.every((u) => deptIds.has(S(u.employee.departmentId))),
    'employee.departmentId đều trỏ tới phòng ban có thật',
    internal.filter((u) => !deptIds.has(S(u.employee.departmentId))).slice(0, 3).map((u) => u.username).join(', '),
  );
  R.check(
    internal.every((u) => posIds.has(S(u.employee.positionId))),
    'employee.positionId đều trỏ tới chức danh có thật',
  );
  const badSnap = internal.filter((u) => {
    const d = depts.find((x) => S(x._id) === S(u.employee.departmentId));
    return !d || !u.employee.department || u.employee.department.code !== d.code;
  });
  R.check(badSnap.length === 0, 'Snapshot employee.department khớp bản gốc departments',
    badSnap.slice(0, 3).map((u) => `${u.username}: ${JSON.stringify(u.employee.department)}`).join(' | '));

  const badMgr = internal.filter((u) => u.employee.directManagerId && !userIds.has(S(u.employee.directManagerId)));
  R.check(badMgr.length === 0, 'directManagerId đều là người có thật');
  const selfMgr = internal.filter((u) => S(u.employee.directManagerId) === S(u._id));
  R.check(selfMgr.length === 0, 'Không ai là quản lý trực tiếp của chính mình',
    selfMgr.map((u) => u.username).join(', '));

  // Cây phòng ban: ancestors phải là materialized path đúng
  const deptById = Object.fromEntries(depts.map((d) => [S(d._id), d]));
  const badTree = depts.filter((d) => {
    const expect = [];
    let cur = d.parentId ? deptById[S(d.parentId)] : null;
    const guard = new Set();
    while (cur && !guard.has(S(cur._id))) { expect.unshift(S(cur._id)); guard.add(S(cur._id)); cur = cur.parentId ? deptById[S(cur.parentId)] : null; }
    return JSON.stringify((d.ancestors || []).map(S)) !== JSON.stringify(expect);
  });
  R.check(badTree.length === 0, 'departments.ancestors khớp đúng đường dẫn cha',
    badTree.map((d) => d.code).join(', '));

  const dupUsername = await C('users').aggregate([
    { $match: { username: { $exists: true } } },
    { $group: { _id: '$username', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } },
  ]).toArray();
  R.check(dupUsername.length === 0, 'username không trùng', dupUsername.map((x) => x._id).join(', '));
  const dupCode = await C('users').aggregate([
    { $match: { 'employee.employeeCode': { $exists: true } } },
    { $group: { _id: '$employee.employeeCode', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } },
  ]).toArray();
  R.check(dupCode.length === 0, 'Mã nhân sự không trùng', dupCode.map((x) => x._id).join(', '));

  // 4 tài khoản nền tảng phải còn nguyên để tài liệu hướng dẫn đăng nhập không sai
  const base = await C('users').find({ 'employee.employeeCode': { $in: ['DVS-001', 'DVS-002', 'DVS-003', 'DVS-004'] } }).toArray();
  R.check(base.length === 4, 'Còn đủ 4 tài khoản nền tảng DVS-001..004', `chỉ thấy ${base.length}`);
  R.check(base.every((u) => u.status === 'ACTIVE'), 'Cả 4 tài khoản nền tảng đều ACTIVE');

  const perms = await C('userPermissions').find({}).toArray();
  const allPermCodes = new Set((await C('permissions').find({}).toArray()).map((p) => p.code));
  const badPerm = perms.filter((p) => (p.permissionCodes || []).some((c) => !allPermCodes.has(c)));
  R.check(badPerm.length === 0, 'userPermissions chỉ chứa mã quyền có trong danh mục',
    badPerm.slice(0, 2).map((p) => (p.permissionCodes || []).filter((c) => !allPermCodes.has(c)).join(',')).join(' | '));
  R.check(perms.every((p) => userIds.has(S(p.userId))), 'userPermissions.userId đều là người có thật');

  // Chấm công: unique (userId, date), đủ các trạng thái
  const attStatuses = await C('attendances').distinct('status');
  R.check(attStatuses.length >= 4, `Chấm công phủ ${attStatuses.length} trạng thái`, attStatuses.join(','));
  const dupAtt = await C('attendances').aggregate([
    { $group: { _id: { u: '$userId', d: '$date' }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $limit: 3 },
  ]).toArray();
  R.check(dupAtt.length === 0, 'Không có bản ghi chấm công trùng (người, ngày)');

  const leaveStatuses = await C('leaveRequests').distinct('status');
  R.check(leaveStatuses.length === 4, `Đơn phép phủ đủ 4 trạng thái`, leaveStatuses.join(','));
  const badLeave = await C('leaveRequests').countDocuments({ $expr: { $gt: ['$startDate', '$endDate'] } });
  R.check(badLeave === 0, 'Đơn phép không có ngày bắt đầu sau ngày kết thúc', `${badLeave} đơn sai`);
  const apprMissing = await C('leaveRequests').countDocuments({ status: { $in: ['APPROVED', 'REJECTED'] }, approvedBy: null });
  R.check(apprMissing === 0, 'Đơn đã duyệt/từ chối đều có người xử lý', `${apprMissing} đơn thiếu approvedBy`);

  // =========================================================================
  R.group('1.3 Tài sản — bất biến kho và phiếu');
  // =========================================================================
  const physical = await C('physicalAssets').find({}).toArray();
  const digital = await C('digitalAssets').find({}).toArray();
  const asgs = await C('assetAssignments').find({}).toArray();
  const physById = Object.fromEntries(physical.map((p) => [S(p._id), p]));
  const digById = Object.fromEntries(digital.map((d) => [S(d._id), d]));

  R.check(
    asgs.every((a) => !a.physicalAssetId || physById[S(a.physicalAssetId)]),
    'Mọi phiếu trỏ tới thiết bị có thật',
  );
  R.check(
    asgs.every((a) => !a.digitalAssetId || digById[S(a.digitalAssetId)]),
    'Mọi phiếu trỏ tới gói bản quyền có thật',
  );
  R.check(asgs.every((a) => userIds.has(S(a.employeeId))), 'Mọi phiếu trỏ tới nhân sự có thật');

  // BẤT BIẾN 1: mỗi thiết bị nhiều nhất MỘT phiếu physical_handover đang hiệu lực
  const liveByAsset = {};
  for (const a of asgs) {
    if (a.assignmentType !== 'physical_handover') continue;
    if (!['active', 'pending_activation'].includes(a.status)) continue;
    const k = S(a.physicalAssetId);
    (liveByAsset[k] = liveByAsset[k] || []).push(a);
  }
  const doubleBooked = Object.entries(liveByAsset).filter(([, v]) => v.length > 1);
  R.check(doubleBooked.length === 0, 'Không thiết bị nào bị cấp cho hai người cùng lúc',
    doubleBooked.slice(0, 3).map(([k, v]) => `${physById[k] ? physById[k].assetCode : k}: ${v.length} phiếu`).join(', '));

  // BẤT BIẾN 2: status 'assigned' <=> có phiếu đang hiệu lực, và holder khớp
  const assignedNoTicket = physical.filter((p) => p.status === 'assigned' && !(liveByAsset[S(p._id)] || []).length);
  R.check(assignedNoTicket.length === 0, "Thiết bị 'assigned' đều có phiếu đang hiệu lực",
    assignedNoTicket.slice(0, 5).map((p) => p.assetCode).join(', '));
  const ticketNotAssigned = Object.keys(liveByAsset).filter((k) => physById[k] && physById[k].status !== 'assigned');
  R.soft(ticketNotAssigned.length === 0, "Thiết bị có phiếu hiệu lực đều ở trạng thái 'assigned'",
    ticketNotAssigned.slice(0, 5).map((k) => `${physById[k].assetCode}=${physById[k].status}`).join(', '));
  const holderMismatch = physical.filter((p) => {
    const live = (liveByAsset[S(p._id)] || [])[0];
    if (!live) return !!p.currentHolderId;
    return S(p.currentHolderId) !== S(live.employeeId);
  });
  R.check(holderMismatch.length === 0, 'currentHolderId khớp người trên phiếu đang hiệu lực',
    holderMismatch.slice(0, 5).map((p) => p.assetCode).join(', '));
  const nameMismatch = physical.filter((p) => p.currentHolderId
    && p.currentHolderName !== (users.find((u) => S(u._id) === S(p.currentHolderId)) || {}).fullName);
  R.check(nameMismatch.length === 0, 'Snapshot currentHolderName khớp tên thật');

  // Thiết bị hỏng / thanh lý thì không được đang có người giữ
  const brokenAssigned = physical.filter((p) => ['broken', 'liquidated'].includes(p.condition) && p.status === 'assigned');
  R.check(brokenAssigned.length === 0, 'Thiết bị hỏng / thanh lý không nằm trong tay ai',
    brokenAssigned.slice(0, 5).map((p) => `${p.assetCode}(${p.condition})`).join(', '));

  // BẤT BIẾN 3: usedSeats = số phiếu license đang hiệu lực
  const liveSeat = {};
  for (const a of asgs) {
    if (a.assignmentType === 'physical_handover') continue;
    if (!['active', 'pending_activation'].includes(a.status)) continue;
    const k = S(a.digitalAssetId);
    liveSeat[k] = (liveSeat[k] || 0) + 1;
  }
  const seatOff = digital.filter((d) => !d.isContainerOnly && (d.usedSeats || 0) !== (liveSeat[S(d._id)] || 0));
  R.check(seatOff.length === 0, 'usedSeats khớp số phiếu license đang hiệu lực',
    seatOff.slice(0, 4).map((d) => `${d.name}: lưu ${d.usedSeats} / thực ${liveSeat[S(d._id)] || 0}`).join(' | '));
  const overSeat = digital.filter((d) => d.totalSeats != null && (d.usedSeats || 0) > d.totalSeats);
  R.check(overSeat.length === 0, 'Không gói nào cấp vượt số seat mua',
    overSeat.map((d) => `${d.name}: ${d.usedSeats}/${d.totalSeats}`).join(' | '));

  // BẤT BIẾN 4: key Allocated/Active phải có người nhận; key Available thì không
  let keyTotal = 0; let keyOrphan = 0; let keyLeak = 0; let keyNoEnc = 0;
  const keyStatus = {};
  for (const d of digital) {
    for (const k of d.keyPool || []) {
      keyTotal += 1;
      keyStatus[k.status] = (keyStatus[k.status] || 0) + 1;
      if (['Allocated', 'Active'].includes(k.status) && !k.assignedToMemberId) keyOrphan += 1;
      if (k.status === 'Available' && (k.assignedToMemberId || k.customerId)) keyLeak += 1;
      if (!k.encryptedKey || !k.encryptedKey.ct || !k.encryptedKey.iv || !k.encryptedKey.tag) keyNoEnc += 1;
    }
  }
  R.check(keyOrphan === 0, 'Key đã cấp (Allocated/Active) đều có người nhận', `${keyOrphan} key mồ côi`);
  R.check(keyLeak === 0, "Key 'Available' không còn dính người nhận / khách cũ", `${keyLeak} key bị rò`);
  R.check(keyNoEnc === 0, 'Mọi key trong kho đều được mã hoá đủ {ct,iv,tag}', `${keyNoEnc} key thiếu`);
  R.info(`Kho key: ${keyTotal} key — ${Object.entries(keyStatus).map(([k, v]) => `${k}:${v}`).join('  ')}`);

  // Bản quyền OEM: chỉ gắn trên laptop/pc, và không chiếm seat của kho nào
  const oemOnWrong = physical.filter((p) => p.bundledOemLicense && p.bundledOemLicense.hasOem
    && !['laptop', 'pc'].includes(p.category));
  R.check(oemOnWrong.length === 0, 'Windows OEM chỉ gắn trên laptop/pc');
  const oemCount = physical.filter((p) => p.bundledOemLicense && p.bundledOemLicense.hasOem).length;
  R.info(`${oemCount} máy có Windows OEM đi kèm (không chiếm seat kho bản quyền)`);

  // Phiếu là sổ cái: đã revoked thì phải có đủ dấu vết thu hồi
  const badRevoke = asgs.filter((a) => a.status === 'revoked' && (!a.revokedAt || !a.revokedBy));
  R.check(badRevoke.length === 0, 'Phiếu đã thu hồi đều có revokedAt + revokedBy', `${badRevoke.length} phiếu thiếu`);
  const badActive = asgs.filter((a) => a.status === 'active' && !a.activatedAt);
  R.check(badActive.length === 0, "Phiếu 'active' đều có mốc activatedAt", `${badActive.length} phiếu thiếu`);
  const badPending = asgs.filter((a) => a.status === 'pending_activation' && a.activatedAt);
  R.check(badPending.length === 0, "Phiếu chờ xác nhận không được có activatedAt", `${badPending.length} phiếu sai`);

  const pendingOld = asgs.filter((a) => a.status === 'pending_activation'
    && (Date.now() - new Date(a.createdAt).getTime()) > 3 * 86400000);
  R.soft(pendingOld.length > 0, `Có ${pendingOld.length} phiếu chờ xác nhận quá 3 ngày (đầu vào cho job nhắc nhở)`,
    'không có phiếu nào quá hạn -> không kiểm thử được Luồng 6');

  // Độ phủ nhánh nghiệp vụ
  const asgTypes = [...new Set(asgs.map((a) => a.assignmentType))];
  const asgStatus = [...new Set(asgs.map((a) => a.status))];
  R.check(asgTypes.length === 3, `Phiếu phủ đủ 3 loại cấp phát`, asgTypes.join(','));
  R.check(asgStatus.length >= 3, `Phiếu phủ ${asgStatus.length} trạng thái`, asgStatus.join(','));
  const fulfil = [...new Set(digital.map((d) => d.fulfillmentMethod))];
  R.check(fulfil.length === 4, 'Kho bản quyền phủ đủ 4 cách cấp phát', fulfil.join(','));
  const packaging = [...new Set(digital.map((d) => d.packagingType))];
  R.check(packaging.length === 5, 'Kho bản quyền phủ đủ 5 kiểu đóng gói', packaging.join(','));

  // Gói con phải trỏ về gói cha có thật, và cha phải là container
  const orphanChild = digital.filter((d) => d.parentAssetId && !digById[S(d.parentAssetId)]);
  R.check(orphanChild.length === 0, 'Gói con đều trỏ tới gói cha có thật');
  const parentNotContainer = digital.filter((d) => d.parentAssetId
    && digById[S(d.parentAssetId)] && !digById[S(d.parentAssetId)].isContainerOnly);
  R.soft(parentNotContainer.length === 0, 'Gói cha đều là container (isContainerOnly)');

  // Hạn dùng: phải có cả gói hết hạn và gói sắp hết hạn để nhắc hạn có việc
  const nowTs = Date.now();
  const expired = digital.filter((d) => d.expiryDate && new Date(d.expiryDate) < nowTs);
  const soon = digital.filter((d) => d.expiryDate && new Date(d.expiryDate) >= nowTs
    && new Date(d.expiryDate) - nowTs <= 30 * 86400000);
  R.check(expired.length > 0 && soon.length > 0,
    `Bản quyền: ${expired.length} đã hết hạn, ${soon.length} sắp hết hạn trong 30 ngày`);
  const statusVsExpiry = digital.filter((d) => d.expiryDate && new Date(d.expiryDate) < nowTs && d.status === 'available');
  R.soft(statusVsExpiry.length === 0, "Gói đã quá hạn không còn ở trạng thái 'available'",
    statusVsExpiry.slice(0, 3).map((d) => d.name).join(' | '));

  // Nhật ký kiểm toán
  const audits = await C('assetAuditLogs').find({}).toArray();
  const auditAssets = new Set([...physical.map((p) => S(p._id)), ...digital.map((d) => S(d._id))]);
  const auditOrphan = audits.filter((a) => !auditAssets.has(S(a.assetId)));
  R.soft(auditOrphan.length === 0, 'Nhật ký kiểm toán trỏ tới tài sản có thật', `${auditOrphan.length} bản ghi mồ côi`);
  const viewSecret = audits.filter((a) => a.action === 'VIEW_SECRET');
  R.check(viewSecret.length > 0, `Có ${viewSecret.length} lần xem bí mật được ghi log (yêu cầu mục 5.1)`);
  R.check(audits.every((a) => a.actorName), 'Mọi bản ghi kiểm toán đều ghi tên người thao tác');

  // =========================================================================
  R.group('1.4 License request & bảo hành phần cứng');
  // =========================================================================
  const licReqs = await C('licenseRequests').find({}).toArray();
  const accounts = await C('crmCustomers').find({}).toArray();
  const accIds = new Set(accounts.map((a) => S(a._id)));

  R.check(licReqs.every((r) => accIds.has(S(r.customerId))), 'Yêu cầu license trỏ tới khách hàng CRM có thật',
    licReqs.filter((r) => !accIds.has(S(r.customerId))).slice(0, 3).map((r) => r.code).join(', '));
  const dupReq = await C('licenseRequests').aggregate([
    { $group: { _id: '$code', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } },
  ]).toArray();
  R.check(dupReq.length === 0, 'Mã yêu cầu license không trùng', dupReq.map((x) => x._id).join(', '));
  const reqStatuses = [...new Set(licReqs.map((r) => r.status))];
  R.check(reqStatuses.length === 9, `Yêu cầu license phủ đủ 9 trạng thái vòng đời (${reqStatuses.length})`,
    `chỉ có: ${reqStatuses.join(', ')}`);

  const needMember = licReqs.filter((r) => !['PENDING_ASSIGNMENT', 'CANCELLED'].includes(r.status) && !r.assignedMemberId);
  R.check(needMember.length === 0, 'Yêu cầu đã qua bước phân công đều có người phụ trách',
    needMember.slice(0, 3).map((r) => `${r.code}=${r.status}`).join(', '));
  const needKey = licReqs.filter((r) => ['KEY_ALLOCATED', 'ACTIVE', 'COMPLETED'].includes(r.status) && !r.allocatedKeyId);
  R.check(needKey.length === 0, 'Yêu cầu đã cấp key đều có allocatedKeyId',
    needKey.slice(0, 3).map((r) => `${r.code}=${r.status}`).join(', '));
  const needActivated = licReqs.filter((r) => r.status === 'ACTIVE' && !r.activatedAt);
  R.check(needActivated.length === 0, "Yêu cầu 'ACTIVE' đều có mốc kích hoạt");
  const badExpired = licReqs.filter((r) => r.status === 'EXPIRED' && r.expiryDate && new Date(r.expiryDate) > nowTs);
  R.check(badExpired.length === 0, "Yêu cầu 'EXPIRED' có hạn nằm trong quá khứ", `${badExpired.length} sai`);
  const reassigned = licReqs.filter((r) => (r.reassignHistory || []).length > 0);
  R.check(reassigned.length > 0, `Có ${reassigned.length} yêu cầu từng đổi người phụ trách (kiểm thử reassign)`);
  R.check(
    reassigned.every((r) => (r.reassignHistory || []).every((h) => h.previousMemberId && h.newMemberId && h.changedAt)),
    'Lịch sử đổi người phụ trách ghi đủ trước/sau/thời điểm',
  );

  const hw = await C('hardwareAssets').find({}).toArray();
  const hwBadEnd = hw.filter((h) => {
    const expect = new Date(h.startDate);
    expect.setMonth(expect.getMonth() + (h.warrantyPeriodMonths || 0));
    return Math.abs(expect - new Date(h.endDate)) > 3 * 86400000;
  });
  R.check(hwBadEnd.length === 0, 'Ngày kết thúc bảo hành = bắt đầu + số tháng', `${hwBadEnd.length} bản ghi lệch`);
  const hwExpired = hw.filter((h) => new Date(h.endDate) < nowTs).length;
  const hwSoon = hw.filter((h) => new Date(h.endDate) >= nowTs && new Date(h.endDate) - nowTs <= 30 * 86400000).length;
  const hwOk = hw.length - hwExpired - hwSoon;
  R.check(hwExpired > 0 && hwSoon > 0 && hwOk > 0,
    `Bảo hành phần cứng phủ 3 nhóm hạn: ${hwOk} còn hạn / ${hwSoon} sắp hết / ${hwExpired} đã hết`);
  const hwFresh = hw.filter((h) => (nowTs - new Date(h.createdAt).getTime()) <= 3 * 86400000).length;
  R.check(hwFresh > 0 && hwFresh < hw.length,
    `Có ${hwFresh} bản ghi còn trong 3 ngày (sửa được) và ${hw.length - hwFresh} đã khoá`);
  R.check(hw.every((h) => h.quantity >= 1), 'Số lượng phần cứng luôn >= 1');

  // =========================================================================
  R.group('1.5 CRM');
  // =========================================================================
  const leads = await C('crmLeads').find({}).toArray();
  const deals = await C('crmDeals').find({}).toArray();
  const contacts = await C('crmContacts').find({}).toArray();
  const pipes = await C('crmPipelines').find({}).toArray();
  const products = await C('crmProducts').find({}).toArray();
  const pipeIds = new Set(pipes.map((p) => S(p._id)));
  const prodIds = new Set(products.map((p) => S(p._id)));

  R.check(pipes.length === 3, 'Có đúng 3 quy trình bán hàng', `${pipes.length}`);
  R.check(pipes.every((p) => (p.stages || []).length === 7), 'Mỗi quy trình có đủ 7 giai đoạn');
  R.check(pipes.filter((p) => p.isDefault).length === 1, 'Có đúng một quy trình mặc định');

  R.check(deals.every((d) => pipeIds.has(S(d.pipelineId))), 'Thương vụ trỏ tới quy trình có thật');
  R.check(deals.every((d) => accIds.has(S(d.accountId))), 'Thương vụ trỏ tới khách hàng có thật');
  R.check(deals.every((d) => userIds.has(S(d.ownerId))), 'Thương vụ đều có chủ sở hữu là người thật');
  const stageCodes = new Set(pipes[0] ? pipes[0].stages.map((s) => s.code) : []);
  const badStage = deals.filter((d) => !stageCodes.has(d.stageCode));
  R.check(badStage.length === 0, 'stageCode của thương vụ đều thuộc 7 giai đoạn chuẩn',
    [...new Set(badStage.map((d) => d.stageCode))].join(', '));
  const dealStages = [...new Set(deals.map((d) => d.stageCode))];
  R.check(dealStages.length === 7, `Thương vụ trải đủ 7 giai đoạn (${dealStages.length})`);
  const dealStatuses = [...new Set(deals.map((d) => d.status))];
  R.check(dealStatuses.length === 3, 'Thương vụ phủ đủ OPEN / WON / LOST', dealStatuses.join(','));
  const wonWrongStage = deals.filter((d) => d.status === 'WON' && d.stageCode !== 'THANH_TOAN');
  R.check(wonWrongStage.length === 0, "Thương vụ WON đều ở giai đoạn cuối 'THANH_TOAN'", `${wonWrongStage.length} sai`);
  const lostNoReason = deals.filter((d) => d.status === 'LOST' && !d.lostReason);
  R.check(lostNoReason.length === 0, 'Thương vụ LOST đều ghi lý do thua', `${lostNoReason.length} thiếu`);
  const badValue = deals.filter((d) => !(Number(d.expectedValue) > 0));
  R.check(badValue.length === 0, 'Thương vụ đều có giá trị dự kiến > 0');
  const badProb = deals.filter((d) => d.probability < 0 || d.probability > 100);
  R.check(badProb.length === 0, 'Xác suất thắng nằm trong 0..100');

  const collabBad = deals.filter((d) => (d.collaborators || []).some((c) => !userIds.has(S(c.userId))));
  R.check(collabBad.length === 0, 'Cộng tác viên trên thương vụ đều là người thật');
  const withCollab = deals.filter((d) => (d.collaborators || []).length > 0).length;
  const partialCollab = deals.filter((d) => (d.collaborators || []).some((c) => c.visibilityScope === 'PARTIAL')).length;
  R.check(withCollab > 0 && partialCollab > 0,
    `${withCollab} thương vụ có cộng tác viên, ${partialCollab} có phạm vi xem PARTIAL (kiểm thử FR-03.3)`);

  const dealProdBad = deals.filter((d) => (d.products || []).some((p) => p.productId && !prodIds.has(S(p.productId))));
  R.check(dealProdBad.length === 0, 'Sản phẩm trong thương vụ trỏ tới danh mục có thật');
  const dealProdLinked = deals.filter((d) => (d.products || []).some((p) => p.productId)).length;
  R.check(dealProdLinked > 0, `${dealProdLinked} thương vụ đã gắn productId thật (để báo cáo doanh thu sản phẩm chạy được)`);

  R.check(contacts.every((c) => accIds.has(S(c.accountId))), 'Liên hệ trỏ tới khách hàng có thật');
  const primaryPerAcc = {};
  for (const c of contacts) {
    if (c.decisionRole === 'PRIMARY_DECISION_MAKER') primaryPerAcc[S(c.accountId)] = (primaryPerAcc[S(c.accountId)] || 0) + 1;
  }
  R.check(Object.values(primaryPerAcc).every((n) => n === 1), 'Mỗi khách hàng có đúng một đầu mối ra quyết định chính');
  const accNoContact = accounts.filter((a) => !contacts.some((c) => S(c.accountId) === S(a._id)));
  R.check(accNoContact.length === 0, 'Khách hàng nào cũng có ít nhất một liên hệ');
  const embedMismatch = accounts.filter((a) => (a.contacts || []).length
    !== contacts.filter((c) => S(c.accountId) === S(a._id)).length);
  R.check(embedMismatch.length === 0, 'Liên hệ nhúng trong khách hàng khớp số bản ghi crmContacts rời',
    embedMismatch.slice(0, 3).map((a) => a.code).join(', '));

  const leadStatuses = [...new Set(leads.map((l) => l.status))];
  R.check(leadStatuses.length === 6, `Lead phủ đủ 6 trạng thái (${leadStatuses.length})`, leadStatuses.join(','));
  const unassigned = leads.filter((l) => !l.assignedTo && ['NEW', 'CONTACTED'].includes(l.status) && !l.deletedAt);
  R.check(unassigned.length >= 20,
    `Có ${unassigned.length} lead chưa phân bổ (đầu vào cho kiểm thử phân bổ tự động)`);
  const leadBadOwner = leads.filter((l) => l.assignedTo && !userIds.has(S(l.assignedTo)));
  R.check(leadBadOwner.length === 0, 'Lead đã phân bổ đều trỏ tới nhân sự có thật');
  const convBad = leads.filter((l) => l.status === 'CONVERTED' && (!l.convertedCustomerId || !l.convertedAt));
  R.check(convBad.length === 0, 'Lead đã chuyển đổi đều có khách hàng đích và mốc thời gian');
  const disqBad = leads.filter((l) => l.status === 'DISQUALIFIED' && !l.disqualifiedReason);
  R.check(disqBad.length === 0, 'Lead bị loại đều ghi lý do');

  const rules = await C('crmLeadRules').find({}).toArray();
  const activeRules = rules.filter((r) => r.isActive);
  R.check(activeRules.length >= 3, `Có ${activeRules.length} quy tắc phân bổ đang bật`);
  const ruleBadMember = rules.filter((r) => (r.memberAllocations || []).some((m) => !userIds.has(S(m.userId))));
  R.check(ruleBadMember.length === 0, 'Quy tắc phân bổ chỉ trỏ tới nhân sự có thật');
  const weighted = activeRules.filter((r) => new Set((r.memberAllocations || []).map((m) => m.allocationUnit)).size > 1);
  R.check(weighted.length > 0, `Có ${weighted.length} quy tắc dùng trọng số lệch nhau (để đo công bằng phân bổ)`);
  const ruleTypes = [...new Set(rules.map((r) => r.criteriaType))];
  R.check(ruleTypes.length === 3, 'Quy tắc phủ đủ 3 tiêu chí REGION / COMPANY_SIZE / CONTACT_ROLE', ruleTypes.join(','));

  const dealActs = await C('crmDealActivities').find({}).toArray();
  const dealIds = new Set(deals.map((d) => S(d._id)));
  R.check(dealActs.every((a) => dealIds.has(S(a.dealId))), 'Điểm chạm trỏ tới thương vụ có thật');
  const dealNoAct = deals.filter((d) => !dealActs.some((a) => S(a.dealId) === S(d._id)));
  R.check(dealNoAct.length === 0, 'Thương vụ nào cũng có ít nhất một điểm chạm');
  const withSignal = dealActs.filter((a) => (a.signals || []).length > 0);
  R.check(withSignal.length > 0, `Có ${withSignal.length} điểm chạm mang tín hiệu Base Signal (FR-02.3)`);
  const actTypes = [...new Set(dealActs.map((a) => a.activityType))];
  R.check(actTypes.length >= 5, `Điểm chạm phủ ${actTypes.length} loại`, actTypes.join(','));

  const legacyActs = await C('crmActivities').find({}).toArray();
  R.check(legacyActs.every((a) => userIds.has(S(a.performedBy))), 'crmActivities.performedBy đều là người thật');

  const trainings = await C('crmProductTrainings').find({}).toArray();
  const feedbacks = await C('crmProductFeedbacks').find({}).toArray();
  R.check(trainings.every((t) => prodIds.has(S(t.productId))), 'Bản ghi đào tạo trỏ tới sản phẩm có thật');
  R.check(feedbacks.every((f) => prodIds.has(S(f.productId))), 'Phản hồi trỏ tới sản phẩm có thật');
  const trainBad = trainings.filter((t) => t.completed && !t.completedAt);
  R.check(trainBad.length === 0, 'Khoá đào tạo đã hoàn thành đều có mốc hoàn thành');
  const prodNoTrain = products.filter((p) => !trainings.some((t) => S(t.productId) === S(p._id)));
  R.soft(prodNoTrain.length === 0, 'Sản phẩm nào cũng có người được đào tạo',
    `${prodNoTrain.length} sản phẩm chưa có`);

  // =========================================================================
  R.group('1.6 Chat');
  // =========================================================================
  const convs = await C('conversations').find({}).toArray();
  const msgCount = await C('messages').countDocuments();
  const convIds = new Set(convs.map((c) => S(c._id)));

  const badMember = convs.filter((c) => (c.members || []).some((m) => m.userId !== 'system' && !userIds.has(m.userId)));
  R.check(badMember.length === 0, 'Thành viên phòng chat đều là người có thật',
    badMember.slice(0, 3).map((c) => c.name || S(c._id)).join(', '));
  const directBad = convs.filter((c) => c.type === 'direct' && (c.members || []).length !== 2);
  R.check(directBad.length === 0, 'Phòng chat 1-1 luôn có đúng 2 thành viên', `${directBad.length} phòng sai`);
  const groupNoOwner = convs.filter((c) => c.type === 'group' && !(c.members || []).some((m) => m.role === 'owner'));
  R.check(groupNoOwner.length === 0, 'Nhóm nào cũng có chủ nhóm', `${groupNoOwner.length} nhóm thiếu owner`);
  const dupMember = convs.filter((c) => new Set((c.members || []).map((m) => m.userId)).size !== (c.members || []).length);
  R.check(dupMember.length === 0, 'Không ai bị thêm hai lần vào cùng một phòng');
  const chanTypes = [...new Set(convs.map((c) => c.channelType))];
  R.check(chanTypes.length === 5, `Phòng chat phủ đủ 5 loại kênh (${chanTypes.length})`, chanTypes.join(','));

  const orphanMsg = await C('messages').aggregate([
    { $group: { _id: '$conversationId' } },
    { $limit: 2000 },
  ]).toArray();
  const badConvRef = orphanMsg.filter((m) => !convIds.has(S(m._id)));
  R.check(badConvRef.length === 0, 'Tin nhắn nào cũng thuộc một phòng có thật', `${badConvRef.length} phòng mồ côi`);

  // BẤT BIẾN: lastMessage là tin CHƯA XOÁ mới nhất của phòng
  let lastOff = 0; let lastDeleted = 0;
  const sample = convs.slice(0, 60);
  for (const c of sample) {
    const real = await C('messages').find({ conversationId: c._id, deletedAt: null }).sort({ createdAt: -1 }).limit(1).next();
    if (!real) { if (c.lastMessage) lastOff += 1; continue; }
    if (!c.lastMessage) { lastOff += 1; continue; }
    if (S(c.lastMessage.id) !== S(real._id)) lastOff += 1;
    const snap = await C('messages').findOne({ _id: new ObjectId(S(c.lastMessage.id)) });
    if (snap && snap.deletedAt) lastDeleted += 1;
  }
  R.check(lastOff === 0, `lastMessage là tin chưa xoá mới nhất (kiểm ${sample.length} phòng)`, `${lastOff} phòng lệch`);
  R.check(lastDeleted === 0, 'lastMessage không bao giờ trỏ vào tin đã xoá', `${lastDeleted} phòng sai`);

  const mentionMsgs = await C('messages').countDocuments({ mentions: { $exists: true, $ne: [] } });
  R.check(mentionMsgs > 0, `Có ${mentionMsgs} tin nhắn mang @mention (để kiểm thử badge nhắc tên)`);
  // mentions do server parse theo thành viên thật -> không được chứa người ngoài phòng
  const mSample = await C('messages').find({ mentions: { $exists: true, $ne: [] } }).limit(300).toArray();
  let mentionOutsider = 0; let mentionSelf = 0;
  for (const m of mSample) {
    const conv = convs.find((c) => S(c._id) === S(m.conversationId));
    if (!conv) continue;
    const set = new Set((conv.members || []).map((x) => x.userId));
    for (const uid of m.mentions) {
      if (!set.has(uid)) mentionOutsider += 1;
      if (uid === m.sender.id) mentionSelf += 1;
    }
  }
  R.check(mentionOutsider === 0, 'Không @mention người ngoài phòng', `${mentionOutsider} trường hợp`);
  R.check(mentionSelf === 0, 'Không ai tự @ chính mình', `${mentionSelf} trường hợp`);

  const attach = await C('messages').aggregate([
    { $match: { attachmentKind: { $exists: true } } },
    { $group: { _id: '$attachmentKind', n: { $sum: 1 } } },
  ]).toArray();
  R.check(attach.length >= 3, `Bộ sưu tập phủ ${attach.length} loại đính kèm`,
    attach.map((a) => `${a._id}:${a.n}`).join(' '));
  // attachmentKind phải BỎ HẲN field khi không có, nếu để null thì partial index nuốt hết.
  // Phải dùng $type:'null' — { attachmentKind: null } còn khớp cả doc KHÔNG có field,
  // nên viết kiểu đó thì phép kiểm thử luôn sai dù dữ liệu đúng.
  const nullKind = await C('messages').countDocuments({ attachmentKind: { $type: 'null' } });
  R.check(nullKind === 0, "Tin không đính kèm thì bỏ hẳn field attachmentKind (không set null)",
    `${nullKind} tin set null -> làm phình partial index`);
  const nullMentions = await C('messages').countDocuments({ mentions: { $eq: [] } });
  R.soft(nullMentions === 0, 'Tin không @ ai thì bỏ hẳn field mentions', `${nullMentions} tin để mảng rỗng`);

  const deletedMsgs = await C('messages').countDocuments({ deletedAt: { $ne: null } });
  R.check(deletedMsgs > 0, `Có ${deletedMsgs} tin đã xoá mềm (để kiểm thử hiển thị "đã bị xoá")`);
  const systemMsgs = await C('messages').countDocuments({ type: 'system' });
  R.check(systemMsgs > 0, `Có ${systemMsgs} tin hệ thống`);
  const reacted = await C('messages').countDocuments({ reactions: { $exists: true, $ne: [] } });
  R.check(reacted > 0, `Có ${reacted} tin có cảm xúc`);
  // UNIQUE cũ của MySQL: (message, user, reaction) — một người được thả nhiều loại khác nhau
  const rSample = await C('messages').find({ reactions: { $exists: true, $ne: [] } }).limit(400).toArray();
  const dupReact = rSample.filter((m) => {
    const keys = (m.reactions || []).map((r) => `${r.userId}|${r.reaction}`);
    return new Set(keys).size !== keys.length;
  });
  R.check(dupReact.length === 0, 'Không ai thả trùng cùng một loại cảm xúc trên một tin');

  const unreadConvs = convs.filter((c) => (c.members || []).some((m) => m.lastReadAt
    && c.lastMessage && new Date(c.lastMessage.createdAt) > new Date(m.lastReadAt)));
  R.check(unreadConvs.length > 0, `Có ${unreadConvs.length} phòng đang có người chưa đọc hết (badge có số thật)`);

  // =========================================================================
  R.group('1.7 Kanban & Lịch');
  // =========================================================================
  const boards = await C('kanbanBoards').find({}).toArray();
  const cards = await C('kanbanCards').find({}).toArray();
  const boardById = Object.fromEntries(boards.map((b) => [S(b._id), b]));

  R.check(cards.every((c) => boardById[S(c.boardId)]), 'Thẻ nào cũng thuộc một bảng có thật');
  const badCol = cards.filter((c) => {
    const b = boardById[S(c.boardId)];
    return !b || !(b.columns || []).some((col) => S(col._id) === S(c.columnId));
  });
  R.check(badCol.length === 0, 'columnId của thẻ đều là cột thuộc chính bảng đó', `${badCol.length} thẻ sai`);
  const badTag = cards.filter((c) => {
    const b = boardById[S(c.boardId)];
    const ids = new Set((b.tags || []).map((t) => S(t._id)));
    return (c.tagIds || []).some((t) => !ids.has(S(t)));
  });
  R.check(badTag.length === 0, 'Nhãn trên thẻ đều thuộc bộ nhãn của bảng', `${badTag.length} thẻ sai`);
  const badAssignee = cards.filter((c) => (c.assignees || []).some((a) => !userIds.has(S(a.userId))));
  R.check(badAssignee.length === 0, 'Người nhận thẻ đều là nhân sự có thật');
  const assigneeNotMember = cards.filter((c) => {
    const b = boardById[S(c.boardId)];
    const ids = new Set((b.members || []).map((m) => S(m.userId)));
    return (c.assignees || []).some((a) => !ids.has(S(a.userId)));
  });
  R.check(assigneeNotMember.length === 0, 'Người nhận thẻ đều là thành viên của bảng',
    `${assigneeNotMember.length} thẻ giao cho người ngoài bảng`);
  const doneNoTime = cards.filter((c) => c.isCompleted && !c.completedAt);
  R.check(doneNoTime.length === 0, 'Thẻ đã xong đều có mốc hoàn thành');
  const notDoneButTime = cards.filter((c) => !c.isCompleted && c.completedAt);
  R.check(notDoneButTime.length === 0, 'Thẻ chưa xong thì không có mốc hoàn thành');
  const prios = [...new Set(cards.map((c) => c.priority))];
  R.check(prios.length === 4, 'Thẻ phủ đủ 4 mức ưu tiên', prios.join(','));
  const overdue = cards.filter((c) => !c.isCompleted && c.dueDate && new Date(c.dueDate) < nowTs);
  R.check(overdue.length > 0, `Có ${overdue.length} thẻ quá hạn chưa xong (để kiểm thử cảnh báo trễ)`);
  const boardNoOwnerMember = boards.filter((b) => !(b.members || []).some((m) => S(m.userId) === S(b.ownerId)));
  R.check(boardNoOwnerMember.length === 0, 'Chủ bảng luôn nằm trong danh sách thành viên');
  const dupPos = boards.filter((b) => new Set((b.columns || []).map((c) => c.position)).size !== (b.columns || []).length);
  R.check(dupPos.length === 0, 'Thứ tự cột trong mỗi bảng không trùng');
  // WIP limit: báo cáo cột đang vượt giới hạn (hợp lệ về dữ liệu, nhưng là tín hiệu quá tải)
  const wipHits = [];
  for (const b of boards) {
    for (const col of b.columns || []) {
      if (!col.wipLimit) continue;
      const n = cards.filter((c) => S(c.columnId) === S(col._id) && !c.isCompleted).length;
      if (n > col.wipLimit) wipHits.push(`${b.title} / ${col.title}: ${n}/${col.wipLimit}`);
    }
  }
  R.soft(wipHits.length === 0, 'Không cột nào vượt giới hạn WIP',
    `${wipHits.length} cột vượt — ${wipHits.slice(0, 4).join(' | ')}`);

  const events = await C('calendarEvents').find({}).toArray();
  const cats = await C('calendarCategories').find({}).toArray();
  const catIds = new Set(cats.map((c) => S(c._id)));
  R.check(events.every((e) => !e.categoryId || catIds.has(S(e.categoryId))), 'Sự kiện trỏ tới nhóm lịch có thật');
  const badTime = events.filter((e) => new Date(e.endTime) < new Date(e.startTime));
  R.check(badTime.length === 0, 'Sự kiện không kết thúc trước khi bắt đầu', `${badTime.length} sai`);
  R.check(events.every((e) => userIds.has(S(e.createdBy))), 'Sự kiện đều có người tạo là người thật');
  const badGuest = events.filter((e) => (e.attendees || []).some((a) => !userIds.has(S(a.userId))));
  R.check(badGuest.length === 0, 'Khách mời đều là nhân sự có thật');
  const guestStatuses = [...new Set(events.flatMap((e) => (e.attendees || []).map((a) => a.status)))];
  R.check(guestStatuses.length === 4, 'Phản hồi lời mời phủ đủ 4 trạng thái', guestStatuses.join(','));
  const relTypes = [...new Set(events.map((e) => e.relatedType))];
  R.check(relTypes.length >= 5, `Sự kiện liên kết ${relTypes.length} loại nghiệp vụ`, relTypes.join(','));
  const relBroken = [];
  const relColl = {
    KANBAN_CARD: new Set(cards.map((c) => S(c._id))),
    CRM_DEAL: dealIds,
    CRM_CUSTOMER: accIds,
    ASSET_MAINTENANCE: new Set((await C('assetMaintenances').find({}, { projection: { _id: 1 } }).toArray()).map((m) => S(m._id))),
    LICENSE: new Set(licReqs.map((r) => S(r._id))),
  };
  for (const e of events) {
    if (e.relatedType === 'NONE') continue;
    const set = relColl[e.relatedType];
    if (!e.relatedId) relBroken.push(`${e.title}: thiếu relatedId`);
    else if (set && !set.has(S(e.relatedId))) relBroken.push(`${e.title}: ${e.relatedType} không tồn tại`);
  }
  R.check(relBroken.length === 0, 'Liên kết nghiệp vụ của sự kiện đều trỏ tới bản ghi có thật',
    relBroken.slice(0, 3).join(' | '));
  const recurring = events.filter((e) => e.recurrenceRule !== 'NONE');
  R.check(recurring.length > 0, `Có ${recurring.length} sự kiện lặp`);
  const recNoEnd = recurring.filter((e) => !e.recurrenceEnd);
  R.check(recNoEnd.length === 0, 'Sự kiện lặp đều có mốc kết thúc lặp');
  const remStatuses = [...new Set(events.flatMap((e) => (e.reminders || []).map((r) => r.status)))];
  R.check(remStatuses.length >= 2, `Nhắc nhở phủ ${remStatuses.length} trạng thái`, remStatuses.join(','));

  // =========================================================================
  R.group('1.8 Chỉ mục (index) có đủ cho các truy vấn nóng');
  // =========================================================================
  const HOT = {
    users: ['employee.departmentId', 'role', 'status'],
    messages: ['conversationId'],
    conversations: ['members.userId'],
    crmDeals: ['pipelineStage', 'assignedTo'],
    kanbanCards: ['boardId'],
    calendarEvents: ['startTime'],
    assetAssignments: ['employeeId', 'digitalAssetId', 'physicalAssetId'],
    licenseRequests: ['assignedMemberId', 'status'],
    attendances: ['date'],
  };
  const missingIdx = [];
  for (const [coll, fields] of Object.entries(HOT)) {
    if (!names.includes(coll)) continue;
    const idx = await C(coll).indexes();
    const firstKeys = new Set(idx.map((i) => Object.keys(i.key)[0]));
    for (const f of fields) if (!firstKeys.has(f)) missingIdx.push(`${coll}.${f}`);
  }
  R.check(missingIdx.length === 0, 'Các trường truy vấn nóng đều có index đứng đầu',
    `thiếu: ${missingIdx.join(', ')}`);

  // Collection động do route tự tạo: không có validator, cũng chưa có index
  const DYNAMIC = ['crmDealActivities', 'crmDealComments', 'crmContacts', 'crmProducts',
    'crmProductTrainings', 'crmProductFeedbacks', 'crmLeadRules', 'crmSavedReports',
    'crmPipelines', 'crmSettings', 'hardwareAssets'];
  const noIdx = [];
  for (const coll of DYNAMIC) {
    if (!names.includes(coll)) continue;
    const idx = await C(coll).indexes();
    if (idx.length <= 1) noIdx.push(`${coll} (${counts[coll]} doc)`);
  }
  R.soft(noIdx.length === 0, 'Collection động cũng có index nghiệp vụ',
    `chỉ có _id: ${noIdx.join(', ')} — mọi truy vấn trên chúng là COLLSCAN`);

  return R;
};

if (require.main === module) {
  (async () => {
    const { connectMongo, closeMongo } = require('../db/mongo');
    const db = await connectMongo();
    const R = await module.exports(db, new Report('KIỂM THỬ 1 — TOÀN VẸN DỮ LIỆU'));
    const s = R.summary();
    await closeMongo();
    process.exit(s.fail > 0 ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
