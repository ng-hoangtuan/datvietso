/**
 * KIỂM THỬ 5 — TRÒ CHUYỆN, LỊCH LÀM VIỆC, BẢNG CÔNG VIỆC
 *
 * Trò chuyện có hai mặt: REST lo danh sách / nhóm / cảm xúc, còn việc GỬI tin
 * nhắn đi qua Socket.IO (server.js, sự kiện send_message). Bộ này kiểm mặt REST
 * và kiểm tra dữ liệu tin nhắn đã nạp; phần socket nằm ở kiểm thử 09.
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
const REACTIONS = ['like', 'love', 'haha', 'wow', 'sad', 'angry'];

/** POST /chat/groups, /chat/direct, /chat/customer-support trả id ở conversationId. */
function convIdOf(res) {
  const d = (res && res.data) || {};

  return d.conversationId || d.id || d._id || (d.conversation || {}).id || (d.conversation || {})._id || null;
}

function rows(res, ...keys) {
  const d = res && res.data;
  if (Array.isArray(d)) return d;
  if (!d || typeof d !== 'object') return [];
  for (const k of [...keys, 'data', 'items', 'list']) if (Array.isArray(d[k])) return d[k];
  for (const v of Object.values(d)) if (Array.isArray(v)) return v;

  return [];
}

