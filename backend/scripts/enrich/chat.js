/**
 * Phân hệ CHAT NỘI BỘ
 *   conversations  kênh chung, kênh phòng ban, nhóm dự án, chat 1-1,
 *                  và kênh hỗ trợ khách hàng (channelType customer_support)
 *   messages       tin text / media / file / location / system, có @mention,
 *                  reaction, tin đã xoá mềm, và tin SAU mốc lastReadAt của
 *                  một số thành viên để badge chưa đọc có số thật
 *
 * Dùng chính buildMessage() / lastMessageSnapshot() của services/chat.js nên
 * dữ liệu sinh ra giống hệt tin do người dùng gửi thật: mentions do server
 * parse, attachmentKind tính sẵn, lastMessage là tin chưa xoá mới nhất.
 */
const { ObjectId } = require('mongodb');
const L = require('./lib');
const { buildMessage, buildSystemMessage, lastMessageSnapshot } = require('../../services/chat');

const SMALL_TALK = [
  'Mọi người xem giúp mình phần này với nhé.',
  'Đã cập nhật lên nhánh chính rồi, mọi người pull về nha.',
  'Hôm nay mình có hẹn với khách lúc 14h, ai cần gấp thì nhắn trước giúp.',
  'Bên khách vừa phản hồi, họ đồng ý lịch demo thứ Năm tuần sau.',
  'Báo cáo tuần mình để trong thư mục chung rồi nhé.',
  'Phần đăng nhập đang bị lỗi khi để trống mật khẩu, mình sửa xong sẽ báo lại.',
  'Số liệu quý này tăng 12% so với quý trước, khá ổn.',
  'Cho mình xin file hợp đồng mẫu mới nhất với.',
  'Máy chủ vừa khởi động lại xong, mọi người thử truy cập lại giúp.',
  'Ai còn giữ key bản quyền của máy LAP-2026-014 không ạ?',
  'Nhắc cả nhà: thứ Sáu này họp tổng kết tháng lúc 16h.',
  'Mình đã thu hồi license của bạn vừa nghỉ việc, đã hoàn key về kho.',
  'Khách hỏi bên mình có hỗ trợ triển khai nội bộ không, mình trả lời là có đúng chứ?',
  'Phiếu bàn giao của bạn mới vào mình để trên bàn phòng IT nhé.',
  'Đang chờ kế toán xác nhận công nợ trước khi gửi báo giá.',
  'Bản cập nhật vừa đẩy lên đã sửa lỗi tải danh sách chậm.',
  'Mình vừa thêm 20 key Windows vào kho, mọi người cứ lấy theo phiếu.',
  'Lịch bảo trì máy chủ cuối tuần này, dự kiến mất khoảng 2 giờ.',
];
const MEDIA_FILES = [
  ['anh-giao-dien-moi.png', 'image/png', 'media'],
  ['so-do-kien-truc.jpg', 'image/jpeg', 'media'],
  ['demo-tinh-nang.mp4', 'video/mp4', 'media'],
  ['bao-gia-thang-nay.pdf', 'application/pdf', 'file'],
  ['hop-dong-mau.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'file'],
  ['danh-sach-thiet-bi.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'file'],
  ['bien-ban-hop.pdf', 'application/pdf', 'file'],
];
const LINKS = [
  'Tài liệu tham khảo: https://learn.microsoft.com/vi-vn/microsoft-365/',
  'Mọi người xem thử https://datvietso.vn/giai-phap-crm nhé',
  'Trang theo dõi tiến độ: www.datvietso.vn/kanban',
];

module.exports = async function enrichChat({ db, C }) {
  L.log('\n[4] CHAT NỘI BỘ');

  const users = await C('users').find({}).toArray();
  const internal = users.filter((u) => u.employee && u.status === 'ACTIVE' && u.employee.status !== 'RESIGNED');
  const customers = users.filter((u) => u.role === 'CUSTOMER' && u.status === 'ACTIVE');
  const accounts = await C('crmCustomers').find({}).limit(40).toArray();
  const admin = internal.find((u) => u.role === 'SUPER_ADMIN') || internal[0];
  const deptOf = (u) => ((u.employee || {}).department || {}).code;

  const byDept = {};
  for (const u of internal) {
    const d = deptOf(u);
    if (!d) continue;
    (byDept[d] = byDept[d] || []).push(u);
  }

  const asMember = (u, role = 'member', joinedAt = L.dAgo(200)) => ({
    userId: String(u._id),
    userName: u.fullName,
    avatar: u.avatar || null,
    role,
    joinedAt,
    // Mốc đã đọc: một phần thành viên cố ý đọc dở để badge chưa đọc có số thật
    lastReadAt: L.chance(0.45) ? L.dAgo(L.ri(1, 14)) : L.NOW,
  });

  await L.wipe(db, ['conversations', 'messages']);

  const convs = [];
  const msgs = [];

  /** Rải n tin nhắn vào một phòng theo thời gian tăng dần, trả về tin cuối chưa xoá. */
  function fillRoom(conv, count, opts = {}) {
    const members = conv.members;
    const speakers = members.filter((m) => m.userId !== 'system');
    if (!speakers.length) return null;
    let when = new Date(conv.createdAt.getTime() + L.ri(1, 6) * 3600000);
    let lastAlive = null;

    for (let i = 0; i < count; i++) {
      when = new Date(when.getTime() + L.ri(4, 900) * 60000);
      if (when > L.NOW) when = L.dAgo(L.ri(0, 2));
      const m = L.pick(speakers);
      const sender = { id: m.userId, name: m.userName, avatar: m.avatar };

      const r = L.rnd();
      let doc;
      if (r < 0.62) {
        // Văn bản, trong đó ~12% có @mention người thật trong phòng
        let content = L.pick(opts.texts || SMALL_TALK);
        if (L.chance(0.12)) {
          const target = L.pick(speakers.filter((s) => s.userId !== m.userId) || speakers);
          if (target) content = `@${target.userName} ${content}`;
        } else if (L.chance(0.03)) {
          content = `@all ${content}`;
        }
        doc = buildMessage({ conversationId: conv._id, sender, type: 'text', content, members, createdAt: when });
      } else if (r < 0.74) {
        const [filename, mimetype, type] = L.pick(MEDIA_FILES);
        doc = buildMessage({
          conversationId: conv._id, sender, type,
          content: `/uploads/${Date.now() % 100000}-${filename}`,
          metadata: { filename, mimetype, size: L.ri(40, 9000) * 1024 },
          members, createdAt: when,
        });
      } else if (r < 0.79) {
        doc = buildMessage({
          conversationId: conv._id, sender, type: 'text',
          content: L.pick(LINKS), members, createdAt: when,
        });
      } else if (r < 0.82) {
        doc = buildMessage({
          conversationId: conv._id, sender, type: 'location',
          content: 'Văn phòng khách hàng',
          metadata: { lat: 10.7 + L.rnd(), lng: 106.6 + L.rnd(), address: L.diaChi() },
          members, createdAt: when,
        });
      } else {
        let content = L.pick(opts.texts || SMALL_TALK);
        doc = buildMessage({ conversationId: conv._id, sender, type: 'text', content, members, createdAt: when });
      }

      // Cảm xúc: tối đa 4 người, mỗi người một loại khác nhau trên cùng tin
      if (L.chance(0.22)) {
        const reactors = L.pickN(speakers, L.ri(1, Math.min(4, speakers.length)));
        doc.reactions = reactors.map((rr) => ({
          userId: rr.userId,
          reaction: L.pick(['like', 'love', 'haha', 'wow', 'sad', 'angry']),
          createdAt: new Date(when.getTime() + L.ri(1, 60) * 60000),
        }));
      }

      // ~4% tin đã xoá mềm — lastMessage phải bỏ qua những tin này
      if (L.chance(0.04)) {
        doc.deletedAt = new Date(when.getTime() + L.ri(1, 48) * 3600000);
      } else {
        lastAlive = doc;
      }

      msgs.push(doc);
    }

    return lastAlive;
  }

  function addRoom(conv, msgCount, opts) {
    convs.push(conv);
    const last = fillRoom(conv, msgCount, opts);
    conv.lastMessage = lastMessageSnapshot(last);
    conv.updatedAt = last ? last.createdAt : conv.createdAt;
  }

  // -------------------------------------------------------------------------
  // 4.1 Kênh chung toàn công ty
  // -------------------------------------------------------------------------
  const generalMembers = internal.map((u, i) => asMember(u, i === 0 ? 'owner' : (['SUPER_ADMIN', 'ADMIN'].includes(u.role) ? 'admin' : 'member'), L.dAgo(L.ri(100, 600))));
  const generalId = new ObjectId();
  const generalCreated = L.dAgo(600);
  addRoom({
    _id: generalId,
    type: 'group',
    channelType: 'general',
    departmentTag: null,
    historyPolicy: 'ALL',
    customerId: null,
    name: 'Thông Báo Toàn Công Ty',
    avatar: null,
    pinnedBy: internal.slice(0, 6).map((u) => String(u._id)),
    createdBy: String(admin._id),
    members: generalMembers,
    lastMessage: null,
    createdAt: generalCreated,
    updatedAt: generalCreated,
  }, L.n(160), {
    texts: [
      'Thông báo: công ty nghỉ lễ theo quy định, lịch trực đã gửi qua email.',
      'Chúc mừng phòng Kinh doanh vượt chỉ tiêu tháng này!',
      'Nhắc cả nhà cập nhật mật khẩu hệ thống trước cuối tuần.',
      'Lịch khám sức khoẻ định kỳ sẽ diễn ra trong hai ngày tới.',
      'Từ tuần sau, phiếu bàn giao thiết bị sẽ ký trực tiếp trên hệ thống.',
      'Phòng Hành chính thông báo thay đổi giờ xe đưa rước.',
      'Đã mở cổng đăng ký khoá đào tạo sản phẩm mới trên mục Sản phẩm.',
    ],
  });

  // -------------------------------------------------------------------------
  // 4.2 Kênh theo phòng ban
  // -------------------------------------------------------------------------
  for (const [code, members] of Object.entries(byDept)) {
    if (!members.length) continue;
    const lead = members.find((u) => ['DEPT_MANAGER', 'IT_LEAD', 'ADMIN', 'SUPER_ADMIN', 'HR_MANAGER'].includes(u.role)) || members[0];
    const created = L.dAgo(L.ri(200, 500));
    addRoom({
      _id: new ObjectId(),
      type: 'group',
      channelType: 'department',
      departmentTag: code,
      historyPolicy: 'ALL',
      customerId: null,
      name: `Kênh ${((members[0].employee || {}).department || {}).name || code}`,
      avatar: null,
      pinnedBy: members.slice(0, 2).map((u) => String(u._id)),
      createdBy: String(lead._id),
      members: members.map((u) => asMember(u, String(u._id) === String(lead._id) ? 'owner' : 'member', created)),
      lastMessage: null,
      createdAt: created,
      updatedAt: created,
    }, L.n(90));
  }

  // -------------------------------------------------------------------------
  // 4.3 Nhóm dự án liên phòng ban (có tin hệ thống đúng như khi tạo nhóm thật)
  // -------------------------------------------------------------------------
  const PROJECTS = [
    'Dự án Triển khai CRM cho Sao Mai',
    'Dự án Chuẩn hoá Kho Bản Quyền 2026',
    'Dự án Nâng cấp Hạ tầng Máy chủ',
    'Nhóm Xử lý Sự cố Khẩn',
    'Dự án Di trú Dữ liệu Khách hàng cũ',
    'Nhóm Chuẩn bị Hồ sơ Thầu Quý này',
    'Dự án Đào tạo Sản phẩm cho Sales',
    'Nhóm Rà soát Tuân thủ Bản quyền',
  ];
  for (const title of PROJECTS.slice(0, L.n(8))) {
    const crew = L.pickN(internal, L.ri(4, 9));
    if (crew.length < 2) continue;
    const owner = crew[0];
    const created = L.dAgo(L.ri(30, 220));
    const conv = {
      _id: new ObjectId(),
      type: 'group',
      channelType: 'group',
      departmentTag: null,
      historyPolicy: L.chance(0.3) ? 'FROM_JOINED' : 'ALL',
      customerId: null,
      name: title,
      avatar: null,
      pinnedBy: L.chance(0.5) ? [String(owner._id)] : [],
      createdBy: String(owner._id),
      members: crew.map((u, i) => asMember(u, i === 0 ? 'owner' : (i === 1 ? 'admin' : 'member'), created)),
      lastMessage: null,
      createdAt: created,
      updatedAt: created,
    };
    convs.push(conv);
    // Tin hệ thống mở đầu, giống hệt luồng tạo nhóm qua REST
    msgs.push(buildSystemMessage(conv._id, `${owner.fullName} đã tạo nhóm "${title}"`, created));
    for (const u of crew.slice(1)) {
      msgs.push(buildSystemMessage(conv._id, `${owner.fullName} đã thêm ${u.fullName} vào nhóm`, new Date(created.getTime() + L.ri(1, 50) * 60000)));
    }
    if (L.chance(0.4)) {
      msgs.push(buildSystemMessage(conv._id, `${owner.fullName} đã đổi vai trò của ${crew[1].fullName} thành quản trị nhóm`, new Date(created.getTime() + L.ri(2, 20) * 3600000)));
    }
    const last = fillRoom(conv, L.n(70));
    conv.lastMessage = lastMessageSnapshot(last);
    conv.updatedAt = last ? last.createdAt : created;
  }

  // -------------------------------------------------------------------------
  // 4.4 Kênh hỗ trợ khách hàng
  // -------------------------------------------------------------------------
  const csStaff = (byDept.CS || []).concat(byDept.SALES || []).slice(0, 10);
  const supportPairs = Math.min(L.n(14), Math.max(1, customers.length));
  for (let i = 0; i < supportPairs; i++) {
    const cust = customers[i % customers.length];
    const acc = accounts.length ? accounts[i % accounts.length] : null;
    const agents = L.pickN(csStaff.length ? csStaff : internal, L.ri(1, 3));
    const created = L.dAgo(L.ri(10, 180));
    addRoom({
      _id: new ObjectId(),
      type: 'group',
      channelType: 'customer_support',
      departmentTag: 'CS',
      historyPolicy: 'FROM_JOINED',
      customerId: acc ? acc._id : null,
      name: `Hỗ trợ — ${acc ? acc.companyName : cust.fullName}`,
      avatar: null,
      pinnedBy: [],
      createdBy: String((agents[0] || admin)._id),
      members: [
        asMember(agents[0] || admin, 'owner', created),
        ...agents.slice(1).map((a) => asMember(a, 'admin', created)),
        asMember(cust, 'member', created),
      ],
      lastMessage: null,
      createdAt: created,
      updatedAt: created,
    }, L.n(40), {
      texts: [
        'Chào anh/chị, bên em đã tiếp nhận yêu cầu và đang kiểm tra ạ.',
        'Em vừa gửi key bản quyền qua email công ty mình, anh/chị kiểm tra giúp em nhé.',
        'Hệ thống bên em báo license đã kích hoạt thành công rồi ạ.',
        'Anh/chị cho em xin ảnh màn hình lỗi để bên em kiểm tra nhanh hơn.',
        'Bên mình muốn gia hạn thêm 10 tài khoản cho đợt tuyển mới.',
        'Cảm ơn anh/chị, em sẽ báo lại ngay khi có kết quả từ phòng kỹ thuật.',
        'Dạ, hợp đồng bảo trì của mình còn hiệu lực đến cuối năm ạ.',
        'Em đã tạo phiếu yêu cầu, mã phiếu là REQ của năm nay, anh/chị theo dõi trên hệ thống nhé.',
      ],
    });
  }

  // -------------------------------------------------------------------------
  // 4.5 Chat 1-1
  // -------------------------------------------------------------------------
  const seenPair = new Set();
  const nDirect = L.n(70);
  for (let i = 0; i < nDirect; i++) {
    const [a, b] = L.pickN(internal, 2);
    if (!a || !b) continue;
    const key = [String(a._id), String(b._id)].sort().join('|');
    if (seenPair.has(key)) continue;
    seenPair.add(key);
    const created = L.dAgo(L.ri(1, 300));
    addRoom({
      _id: new ObjectId(),
      type: 'direct',
      channelType: 'direct',
      departmentTag: null,
      historyPolicy: 'ALL',
      customerId: null,
      name: null,
      avatar: null,
      pinnedBy: L.chance(0.2) ? [String(a._id)] : [],
      createdBy: String(a._id),
      members: [asMember(a, 'member', created), asMember(b, 'member', created)],
      lastMessage: null,
      createdAt: created,
      updatedAt: created,
    }, L.n(25));
  }

  await L.bulkInsert(C('conversations'), convs, 'conversations');
  await L.bulkInsert(C('messages'), msgs, 'messages');

  const mentionCount = msgs.filter((m) => (m.mentions || []).length > 0).length;
  const deletedCount = msgs.filter((m) => m.deletedAt).length;
  const attachCount = msgs.filter((m) => m.attachmentKind).length;
  L.log(`    có @mention: ${mentionCount} · đã xoá mềm: ${deletedCount} · có đính kèm/liên kết: ${attachCount}`);

  return { convs, msgCount: msgs.length };
};
