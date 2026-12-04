/**
 * KIỂM THỬ 9 — THỜI GIAN THỰC (Socket.IO)
 *
 * Trò chuyện không gửi tin qua REST: client phát sự kiện `send_message` trên
 * Socket.IO (server.js dòng 202). Bộ này đo và kiểm đúng đường đó:
 *
 *   - độ trễ vòng tròn: từ lúc A phát tin tới lúc B nhận được
 *   - đúng người nhận: người ngoài phòng KHÔNG được nhận tin
 *   - chống giả danh: gửi tin dưới tên người khác phải bị chặn
 *   - xoá tin: chỉ người gửi xoá được tin của mình
 *   - trạng thái online / đang gõ / đã đọc
 *
 * Dùng client Socket.IO tối giản trong tests/lib/sio.js (WebSocket sẵn có của
 * Node), không thêm dependency.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { ObjectId } = require('mongodb');
const { Report, table } = require('./lib/report');
const H = require('./lib/http');
const F = require('./lib/fixtures');
const { connectAs } = require('./lib/sio');
const K = require('./lib/cleanup');

const oid = (v) => new ObjectId(String(v));
const MARK = '[KT]';
/** POST /chat/groups và /chat/direct trả id dưới khoá conversationId. */
const convIdOf = (res) => {
  const d = (res && res.data) || {};

  return d.conversationId || d.id || d._id || (d.conversation || {}).id || (d.conversation || {})._id || null;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function run(db, R = new Report('Thời gian thực')) {
  const { actors, missing } = await F.build(db);
  if (missing.length) R.caution(`Thiếu tài khoản mẫu cho vai trò: ${missing.join(', ')}`);
  const A = actors;
  const admin = A.superAdmin;
  const stamp = Date.now().toString().slice(-7);
  const sockets = [];
  const made = { convs: [], msgs: [] };

  try {
    // =======================================================================
    R.group('9.1 Kết nối & trạng thái online');
    // =======================================================================
    let s1 = null;
    try {
      s1 = await connectAs(admin.id);
      sockets.push(s1);
      R.ok(`Mở được kết nối Socket.IO (sid ${s1.sid})`);
    } catch (err) {
      R.bad('Mở kết nối Socket.IO', err.message);

      return R;
    }

    const activeUsers = await s1.once('active_users', 3000);
    R.check(!!activeUsers, 'Server gửi danh sách người đang online ngay sau khi vào',
      activeUsers ? '' : 'không nhận được sự kiện active_users trong 3 giây');
    if (activeUsers) {
      R.check((activeUsers.data || []).map(String).includes(String(admin.id)),
        'Người vừa kết nối có trong danh sách online',
        `nhận ${(activeUsers.data || []).length} người`);
      R.info(`active_users về sau ${activeUsers.ms.toFixed(1)}ms`);
    }

    const emp = A.employee;
    const statusWait = s1.once('user_status_change', 4000, (d) => String(d.userId) === String(emp.id) && d.status === 'online');
    const s2 = await connectAs(emp.id);
    sockets.push(s2);
    const statusEv = await statusWait;
    R.check(!!statusEv, 'Người thứ hai vào thì người thứ nhất được báo "online"',
      statusEv ? `sau ${statusEv.ms.toFixed(1)}ms` : 'không nhận được user_status_change');

    // =======================================================================
    R.group('9.2 Gửi & nhận tin nhắn — độ trễ vòng tròn');
    // =======================================================================
    // Ba người KHÁC NHAU: admin và A.employee có thể trùng với người đầu danh sách
    const pool = await db.collection('users').find({
      status: 'ACTIVE', userType: 'INTERNAL', _id: { $nin: [oid(admin.id), oid(emp.id)] },
    }).limit(4).toArray();
    const creator = { userId: admin.id, name: admin.fullName, avatar: '' };
    const grp = await H.post('/api/chat/groups', {
      name: `${MARK} Nhóm thời gian thực ${stamp}`,
      channelType: 'group',
      members: [
        { userId: admin.id, name: admin.fullName },
        { userId: emp.id, name: emp.fullName },
        { userId: String(pool[0]._id), name: pool[0].fullName },
      ],
      createdBy: creator,
    }, { token: admin.token });
    const convId = [200, 201].includes(grp.status) ? convIdOf(grp) : null;
    R.check(!!convId, 'Tạo được nhóm để thử gửi tin', `HTTP ${grp.status} ${JSON.stringify(grp.data).slice(0, 160)}`);
    if (convId) made.convs.push(convId);

    if (convId) {
      s1.emit('join_room', String(convId));
      s2.emit('join_room', String(convId));
      await sleep(250);

      const rtt = [];
      for (let i = 0; i < 12; i++) {
        const wait = s2.once('receive_message', 5000, (m) => String(m.content || '').includes(`rtt-${stamp}-${i}`));
        const t0 = process.hrtime.bigint();
        s1.emit('send_message', {
          conversation_id: String(convId),
          sender_id: String(admin.id),
          sender_name: admin.fullName,
          type: 'text',
          content: `${MARK} đo độ trễ rtt-${stamp}-${i}`,
          client_temp_id: `tmp-${i}`,
        });
        const got = await wait;
        if (got) rtt.push(Number(process.hrtime.bigint() - t0) / 1e6);
      }
      R.check(rtt.length === 12, 'Cả 12 tin nhắn đều tới được người nhận', `nhận ${rtt.length}/12`);
      if (rtt.length) {
        const st = H.stats(rtt);
        table(['Phép đo', 'Giá trị'], [
          ['Số mẫu', st.n], ['Trung bình', `${st.avg.toFixed(1)}ms`], ['p50', `${st.p50.toFixed(1)}ms`],
          ['p90', `${st.p90.toFixed(1)}ms`], ['p95', `${st.p95.toFixed(1)}ms`],
          ['Nhanh nhất', `${st.min.toFixed(1)}ms`], ['Chậm nhất', `${st.max.toFixed(1)}ms`],
        ]);
        R.check(st.p95 < 1000, 'Độ trễ gửi-nhận có p95 dưới 1 giây', `p95 = ${st.p95.toFixed(1)}ms`);
        R.soft(st.p95 < 200, 'Độ trễ gửi-nhận có p95 dưới 200ms', `p95 = ${st.p95.toFixed(1)}ms`);
      }

      const inDb = await db.collection('messages').countDocuments({
        conversationId: oid(convId), content: { $regex: `rtt-${stamp}` },
      });
      R.check(inDb === rtt.length, 'Mỗi tin nhận được đều có đúng một bản ghi trong database',
        `${inDb} bản ghi / ${rtt.length} tin nhận được`);

      const conv = await db.collection('conversations').findOne({ _id: oid(convId) });
      R.check(conv.lastMessage && String(conv.lastMessage.content || '').includes(`rtt-${stamp}-11`),
        'Snapshot lastMessage của phòng được cập nhật theo tin cuối',
        conv.lastMessage ? String(conv.lastMessage.content).slice(0, 60) : 'không có');

      // Tin nhắn có @nhắc tên
      const mentionWait = s2.once('mention_notification', 4000);
      s1.emit('send_message', {
        conversation_id: String(convId),
        sender_id: String(admin.id),
        sender_name: admin.fullName,
        type: 'text',
        content: `${MARK} @${emp.fullName} xem giúp việc này nhé`,
      });
      const mention = await mentionWait;
      R.check(!!mention, 'Người bị @ nhận được thông báo nhắc tên riêng',
        mention ? `sau ${mention.ms.toFixed(1)}ms` : 'không nhận được mention_notification');
      if (mention) {
        R.check(String(mention.data.conversationId) === String(convId),
          'Thông báo nhắc tên chỉ rõ phòng nào');
      }
      const mentionDoc = await db.collection('messages').findOne({
        conversationId: oid(convId), content: { $regex: 'xem giúp việc này' },
      });
      R.check(mentionDoc && Array.isArray(mentionDoc.mentions) && mentionDoc.mentions.includes(String(emp.id)),
        'Danh sách mentions do SERVER tự phân tích, lưu đúng userId',
        mentionDoc ? JSON.stringify(mentionDoc.mentions) : 'không thấy tin');

      // =====================================================================
      R.group('9.3 Chống giả danh & chống nghe lén');
      // =====================================================================
      const impErr = s1.once('message_error', 3000);
      s1.emit('send_message', {
        conversation_id: String(convId),
        sender_id: String(emp.id), // gửi dưới danh nghĩa người khác
        sender_name: emp.fullName,
        type: 'text',
        content: `${MARK} tin giả danh ${stamp}`,
      });
      const impRes = await impErr;
      R.check(!!impRes, 'Gửi tin dưới danh nghĩa người khác bị chặn',
        impRes ? `lý do: ${impRes.data.error}` : 'KHÔNG bị chặn — server nhận tin với sender_id của người khác');
      const faked = await db.collection('messages').countDocuments({
        conversationId: oid(convId), content: { $regex: `tin giả danh ${stamp}` },
      });
      R.check(faked === 0, 'Tin giả danh không được ghi vào database', `${faked} bản ghi`);

      const outsider = await db.collection('users').findOne({
        status: 'ACTIVE', _id: { $nin: [oid(admin.id), oid(emp.id), pool[0]._id] },
      });
      const sOut = await connectAs(outsider._id);
      sockets.push(sOut);
      sOut.emit('join_room', String(convId)); // cố vào phòng không phải của mình
      await sleep(250);
      const leakWait = sOut.once('receive_message', 2500, (m) => String(m.content || '').includes(`ro-ri-${stamp}`));
      s1.emit('send_message', {
        conversation_id: String(convId),
        sender_id: String(admin.id),
        sender_name: admin.fullName,
        type: 'text',
        content: `${MARK} tin nội bộ ro-ri-${stamp}`,
      });
      const leak = await leakWait;
      R.check(!leak, 'Người ngoài phòng dù tự join_room cũng KHÔNG nhận được tin',
        leak ? `nhận được nội dung: ${String(leak.data.content).slice(0, 60)}` : '');

      const notMember = s1.once('message_error', 3000);
      sOut.emit('send_message', {
        conversation_id: String(convId),
        sender_id: String(outsider._id),
        sender_name: outsider.fullName,
        type: 'text',
        content: `${MARK} chen ngang ${stamp}`,
      });
      await sleep(600);
      const intruded = await db.collection('messages').countDocuments({
        conversationId: oid(convId), content: { $regex: `chen ngang ${stamp}` },
      });
      R.check(intruded === 0, 'Người ngoài phòng không gửi được tin vào phòng', `${intruded} bản ghi`);
      void notMember;

      // =====================================================================
      R.group('9.4 Xoá tin, đang gõ, đã đọc');
      // =====================================================================
      const mine = await db.collection('messages').findOne({
        conversationId: oid(convId), 'sender.id': String(admin.id), deletedAt: null,
      });
      if (mine) {
        s2.emit('delete_message', { message_id: String(mine._id), conversation_id: String(convId), user_id: String(emp.id) });
        await sleep(500);
        const after = await db.collection('messages').findOne({ _id: mine._id });
        R.check(!after.deletedAt, 'Người khác KHÔNG xoá được tin của mình',
          after.deletedAt ? 'tin đã bị người khác xoá' : '');

        s1.emit('delete_message', { message_id: String(mine._id), conversation_id: String(convId), user_id: String(admin.id) });
        await sleep(500);
        const after2 = await db.collection('messages').findOne({ _id: mine._id });
        R.check(!!after2.deletedAt, 'Người gửi xoá được tin của chính mình (xoá mềm)',
          after2.deletedAt ? '' : 'tin vẫn chưa bị xoá');
      } else R.skipped('Xoá tin nhắn', 'không tìm thấy tin nào của người gửi');

      const typingWait = s2.once('display_typing', 3000);
      s1.emit('typing', { conversation_id: String(convId), user_id: String(admin.id), user_name: admin.fullName });
      const typing = await typingWait;
      R.check(!!typing, 'Sự kiện "đang gõ" tới được người khác trong phòng',
        typing ? `sau ${typing.ms.toFixed(1)}ms` : 'không nhận được display_typing');

      const stopWait = s2.once('hide_typing', 3000);
      s1.emit('stop_typing', { conversation_id: String(convId), user_id: String(admin.id), user_name: admin.fullName });
      R.check(!!(await stopWait), 'Sự kiện "ngừng gõ" tới được người khác trong phòng');

      const readWait = s2.once('conversation_read', 3000);
      s2.emit('mark_read', { conversation_id: String(convId), user_id: String(emp.id) });
      const readEv = await readWait;
      R.check(!!readEv, 'Đánh dấu đã đọc có phản hồi về cho chính người đọc',
        readEv ? `sau ${readEv.ms.toFixed(1)}ms` : 'không nhận được conversation_read');
      const convAfter = await db.collection('conversations').findOne({ _id: oid(convId) });
      const mRec = (convAfter.members || []).find((m) => String(m.userId) === String(emp.id));
      R.check(mRec && mRec.lastReadAt, 'Mốc đã đọc được ghi vào bản ghi thành viên',
        mRec ? String(mRec.lastReadAt) : 'không thấy thành viên');

      // =====================================================================
      R.group('9.5 Tải thời gian thực — nhiều tin liên tiếp');
      // =====================================================================
      const N = 60;
      const seen = [];
      s2.on('receive_message', (m) => {
        if (String(m.content || '').includes(`burst-${stamp}`)) seen.push(Date.now());
      });
      const tStart = Date.now();
      for (let i = 0; i < N; i++) {
        s1.emit('send_message', {
          conversation_id: String(convId),
          sender_id: String(admin.id),
          sender_name: admin.fullName,
          type: 'text',
          content: `${MARK} burst-${stamp}-${i}`,
        });
      }
      for (let w = 0; w < 60 && seen.length < N; w++) await sleep(100);
      const tEnd = Date.now();
      R.check(seen.length === N, `${N} tin nhắn gửi liên tiếp đều tới đủ`, `nhận ${seen.length}/${N}`);
      R.info(`Gửi ${N} tin liên tiếp: ${tEnd - tStart}ms, ${((seen.length / (tEnd - tStart)) * 1000).toFixed(0)} tin/giây`);

      const savedBurst = await db.collection('messages').countDocuments({
        conversationId: oid(convId), content: { $regex: `burst-${stamp}` },
      });
      R.check(savedBurst === N, 'Mọi tin trong loạt đều được ghi vào database (không mất, không nhân đôi)',
        `${savedBurst}/${N} bản ghi`);

      const orderDb = await db.collection('messages').find({
        conversationId: oid(convId), content: { $regex: `burst-${stamp}` },
      }).sort({ createdAt: 1, _id: 1 }).project({ content: 1 }).toArray();
      const idx = orderDb.map((m) => Number(String(m.content).split('-').pop()));
      const ordered = idx.every((v, i) => i === 0 || v >= idx[i - 1]);
      R.soft(ordered, 'Thứ tự tin nhắn trong database giữ đúng thứ tự gửi',
        `thứ tự nhận được: ${idx.slice(0, 12).join(',')}...`);

      // =====================================================================
      R.group('9.6 Nhiều kết nối cùng lúc');
      // =====================================================================
      const many = [];
      const manyUsers = await db.collection('users').find({ status: 'ACTIVE' }).limit(25).toArray();
      const t0m = Date.now();
      for (const u of manyUsers) {
        try { many.push(await connectAs(u._id, 6000)); } catch (e) { /* đếm ở dưới */ }
      }
      sockets.push(...many);
      const connectMs = Date.now() - t0m;
      R.check(many.length === manyUsers.length, `Mở được ${manyUsers.length} kết nối Socket.IO đồng thời`,
        `thành công ${many.length}/${manyUsers.length}`);
      R.info(`${many.length} kết nối mở trong ${connectMs}ms (${(connectMs / Math.max(many.length, 1)).toFixed(1)}ms mỗi kết nối)`);

      const stillAlive = many.filter((s) => s.connected).length;
      R.check(stillAlive === many.length, 'Mọi kết nối vẫn còn sống sau khi mở xong',
        `còn ${stillAlive}/${many.length}`);

      // Một tin nhắn trong khi 25 kết nối đang mở: độ trễ có xấu đi không
      const loadRtt = [];
      for (let i = 0; i < 6; i++) {
        const wait = s2.once('receive_message', 5000, (m) => String(m.content || '').includes(`load-${stamp}-${i}`));
        const t0 = process.hrtime.bigint();
        s1.emit('send_message', {
          conversation_id: String(convId),
          sender_id: String(admin.id),
          sender_name: admin.fullName,
          type: 'text',
          content: `${MARK} load-${stamp}-${i}`,
        });
        const got = await wait;
        if (got) loadRtt.push(Number(process.hrtime.bigint() - t0) / 1e6);
      }
      if (loadRtt.length) {
        const st = H.stats(loadRtt);
        R.info(`Độ trễ khi đang có ${many.length + 3} kết nối: avg ${st.avg.toFixed(1)}ms, p95 ${st.p95.toFixed(1)}ms, max ${st.max.toFixed(1)}ms`);
        R.check(st.p95 < 1500, `Độ trễ vẫn dưới 1,5 giây khi có ${many.length + 3} kết nối mở`,
          `p95 = ${st.p95.toFixed(1)}ms`);
      }
    }
  } finally {
    for (const s of sockets) s.close();
    await sleep(300);
    for (const id of made.convs) await K.dropConversation(db, id);
    await K.sweep(db);
  }

  return R;
};

if (require.main === module) {
  (async () => {
    const { connectMongo, closeMongo } = require('../db/mongo');
    const ready = await H.waitReady();
    if (!ready) { console.error(`Backend không phản hồi ở ${H.BASE}. Chạy "npm run dev" trước.`); process.exit(1); }
    const db = await connectMongo();
    const R = await module.exports(db, new Report('KIỂM THỬ 9 — THỜI GIAN THỰC'));
    const s = R.summary();
    await closeMongo();
    process.exit(s.fail > 0 ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(1); });
}