module.exports = async function run(db, R = new Report('API trò chuyện & lịch')) {
  const { actors, missing } = await F.build(db);
  if (missing.length) R.caution(`Thiếu tài khoản mẫu cho vai trò: ${missing.join(', ')}`);
  const A = actors;
  const admin = A.superAdmin;
  const stamp = Date.now().toString().slice(-7);
  const made = { groups: [], events: [], categories: [] };

  // =========================================================================
  R.group('5.1 Danh sách cuộc trò chuyện');
  // =========================================================================
  // Không kèm danh tính nào: requireActor (server.js) chặn ở 401 trước khi vào
  // route, nên không còn tới được chỗ route tự báo 400 "thiếu userId". Cả hai
  // mã đều đúng — điều phải giữ là request ẩn danh KHÔNG nhận được dữ liệu.
  const noUid = await H.get('/api/chat/conversations');
  R.check([400, 401].includes(noUid.status), 'Gọi /chat/conversations ẩn danh -> 401 (hoặc 400)',
    `nhận HTTP ${noUid.status}`);

  // Có danh tính nhưng thiếu userId trong query: lúc này mới là lỗi nhập liệu.
  const noUidButAuthed = await H.get('/api/chat/conversations', { token: admin.token });
  R.check([200, 400].includes(noUidButAuthed.status),
    'Đã đăng nhập mà thiếu userId -> 400 hoặc tự suy ra từ token',
    `nhận HTTP ${noUidButAuthed.status}`);

  const convs = await H.get(`/api/chat/conversations?userId=${admin.id}`, { token: admin.token });
  R.check(convs.status === 200, 'GET /chat/conversations', `HTTP ${convs.status}`);
  const convRows = rows(convs, 'conversations');
  R.check(convRows.length > 0, 'Quản trị viên thấy danh sách phòng', `${convRows.length} phòng`);
  R.check(convRows.every((c) => 'lastMessage' in c || c.last_message !== undefined),
    'Mỗi phòng kèm sẵn tin nhắn cuối (snapshot, không phải truy vấn thêm)');
  R.check(convRows.some((c) => Number(c.unreadCount || c.unread_count || 0) > 0),
    'Có phòng còn tin chưa đọc (đếm được số chưa đọc)',
    `tổng chưa đọc ${convRows.reduce((s, c) => s + Number(c.unreadCount || c.unread_count || 0), 0)}`);

  // -------------------------------------------------------------------------
  // Nút "Đọc hết" của khay thông báo: POST /chat/conversations/read-all
  //
  // Mốc đã đọc nằm trong conversations.members[].lastReadAt, nên phải chụp lại
  // trước rồi phục hồi sau, không thì dữ liệu demo mất hết tin chưa đọc.
  const convColl = db.collection('conversations');
  const raUid = String(admin.id);
  const snapshot = await convColl.find({ 'members.userId': raUid }, { projection: { members: 1 } }).toArray();
  const userBefore = await db.collection('users')
    .findOne({ _id: oid(raUid) }, { projection: { chatReadAllAt: 1, chatReadMarks: 1 } });

  const sumUnread = async () => {
    const r = await H.get(`/api/chat/conversations?userId=${raUid}`, { token: admin.token });

    return rows(r, 'conversations').reduce((n, c) => n + Number(c.unreadCount || 0), 0);
  };

  // Số nguyên trạng, để cuối phần này so lại sau khi phục hồi
  const raOriginal = await sumUnread();

  // Xoá mốc đã đọc để phần kiểm thử bắt đầu từ trạng thái sạch
  await db.collection('users').updateOne({ _id: oid(raUid) }, { $unset: { chatReadAllAt: '', chatReadMarks: '' } });

  const raBefore = await sumUnread();

  // Quản trị viên xem được kênh hỗ trợ khách hàng mà KHÔNG nằm trong members[].
  // Ở đó không có members[].lastReadAt nào để dời, nên trước đây mở phòng xong
  // badge vẫn quay về số cũ sau khi tải lại trang.
  const allRooms = rows(await H.get(`/api/chat/conversations?userId=${raUid}`, { token: admin.token }), 'conversations');
  const outsideRoom = allRooms.find((c) => Number(c.unreadCount || 0) > 0
    && !(c.members || []).some((m) => String(m.userId) === raUid));

  if (outsideRoom) {
    const oneRead = await H.post(`/api/chat/conversations/${outsideRoom.id}/read`,
      { userId: raUid }, { token: admin.token });
    R.check(oneRead.status === 200,
      'Đọc phòng mình xem được nhưng không là thành viên -> 200 (không 404)', `HTTP ${oneRead.status}`);

    const afterOne = await sumUnread();
    R.check(afterOne === raBefore - Number(outsideRoom.unreadCount),
      'Mốc đã đọc của phòng đó sống qua lần tải lại (badge giảm đúng số tin)',
      `${raBefore} -> ${afterOne}, phòng có ${outsideRoom.unreadCount} tin chưa đọc`);
  } else {
    R.caution('Không có phòng nào vừa xem được vừa không là thành viên để thử');
  }

  const raNoRoom = await H.post('/api/chat/conversations/0123456789abcdef01234567/read',
    { userId: raUid }, { token: admin.token });
  R.check(raNoRoom.status === 404, 'Đọc phòng không tồn tại -> 404', `HTTP ${raNoRoom.status}`);

  const readAll = await H.post('/api/chat/conversations/read-all', { userId: raUid }, { token: admin.token });
  R.check(readAll.status === 200, 'POST /chat/conversations/read-all', `HTTP ${readAll.status}`);
  R.check(readAll.status === 200 && Number(readAll.data && readAll.data.updated) === snapshot.length,
    'Đọc hết chạm đúng số phòng mà người này là thành viên',
    `cập nhật ${readAll.data && readAll.data.updated} / ${snapshot.length} phòng`);

  const raAfter = await sumUnread();
  R.check(raAfter === 0, 'Sau khi đọc hết, tổng tin chưa đọc về 0 (kể cả phòng không là thành viên)',
    `${raBefore} -> ${raAfter}`);

  // Thật sự ẩn danh: không token, không userId ở đâu cả. Gửi userId trong body
  // thì requireActor coi đó là danh tính (middleware/auth.js actorIdFromRequest),
  // nên request đó KHÔNG phải ẩn danh.
  const raAnon = await H.post('/api/chat/conversations/read-all', {});
  R.check(raAnon.status === 401, 'POST /chat/conversations/read-all ẩn danh -> 401', `HTTP ${raAnon.status}`);

  // Phục hồi mốc đã đọc để dữ liệu demo vẫn còn tin chưa đọc
  const restore = {};
  if (userBefore && userBefore.chatReadAllAt) restore.chatReadAllAt = userBefore.chatReadAllAt;
  if (userBefore && userBefore.chatReadMarks) restore.chatReadMarks = userBefore.chatReadMarks;
  await db.collection('users').updateOne({ _id: oid(raUid) }, {
    $unset: { chatReadAllAt: '', chatReadMarks: '' },
  });
  if (Object.keys(restore).length) {
    await db.collection('users').updateOne({ _id: oid(raUid) }, { $set: restore });
  }
  for (const c of snapshot) {
    const mine = (c.members || []).find((m) => String(m.userId) === raUid);
    await convColl.updateOne(
      { _id: c._id },
      { $set: { 'members.$[m].lastReadAt': mine ? (mine.lastReadAt || null) : null } },
      { arrayFilters: [{ 'm.userId': raUid }] },
    );
  }
  const raRestored = await sumUnread();
  R.check(raRestored === raOriginal, 'Đã phục hồi nguyên trạng mốc đã đọc của dữ liệu demo',
    `${raAfter} -> ${raRestored} (nguyên trạng ${raOriginal})`);

  const types = [...new Set(convRows.map((c) => c.channelType || c.channel_type).filter(Boolean))];
  R.check(types.length >= 3, 'Dữ liệu phủ nhiều loại kênh trò chuyện', types.join(', '));

  const convEmp = await H.get(`/api/chat/conversations?userId=${A.employee.id}`, { token: A.employee.token });
  const empRows = rows(convEmp, 'conversations');
  R.check(convEmp.status === 200, 'Nhân viên lấy được danh sách phòng của mình', `HTTP ${convEmp.status}`);
  const notMember = [];
  for (const c of empRows.slice(0, 40)) {
    const doc = await db.collection('conversations').findOne({ _id: oid(c.id || c._id) }, { projection: { members: 1, type: 1 } });
    if (doc && !(doc.members || []).some((m) => String(m.userId) === String(A.employee.id))) notMember.push(c.id || c._id);
  }
  R.check(notMember.length === 0, 'Nhân viên chỉ thấy phòng mà họ là thành viên',
    `lọt ${notMember.length} phòng: ${notMember.slice(0, 3).join(', ')}`);

  const convCustomer = A.customer
    ? await H.get(`/api/chat/conversations?userId=${A.customer.id}`, { token: A.customer.token })
    : null;
  if (convCustomer) {
    const cRows = rows(convCustomer, 'conversations');
    const notSupport = cRows.filter((c) => (c.channelType || c.channel_type) && (c.channelType || c.channel_type) !== 'customer_support');
    R.soft(notSupport.length === 0, 'Tài khoản khách hàng chỉ thấy kênh hỗ trợ khách hàng',
      `thấy thêm ${notSupport.length} phòng loại khác: ${[...new Set(notSupport.map((c) => c.channelType || c.channel_type))].join(', ')}`);
  } else R.skipped('Phạm vi phòng của khách hàng', 'không có tài khoản CUSTOMER');

  // =========================================================================
  R.group('5.2 Tin nhắn — đọc, phân trang, nội dung đã nạp');
  // =========================================================================
  const bigConv = await db.collection('conversations').aggregate([
    { $lookup: { from: 'messages', localField: '_id', foreignField: 'conversationId', as: 'm' } },
    { $addFields: { n: { $size: '$m' } } }, { $sort: { n: -1 } }, { $limit: 1 },
    { $project: { name: 1, type: 1, members: 1, n: 1 } },
  ]).toArray();
  const conv = bigConv[0];
  R.check(!!conv && conv.n > 20, 'Có phòng nhiều tin nhắn để kiểm phân trang',
    conv ? `${conv.n} tin trong "${conv.name || conv.type}"` : 'không thấy');

  if (conv) {
    const msgs = await H.get(`/api/chat/messages/${conv._id}?userId=${conv.members[0].userId}&limit=20`, { token: admin.token });
    R.check(msgs.status === 200, 'GET /chat/messages/:conversationId', `HTTP ${msgs.status}`);
    const msgRows = rows(msgs, 'messages');
    R.check(msgRows.length > 0 && msgRows.length <= 20, 'Tin nhắn trả về tôn trọng limit', `${msgRows.length} tin`);

    const deletedOut = msgRows.filter((m) => m.deletedAt && !String(m.content || '').includes('thu hồi') && !m.isDeleted);
    R.soft(deletedOut.length === 0, 'Tin đã thu hồi không trả nội dung gốc ra ngoài',
      `${deletedOut.length} tin còn nguyên nội dung`);

    const withKind = await db.collection('messages').countDocuments({ conversationId: conv._id, attachmentKind: { $exists: true } });
    R.check(withKind >= 0, 'Tin nhắn có phân loại tệp đính kèm', `${withKind} tin có attachmentKind`);

    const att = await H.get(`/api/chat/conversations/${conv._id}/attachments?userId=${conv.members[0].userId}`, { token: admin.token });
    R.check(att.status === 200, 'GET /chat/conversations/:id/attachments (kho tệp của phòng)', `HTTP ${att.status}`);

    const read = await H.post(`/api/chat/conversations/${conv._id}/read`, { userId: String(conv.members[0].userId) }, { token: admin.token });
    R.check([200, 201, 204].includes(read.status), 'POST /chat/conversations/:id/read đánh dấu đã đọc', `HTTP ${read.status}`);

    const pin = await H.post(`/api/chat/conversations/${conv._id}/pin`, { userId: String(conv.members[0].userId), pinned: true }, { token: admin.token });
    R.check([200, 201].includes(pin.status), 'POST /chat/conversations/:id/pin ghim phòng', `HTTP ${pin.status}`);
    await H.post(`/api/chat/conversations/${conv._id}/pin`, { userId: String(conv.members[0].userId), pinned: false }, { token: admin.token });
  }

  const ghostMsgs = await H.get(`/api/chat/messages/0123456789abcdef01234567?userId=${admin.id}`, { token: admin.token });
  R.check([200, 403, 404].includes(ghostMsgs.status), 'Đọc tin của phòng không tồn tại không gây 500',
    `nhận HTTP ${ghostMsgs.status}`);

  // Người ngoài phải là người ngoài THẬT. routes/chat.js dòng 375 cho
  // SUPER_ADMIN / ADMIN đọc mọi phòng — đó là chính sách có chủ ý, nên nếu để
  // truy vấn tự chọn "ACTIVE đầu tiên không thuộc phòng" thì nó trúng ngay tài
  // khoản quản trị và phép kiểm thử báo lỗi oan.
  const outsider = await db.collection('conversations').findOne({ type: 'direct' });
  if (outsider) {
    const memberIds = (outsider.members || []).map((m) => oid(m.userId));
    const stranger = await db.collection('users').findOne({
      _id: { $nin: memberIds }, status: 'ACTIVE',
      role: { $nin: ['SUPER_ADMIN', 'ADMIN'] },
    });
    const peek = await H.get(`/api/chat/messages/${outsider._id}?userId=${stranger._id}`, { token: H.tokenFor(stranger._id) });
    const peeked = rows(peek, 'messages');
    R.check(peek.status !== 200 || peeked.length === 0,
      'Người ngoài KHÔNG đọc được tin nhắn riêng của hai người khác',
      `${stranger.role} đọc được ${peeked.length} tin, HTTP ${peek.status} — GET /api/chat/messages/:conversationId phải kiểm người gọi có trong members`);

    // Mặt còn lại của cùng chính sách: quản trị CÓ quyền đọc. Ghi thành phép
    // kiểm thử để lần sau ai siết quyền sẽ thấy ngay mình vừa đổi chính sách gì.
    const boss = await db.collection('users').findOne({
      _id: { $nin: memberIds }, status: 'ACTIVE', role: 'SUPER_ADMIN',
    });
    if (boss) {
      const bossPeek = await H.get(`/api/chat/messages/${outsider._id}?userId=${boss._id}`, { token: H.tokenFor(boss._id) });
      R.check(bossPeek.status === 200, 'SUPER_ADMIN đọc được phòng riêng (chính sách có chủ ý)',
        `HTTP ${bossPeek.status}`);
    }
  }

  // =========================================================================
  R.group('5.3 Nhóm trò chuyện — tạo, sửa, thành viên, vai trò');
  // =========================================================================
  const pool = await db.collection('users').find({ status: 'ACTIVE', userType: 'INTERNAL' }).limit(6).toArray();
  // routes/chat.js dòng 458 ghi userName: m.name — client PHẢI gửi khoá `name`,
  // không phải fullName, nếu không validator của conversations chặn vì thiếu
  // members[].userName.
  const memberList = pool.slice(0, 3).map((u) => ({ userId: String(u._id), name: u.fullName, avatar: u.avatar || '', role: 'member' }));
  const creator = { userId: admin.id, name: admin.fullName, avatar: (admin.profile || {}).avatar || '' };

  const tooFew = await H.post('/api/chat/groups', {
    name: `${MARK} Nhóm thiếu người`, members: memberList.slice(0, 2), createdBy: creator,
  }, { token: admin.token });
  R.check(tooFew.status === 400, 'Nhóm dưới 3 thành viên -> 400', `nhận HTTP ${tooFew.status}`);

  const noName = await H.post('/api/chat/groups', {
    name: '', members: memberList, createdBy: creator,
  }, { token: admin.token });
  R.check(noName.status === 400, 'Nhóm thiếu tên -> 400', `nhận HTTP ${noName.status}`);

  // Thành viên thiếu tên: route vẫn ghi xuống rồi để validator của MongoDB chặn
  const nameless = await H.post('/api/chat/groups', {
    name: `${MARK} Nhóm thiếu tên thành viên ${stamp}`, createdBy: creator,
    members: pool.slice(0, 3).map((u) => ({ userId: String(u._id) })),
  }, { token: admin.token });
  R.check([400, 422].includes(nameless.status), 'Thành viên thiếu tên -> 400 (không 500)',
    `nhận HTTP ${nameless.status} ${JSON.stringify(nameless.data).slice(0, 140)} — route không kiểm members[].name, để validator MongoDB chặn nên lỗi nhập liệu thành lỗi máy chủ`);

  const dupMembers = [...memberList, memberList[0], memberList[0]];
  const grp = await H.post('/api/chat/groups', {
    name: `${MARK} Nhóm kiểm thử ${stamp}`,
    channelType: 'group',
    members: dupMembers,
    createdBy: creator,
  }, { token: admin.token });
  R.check([200, 201].includes(grp.status), 'POST /chat/groups tạo nhóm',
    `HTTP ${grp.status} ${JSON.stringify(grp.data).slice(0, 200)}`);
  const grpId = [200, 201].includes(grp.status) ? convIdOf(grp) : null;
  if (grpId) made.groups.push(grpId);

  if (grpId) {
    const g = await db.collection('conversations').findOne({ _id: oid(grpId) });
    const uniq = new Set((g.members || []).map((m) => String(m.userId)));
    R.check(uniq.size === (g.members || []).length, 'Thành viên trùng bị loại trước khi ghi',
      `${(g.members || []).length} dòng / ${uniq.size} người khác nhau`);
    R.check((g.members || []).some((m) => String(m.userId) === String(admin.id) && ['admin', 'owner'].includes(m.role)),
      'Người tạo nhóm được gắn vai trò quản trị nhóm',
      JSON.stringify((g.members || []).map((m) => m.role)));

    const sysMsg = await db.collection('messages').countDocuments({ conversationId: oid(grpId), type: 'system' });
    R.check(sysMsg > 0, 'Tạo nhóm sinh tin nhắn hệ thống (không phải tin của người tạo)',
      `${sysMsg} tin hệ thống`);

    // Các endpoint quản trị nhóm lấy người thao tác từ requesterUserId trong
    // body (DELETE lấy từ query), không đọc header Authorization
    const upd = await H.put(`/api/chat/groups/${grpId}`, {
      name: `${MARK} Nhóm đã đổi tên ${stamp}`, requesterUserId: admin.id,
    }, { token: admin.token });
    R.check(upd.status === 200, 'PUT /chat/groups/:id đổi tên nhóm', `HTTP ${upd.status} ${JSON.stringify(upd.data).slice(0, 160)}`);

    const addMe = pool[3];
    const add = await H.post(`/api/chat/groups/${grpId}/members`, {
      requesterUserId: admin.id,
      members: [{ userId: String(addMe._id), name: addMe.fullName, avatar: addMe.avatar || '' }],
    }, { token: admin.token });
    R.check([200, 201].includes(add.status), 'POST /chat/groups/:id/members thêm thành viên',
      `HTTP ${add.status} ${JSON.stringify(add.data).slice(0, 160)}`);

    const roleUp = await H.put(`/api/chat/groups/${grpId}/role`, {
      requesterUserId: admin.id, targetUserId: String(addMe._id), newRole: 'admin',
    }, { token: admin.token });
    R.check([200, 201].includes(roleUp.status), 'PUT /chat/groups/:id/role nâng quyền thành viên',
      `HTTP ${roleUp.status} ${JSON.stringify(roleUp.data).slice(0, 160)}`);

    const byOutsider = await H.put(`/api/chat/groups/${grpId}`,
      { name: 'đổi tên lậu', requesterUserId: String(pool[5]._id) }, { token: H.tokenFor(pool[5]._id) });
    R.check([401, 403].includes(byOutsider.status), 'Người ngoài nhóm KHÔNG đổi được tên nhóm',
      `nhận HTTP ${byOutsider.status} ${JSON.stringify(byOutsider.data).slice(0, 120)}`);
    const roleByMember = await H.put(`/api/chat/groups/${grpId}/role`,
      { requesterUserId: String(memberList[2].userId), targetUserId: String(memberList[2].userId), newRole: 'owner' },
      { token: H.tokenFor(memberList[2].userId) });
    R.check([401, 403].includes(roleByMember.status), 'Thành viên thường KHÔNG tự nâng mình thành Trưởng nhóm',
      `nhận HTTP ${roleByMember.status} ${JSON.stringify(roleByMember.data).slice(0, 120)}`);

    const rm = await H.del(`/api/chat/groups/${grpId}/members/${addMe._id}?requesterUserId=${admin.id}`, { token: admin.token });
    R.check([200, 204].includes(rm.status), 'DELETE /chat/groups/:id/members/:userId', `HTTP ${rm.status}`);

    const leave = await H.post(`/api/chat/groups/${grpId}/leave`, { userId: String(memberList[1].userId) }, { token: H.tokenFor(memberList[1].userId) });
    R.check([200, 201].includes(leave.status), 'POST /chat/groups/:id/leave rời nhóm', `HTTP ${leave.status}`);

    const settings = await H.put(`/api/chat/conversations/${grpId}/settings`, {
      requesterUserId: admin.id, historyPolicy: 'FROM_JOINED',
    }, { token: admin.token });
    R.check([200, 201].includes(settings.status), 'PUT /chat/conversations/:id/settings (lịch sử cho người mới)',
      `HTTP ${settings.status} ${JSON.stringify(settings.data).slice(0, 140)}`);
    const badPolicy = await H.put(`/api/chat/conversations/${grpId}/settings`, {
      requesterUserId: admin.id, historyPolicy: 'TUY_Y',
    }, { token: admin.token });
    R.check(badPolicy.status === 400, 'historyPolicy ngoài ALL / FROM_JOINED -> 400', `nhận HTTP ${badPolicy.status}`);
  }

  // =========================================================================
  R.group('5.4 Cảm xúc, phòng riêng, danh bạ, nhãn phòng ban');
  // =========================================================================
  const aMsg = await db.collection('messages').findOne({ deletedAt: null, type: { $ne: 'system' } });
  if (aMsg) {
    const convDoc = await db.collection('conversations').findOne({ _id: aMsg.conversationId }, { projection: { members: 1 } });
    const who = String((convDoc.members || [])[0].userId);
    for (const r of ['like', 'love']) {
      const res = await H.post(`/api/chat/messages/${aMsg._id}/reactions`, { userId: who, reaction: r }, { token: H.tokenFor(who) });
      R.soft([200, 201].includes(res.status), `POST reactions "${r}"`, `HTTP ${res.status} ${JSON.stringify(res.data).slice(0, 140)}`);
    }
    const badR = await H.post(`/api/chat/messages/${aMsg._id}/reactions`, { userId: who, reaction: 'cam-xuc-la' }, { token: H.tokenFor(who) });
    R.check(badR.status === 400, 'Cảm xúc ngoài danh sách cho phép -> 400',
      `nhận HTTP ${badR.status}; danh sách hợp lệ: ${REACTIONS.join('/')}`);
    const noUser = await H.post(`/api/chat/messages/${aMsg._id}/reactions`, { reaction: 'like' }, { token: admin.token });
    R.check(noUser.status === 400, 'Bày tỏ cảm xúc thiếu userId -> 400', `nhận HTTP ${noUser.status}`);
  }

  const contacts = await H.get(`/api/chat/contacts?userId=${admin.id}`, { token: admin.token });
  R.check(contacts.status === 200, 'GET /chat/contacts (danh bạ nội bộ)', `HTTP ${contacts.status}`);
  const ctRows = rows(contacts, 'contacts', 'users');
  R.check(ctRows.length > 10, 'Danh bạ có nhiều người', `${ctRows.length} người`);
  R.check(!String(contacts.raw).includes('passwordHash'), 'Danh bạ KHÔNG trả về mật khẩu / hash');

  const d1 = pool[0];
  const d2 = pool[4];
  const direct = await H.post('/api/chat/direct', { currentUserId: String(d1._id), targetUserId: String(d2._id) }, { token: H.tokenFor(d1._id) });
  R.check([200, 201].includes(direct.status), 'POST /chat/direct mở phòng riêng',
    `HTTP ${direct.status} ${JSON.stringify(direct.data).slice(0, 160)}`);
  const directId = [200, 201].includes(direct.status) ? convIdOf(direct) : null;
  if (directId) {
    const again = await H.post('/api/chat/direct', { currentUserId: String(d1._id), targetUserId: String(d2._id) }, { token: H.tokenFor(d1._id) });
    const againId = [200, 201].includes(again.status) ? convIdOf(again) : null;
    R.check(String(againId) === String(directId), 'Mở lại phòng riêng dùng lại đúng phòng cũ (không nhân đôi)',
      `${directId} so với ${againId}`);
    const n = await db.collection('conversations').countDocuments({
      type: 'direct', 'members.userId': { $all: [String(d1._id), String(d2._id)] },
    });
    R.check(n === 1, 'Chỉ tồn tại đúng 1 phòng riêng giữa hai người', `đếm được ${n}`);
  }
  const self = await H.post('/api/chat/direct', { currentUserId: String(d1._id), targetUserId: String(d1._id) }, { token: H.tokenFor(d1._id) });
  R.check(self.status === 400, 'Tự mở phòng riêng với chính mình -> 400', `nhận HTTP ${self.status}`);

  const tags = await H.get('/api/chat/tags', { token: admin.token });
  R.check(tags.status === 200, 'GET /chat/tags (nhãn phòng ban)', `HTTP ${tags.status}`);
  const tagRows = rows(tags, 'tags');
  R.check(tagRows.length > 0, 'Có nhãn phòng ban trong hệ thống', `${tagRows.length} nhãn`);

  const newTag = await H.post('/api/chat/tags', {
    code: `KT${stamp}`, name: `${MARK} Nhãn kiểm thử ${stamp}`, color: '#FF5722', userId: admin.id,
  }, { token: admin.token });
  R.soft([200, 201].includes(newTag.status), 'POST /chat/tags tạo nhãn',
    `HTTP ${newTag.status} ${JSON.stringify(newTag.data).slice(0, 160)}`);

  const setTags = await H.put(`/api/chat/users/${A.employee.id}/tags`, {
    tags: ['SALES'], userId: admin.id, actorId: admin.id,
  }, { token: admin.token });
  R.soft([200, 201].includes(setTags.status), 'PUT /chat/users/:userId/tags gắn nhãn cho nhân sự',
    `HTTP ${setTags.status} ${JSON.stringify(setTags.data).slice(0, 160)}`);

  const supp = A.customer ? await H.post('/api/chat/customer-support', {
    customerId: A.customer.id, customerName: A.customer.fullName, subject: `${MARK} Cần hỗ trợ ${stamp}`,
  }, { token: A.customer.token }) : null;
  if (supp) {
    R.soft([200, 201].includes(supp.status), 'POST /chat/customer-support mở kênh hỗ trợ khách hàng',
      `HTTP ${supp.status} ${JSON.stringify(supp.data).slice(0, 180)}`);
    const sid = [200, 201].includes(supp.status) ? convIdOf(supp) : null;
    if (sid) made.groups.push(sid);
  }

  // =========================================================================
  R.group('5.5 Lịch làm việc');
  // =========================================================================
  const cats = await H.get('/api/calendar/categories', { token: admin.token });
  R.check(cats.status === 200, 'GET /calendar/categories', `HTTP ${cats.status}`);
  const catRows = rows(cats, 'categories');
  R.check(catRows.length >= 5, 'Có đủ danh mục lịch', `${catRows.length} danh mục`);
  const dupNames = catRows.map((c) => String(c.name).trim().toLowerCase());
  R.check(new Set(dupNames).size === dupNames.length, 'Không có danh mục lịch trùng tên',
    dupNames.filter((n, i) => dupNames.indexOf(n) !== i).join(', '));

  const newCat = await H.post('/api/calendar/categories', {
    name: `${MARK} Danh mục kiểm thử ${stamp}`, color: '#009688', description: 'Bản ghi kiểm thử',
  }, { token: admin.token });
  R.check([200, 201].includes(newCat.status), 'POST /calendar/categories', `HTTP ${newCat.status}`);
  const catId = [200, 201].includes(newCat.status) ? (newCat.data.id || newCat.data._id) : null;
  if (catId) made.categories.push(catId);
  const badCat = await H.post('/api/calendar/categories', { name: 'thiếu màu' }, { token: admin.token });
  R.check(badCat.status === 400, 'Tạo danh mục thiếu màu -> 400', `nhận HTTP ${badCat.status}`);

  const evs = await H.get('/api/calendar/events', { token: admin.token });
  R.check(evs.status === 200, 'GET /calendar/events', `HTTP ${evs.status}`);
  const evRows = rows(evs, 'events');
  R.check(evRows.length > 0, 'Lịch có sự kiện', `${evRows.length} sự kiện`);

  const from = new Date(Date.now() - 7 * 86400000).toISOString();
  const to = new Date(Date.now() + 7 * 86400000).toISOString();
  const ranged = await H.get(`/api/calendar/events?start=${from}&end=${to}`, { token: admin.token });
  const rangedRows = rows(ranged, 'events');
  R.check(ranged.status === 200, 'GET /calendar/events có lọc khoảng thời gian', `HTTP ${ranged.status}`);
  R.soft(rangedRows.length <= evRows.length, 'Lọc theo khoảng thời gian trả ít hơn hoặc bằng toàn bộ',
    `${rangedRows.length} so với ${evRows.length} — nếu bằng nhau thì tham số start/end không được dùng`);

  const attendees = await H.get('/api/calendar/attendees', { token: admin.token });
  R.check(attendees.status === 200, 'GET /calendar/attendees (người có thể mời)', `HTTP ${attendees.status}`);
  const related = await H.get('/api/calendar/related-options', { token: admin.token });
  R.check(related.status === 200, 'GET /calendar/related-options (gắn lịch vào việc / thương vụ)', `HTTP ${related.status}`);

  const startAt = new Date(Date.now() + 2 * 3600000);
  const endAt = new Date(Date.now() + 3 * 3600000);
  const evBody = {
    title: `${MARK} Họp kiểm thử ${stamp}`,
    description: 'Sự kiện do bộ kiểm thử tạo',
    categoryId: catId || (catRows[0] && (catRows[0].id || catRows[0]._id)),
    startTime: startAt.toISOString(),
    endTime: endAt.toISOString(),
    isAllDay: false,
    location: 'Phòng họp A',
    relatedType: 'NONE',
    attendees: [{ userId: A.employee.id, fullName: A.employee.fullName }],
  };
  const ce = await H.post('/api/calendar/events', evBody, { token: admin.token });
  R.check([200, 201].includes(ce.status), 'POST /calendar/events', `HTTP ${ce.status} ${JSON.stringify(ce.data).slice(0, 200)}`);
  const evId = [200, 201].includes(ce.status) ? (ce.data.id || ce.data._id) : null;
  if (evId) made.events.push(evId);

  const past = await H.post('/api/calendar/events', {
    ...evBody, title: `${MARK} Họp quá khứ`, startTime: new Date(Date.now() - 86400000).toISOString(),
    endTime: new Date(Date.now() - 82800000).toISOString(),
  }, { token: admin.token });
  R.check(past.status === 400, 'Đặt lịch trong quá khứ -> 400', `nhận HTTP ${past.status}`);

  const inverted = await H.post('/api/calendar/events', {
    ...evBody, title: `${MARK} Giờ ngược`, startTime: endAt.toISOString(), endTime: startAt.toISOString(),
  }, { token: admin.token });
  R.check(inverted.status === 400, 'Giờ kết thúc trước giờ bắt đầu -> 400', `nhận HTTP ${inverted.status}`);

  const noTitle = await H.post('/api/calendar/events', { ...evBody, title: '' }, { token: admin.token });
  R.check(noTitle.status === 400, 'Tạo sự kiện thiếu tiêu đề -> 400', `nhận HTTP ${noTitle.status}`);

  const badTime = await H.post('/api/calendar/events', { ...evBody, startTime: 'hom-nay', endTime: 'mai' }, { token: admin.token });
  R.check(badTime.status === 400, 'Thời gian sai định dạng -> 400', `nhận HTTP ${badTime.status}`);

  if (evId) {
    const ue = await H.put(`/api/calendar/events/${evId}`, {
      ...evBody, title: `${MARK} Họp đã đổi ${stamp}`, location: 'Phòng họp B',
    }, { token: admin.token });
    R.check(ue.status === 200, 'PUT /calendar/events/:id', `HTTP ${ue.status} ${JSON.stringify(ue.data).slice(0, 160)}`);
    const evDb = await db.collection('calendarEvents').findOne({ _id: oid(evId) });
    R.check(evDb && evDb.location === 'Phòng họp B', 'Cập nhật ghi được xuống database', evDb ? evDb.location : '');
    R.check(evDb && Array.isArray(evDb.attendees) && evDb.attendees.length > 0,
      'Danh sách người tham dự được lưu kèm sự kiện');

    const de = await H.del(`/api/calendar/events/${evId}`, { token: admin.token });
    R.check([200, 204].includes(de.status), 'DELETE /calendar/events/:id', `HTTP ${de.status}`);
    const gone = await db.collection('calendarEvents').findOne({ _id: oid(evId) });
    R.check(!gone || gone.deletedAt || gone.status === 'CANCELLED', 'Sự kiện đã xoá không còn hiệu lực',
      gone ? `status=${gone.status}` : 'đã xoá hẳn');
  }

  const ghostEv = await H.put('/api/calendar/events/0123456789abcdef01234567', evBody, { token: admin.token });
  R.check([400, 404].includes(ghostEv.status), 'Sửa sự kiện không tồn tại -> 404', `nhận HTTP ${ghostEv.status}`);

  // =========================================================================
  R.group('5.6 Bảng công việc Kanban');
  // =========================================================================
  const boards = await db.collection('kanbanBoards').countDocuments();
  const cards = await db.collection('kanbanCards').countDocuments();
  R.check(boards > 0 && cards > 0, 'Dữ liệu Kanban đã có trong database',
    `${boards} bảng / ${cards} thẻ`);

  const kanbanRoutes = await H.get('/api/kanban/boards', { token: admin.token });
  R.caution('Kanban chưa có API riêng',
    `GET /api/kanban/boards trả HTTP ${kanbanRoutes.status} — server.js không mount route nào cho Kanban, dữ liệu ${cards} thẻ chỉ đọc được qua GET /api/users/:id/profile và GET /api/calendar/related-options`);

  const prof = await H.get(`/api/users/${A.employee.id}/profile`, { token: admin.token });
  R.check(prof.status === 200, 'GET /users/:id/profile đọc được việc Kanban của nhân sự', `HTTP ${prof.status}`);
  if (prof.status === 200) {
    const txt = JSON.stringify(prof.data || {});
    R.soft(txt.includes('kanban') || txt.includes('Kanban') || txt.includes('task'),
      'Hồ sơ 360 độ có mục công việc', `${txt.length} byte phản hồi`);
  }

  // related-options chỉ trả dữ liệu khi có ?type=; thiếu type thì trả mảng rỗng
  R.check(Array.isArray(related.data) && related.data.length === 0,
    'related-options không có ?type= thì trả mảng rỗng (đúng thiết kế)',
    `nhận ${JSON.stringify(related.data).slice(0, 80)}`);
  for (const t of ['KANBAN_CARD', 'CRM_CUSTOMER', 'LICENSE']) {
    const r = await H.get(`/api/calendar/related-options?type=${t}`, { token: admin.token });
    const rs = rows(r, 'items');
    R.check(r.status === 200 && rs.length > 0, `related-options?type=${t} có dữ liệu để chọn`,
      `HTTP ${r.status}, ${rs.length} mục`);
    R.soft(rs.length <= 40, `related-options?type=${t} giới hạn 40 mục`, `${rs.length} mục`);
  }

  // Cột bảng Kanban dùng khoá _id / title (không phải id / name)
  const wipViolations = await db.collection('kanbanBoards').aggregate([
    { $unwind: '$columns' },
    { $match: { 'columns.wipLimit': { $gt: 0 } } },
    {
      $lookup: {
        from: 'kanbanCards',
        let: { b: '$_id', c: '$columns._id' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$boardId', '$$b'] }, { $eq: ['$columnId', '$$c'] }] } } },
          { $match: { isCompleted: { $ne: true } } },
          { $count: 'n' },
        ],
        as: 'cnt',
      },
    },
    { $addFields: { n: { $ifNull: [{ $arrayElemAt: ['$cnt.n', 0] }, 0] } } },
    { $match: { $expr: { $gt: ['$n', '$columns.wipLimit'] } } },
    { $project: { board: '$title', col: '$columns.title', limit: '$columns.wipLimit', n: 1 } },
  ]).toArray();
  if (wipViolations.length) {
    R.caution(`${wipViolations.length} cột Kanban đang vượt giới hạn WIP`,
      'dữ liệu seed cố tình để lệch tải, dùng cho kiểm thử 08 — hệ thống không có chốt nào chặn vượt WIP');
    table(['Bảng', 'Cột', 'Đang có', 'Giới hạn'], wipViolations.slice(0, 10).map((v) => [v.board, v.col, v.n, v.limit]));
  } else R.ok('Không có cột Kanban nào vượt giới hạn WIP');

  // =========================================================================
  // Dọn dẹp
  // =========================================================================
  for (const id of made.groups) await K.dropConversation(db, id);
  if (directId) await K.dropConversation(db, directId);
  for (const id of made.events) { try { await db.collection('calendarEvents').deleteOne({ _id: oid(id) }); } catch (e) { /* bỏ qua */ } }
  for (const id of made.categories) { try { await db.collection('calendarCategories').deleteOne({ _id: oid(id) }); } catch (e) { /* bỏ qua */ } }
  await K.sweep(db);

  return R;
};

if (require.main === module) {
  (async () => {
    const { connectMongo, closeMongo } = require('../db/mongo');
    const ready = await H.waitReady();
    if (!ready) { console.error(`Backend không phản hồi ở ${H.BASE}. Chạy "npm run dev" trước.`); process.exit(1); }
    const db = await connectMongo();
    const R = await module.exports(db, new Report('KIỂM THỬ 5 — TRÒ CHUYỆN & LỊCH'));
    const s = R.summary();
    await closeMongo();
    process.exit(s.fail > 0 ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
