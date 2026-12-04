/**
 * Phân hệ ĐIỀU PHỐI CÔNG VIỆC & LỊCH
 *   kanbanBoards        bảng theo phòng ban + bảng điều phối khách hàng,
 *                       mỗi bảng 4-5 cột có WIP limit và bộ nhãn riêng
 *   kanbanCards         thẻ việc trải đủ 4 mức ưu tiên, có người nhận,
 *                       checklist, bình luận, tệp đính kèm, thẻ quá hạn
 *   calendarCategories  nhóm sự kiện
 *   calendarEvents      sự kiện quanh tháng hiện tại, có lời mời (đủ 4 trạng
 *                       thái phản hồi), lịch lặp, và liên kết nghiệp vụ tới
 *                       Kanban / Deal / Khách hàng / Bảo trì / License
 *
 * Phân bổ thẻ Kanban CỐ Ý lệch: một vài người nhận nhiều thẻ hơn hẳn, để phần
 * kiểm thử work balancing có cái mà phát hiện.
 */
const { ObjectId } = require('mongodb');
const L = require('./lib');

const CARD_TITLES = {
  TECH: [
    'Sửa lỗi tải danh sách chậm khi dữ liệu lớn',
    'Viết lại truy vấn tổng hợp báo cáo CRM',
    'Bổ sung index cho bảng hoạt động thương vụ',
    'Nâng cấp thư viện kết nối MongoDB',
    'Tách tầng nghiệp vụ khỏi route chat',
    'Thêm kiểm tra đầu vào cho API tạo thương vụ',
    'Chuẩn hoá xử lý lỗi trả về cho frontend',
    'Dọn mã nguồn trùng lặp ở phân hệ tài sản',
  ],
  IT: [
    'Cấp phát 15 license Microsoft 365 cho nhân sự mới',
    'Nhập 20 key Windows 11 Pro vào kho',
    'Thu hồi thiết bị của nhân sự đã nghỉ việc',
    'Rà soát phiếu chờ xác nhận quá 3 ngày',
    'Lên lịch bảo trì máy chủ cuối tuần',
    'Thay SSD cho máy LAP-2026-031',
    'Đổi mật khẩu tài khoản dùng chung sau thu hồi',
    'Kiểm kê thiết bị tồn kho phòng IT',
  ],
  SALES: [
    'Gửi báo giá cho khách hàng mới tiếp nhận',
    'Chuẩn bị bản demo theo quy trình của khách',
    'Theo dõi deal đang đàm phán quá 20 ngày',
    'Gọi lại nhóm lead chưa liên hệ được',
    'Soạn hồ sơ năng lực cho gói hạ tầng',
    'Chốt điều khoản thanh toán với phòng kế toán',
    'Cập nhật cây ra quyết định của khách lớn',
  ],
  CS: [
    'Xử lý ticket khách báo không đăng nhập được',
    'Hướng dẫn khách tự gia hạn license',
    'Tổng hợp phản hồi sản phẩm tuần này',
    'Gọi khảo sát mức độ hài lòng sau triển khai',
  ],
  HR: [
    'Hoàn tất hồ sơ nhân sự mới vào tháng này',
    'Chốt bảng chấm công kỳ trước',
    'Lên kế hoạch đào tạo nội bộ quý tới',
    'Xử lý đơn phép còn tồn chưa duyệt',
  ],
  ACC: [
    'Đối soát công nợ khách hàng quá hạn',
    'Xuất hoá đơn cho hợp đồng vừa chốt',
    'Kiểm tra chi phí thuê bao bản quyền tháng này',
  ],
  MKT: [
    'Viết nội dung giới thiệu phân hệ CRM',
    'Chuẩn bị tài liệu cho hội thảo khách hàng',
    'Tối ưu trang đích thu lead',
  ],
  QA: [
    'Viết bộ kiểm thử cho luồng cấp phát license',
    'Kiểm thử hồi quy phân hệ chat',
    'Rà soát lỗi phân quyền theo vai trò',
  ],
};

const CHECKLIST_ITEMS = [
  'Xác nhận yêu cầu với người đề xuất',
  'Chuẩn bị dữ liệu / tài liệu liên quan',
  'Thực hiện và tự kiểm tra',
  'Nhờ người thứ hai rà soát',
  'Cập nhật trạng thái và báo lại',
  'Lưu hồ sơ vào thư mục chung',
];

const CARD_COMMENTS = [
  'Mình đã làm xong phần đầu, còn chờ dữ liệu từ phòng kế toán.',
  'Việc này phụ thuộc thẻ bên cạnh, nên để sau nhé.',
  'Đã trao đổi với khách, họ đồng ý lùi một ngày.',
  'Cần thêm người hỗ trợ, thẻ này nhiều hơn dự kiến.',
  'Đã xong, mời anh/chị kiểm tra lại giúp.',
  'Ưu tiên cao, làm trước các thẻ còn lại trong cột.',
];

/**
 * Giữ nguyên 4 nhóm sẵn có của db/seed.js rồi mở rộng thêm 5 nhóm, thay vì tạo
 * bộ tên mới trùng nghĩa ("Họp nội bộ" bên cạnh "Cuộc Họp Nội Bộ").
 */
const CAL_CATEGORIES = [
  ['Cuộc Họp Nội Bộ', '#7367F0', 'Họp phòng, họp dự án, họp giao ban'],
  ['Họp Với Khách Hàng', '#28C76F', 'Khảo sát, demo, đàm phán, ký kết'],
  ['Hạn Chót Dự Án', '#EA5455', 'Mốc bàn giao và hạn chót cam kết'],
  ['Sự Kiện & Kỷ Niệm', '#FF9F43', 'Lịch nghỉ, sự kiện gắn kết nội bộ'],
  ['Triển Khai & Bàn Giao', '#00CFE8', 'Lắp đặt, cấu hình, bàn giao thiết bị'],
  ['Bảo Trì Hệ Thống', '#FF4C51', 'Bảo trì máy chủ, thiết bị mạng'],
  ['Đào Tạo', '#00BAD1', 'Đào tạo nội bộ và đào tạo khách hàng'],
  ['Hạn Bản Quyền', '#9C27B0', 'Mốc hết hạn license cần gia hạn'],
  ['Tuyển Dụng & Nhân Sự', '#16B1FF', 'Phỏng vấn, onboarding, đánh giá'],
];

module.exports = async function enrichWork({ db, C }) {
  L.log('\n[5] KANBAN & LỊCH LÀM VIỆC');

  const users = await C('users').find({}).toArray();
  const internal = users.filter((u) => u.employee && u.status === 'ACTIVE' && u.employee.status !== 'RESIGNED');
  const admin = internal.find((u) => u.role === 'SUPER_ADMIN') || internal[0];
  const deptOf = (u) => ((u.employee || {}).department || {}).code;
  const depts = await C('departments').find({}).toArray();
  const deptBy = Object.fromEntries(depts.map((d) => [d.code, d]));

  const deals = await C('crmDeals').find({}).limit(120).toArray();
  const accounts = await C('crmCustomers').find({}).limit(60).toArray();
  const licReqs = await C('licenseRequests').find({}).limit(80).toArray();
  const maints = await C('assetMaintenances').find({}).limit(60).toArray();

  const byDept = {};
  for (const u of internal) {
    const d = deptOf(u);
    if (d) (byDept[d] = byDept[d] || []).push(u);
  }

  await L.wipe(db, ['kanbanBoards', 'kanbanCards', 'calendarEvents']);

  // =========================================================================
  // 5.1 Bảng Kanban
  // =========================================================================
  const COLSETS = {
    dev: [['Backlog', '#A8AAAE', 0], ['Đang làm', '#FF9F43', 4], ['Chờ kiểm thử', '#00CFE8', 3], ['Chờ duyệt', '#7367F0', 3], ['Hoàn thành', '#28C76F', 0]],
    ops: [['Mới tiếp nhận', '#7367F0', 10], ['Đang xử lý', '#FF9F43', 6], ['Chờ đối soát', '#00CFE8', 4], ['Hoàn thành', '#28C76F', 0]],
  };
  const TAGSETS = [
    ['Bản Quyền', '#7367F0'], ['Thiết Bị', '#28C76F'], ['Hợp Đồng', '#FF9F43'],
    ['Khẩn Cấp', '#EA5455'], ['Khách Hàng Lớn', '#00BAD1'], ['Nợ Kỹ Thuật', '#9C27B0'],
  ];

  const boards = [];
  const mkBoard = (title, description, deptCode, colset, icon, color, memberPool) => {
    const owner = (memberPool.find((u) => ['DEPT_MANAGER', 'IT_LEAD', 'ADMIN', 'SUPER_ADMIN', 'HR_MANAGER'].includes(u.role)) || memberPool[0] || admin);
    const columns = COLSETS[colset].map(([t, c, wip], i) => ({ _id: new ObjectId(), title: t, color: c, position: i + 1, wipLimit: wip }));
    return {
      _id: new ObjectId(),
      title, description,
      color, icon,
      departmentId: deptCode && deptBy[deptCode] ? deptBy[deptCode]._id : null,
      ownerId: owner._id,
      isPrivate: false,
      members: memberPool.map((u, i) => ({
        userId: u._id, name: u.fullName, avatar: u.avatar || null,
        role: String(u._id) === String(owner._id) ? 'OWNER' : (i < 3 ? 'ADMIN' : (L.chance(0.12) ? 'VIEWER' : 'MEMBER')),
        createdAt: L.dAgo(L.ri(30, 300)),
      })),
      columns,
      tags: L.pickN(TAGSETS, L.ri(3, 6)).map(([nm, c]) => ({ _id: new ObjectId(), name: nm, color: c })),
      createdAt: L.dAgo(L.ri(60, 400)),
      updatedAt: L.NOW,
    };
  };

  boards.push(mkBoard(
    'Bảng Điều Phối Khách Hàng & Triển Khai CRM',
    'Điều phối triển khai hợp đồng, kích hoạt license và chăm sóc khách hàng',
    'SALES', 'ops', 'ri-customer-service-2-line', '#7367F0',
    [...(byDept.SALES || []), ...(byDept.CS || []), ...(byDept.IT || [])].slice(0, 14),
  ));
  boards.push(mkBoard(
    'Bảng Phát Triển Sản Phẩm',
    'Theo dõi tính năng, lỗi và nợ kỹ thuật của sản phẩm nội bộ',
    'TECH', 'dev', 'ri-code-box-line', '#28C76F',
    [...(byDept.TECH || []), ...(byDept.QA || [])].slice(0, 16),
  ));
  boards.push(mkBoard(
    'Bảng Vận Hành Hạ Tầng IT',
    'Cấp phát thiết bị, bản quyền, bảo trì và xử lý sự cố',
    'IT', 'ops', 'ri-server-line', '#FF9F43',
    [...(byDept.IT || []), ...(byDept.TECH || []).slice(0, 3)].slice(0, 10),
  ));
  boards.push(mkBoard(
    'Bảng Nhân Sự & Hành Chính',
    'Tuyển dụng, onboarding, chấm công và chế độ',
    'HR', 'ops', 'ri-team-line', '#EA5455',
    [...(byDept.HR || []), admin].slice(0, 8),
  ));
  boards.push(mkBoard(
    'Bảng Tài Chính & Hợp Đồng',
    'Hoá đơn, công nợ, hợp đồng và chi phí thuê bao',
    'ACC', 'ops', 'ri-money-dollar-circle-line', '#00BAD1',
    [...(byDept.ACC || []), ...(byDept.SALES || []).slice(0, 2)].slice(0, 8),
  ));
  boards.push(mkBoard(
    'Bảng Marketing & Truyền Thông',
    'Nội dung, sự kiện và kênh thu hút khách hàng tiềm năng',
    'MKT', 'ops', 'ri-megaphone-line', '#9C27B0',
    [...(byDept.MKT || []), ...(byDept.SALES || []).slice(0, 2)].slice(0, 8),
  ));

  const validBoards = boards.filter((b) => b.members.length > 0);
  await L.bulkInsert(C('kanbanBoards'), validBoards, 'kanbanBoards');

  // =========================================================================
  // 5.2 Thẻ việc.
  //     Phân bổ CỐ Ý lệch: 3 người đầu trong mỗi bảng nhận nhiều thẻ hơn hẳn
  //     để phép đo work balancing có dữ liệu thật mà chỉ ra điểm nóng.
  // =========================================================================
  const cards = [];
  const DEPT_OF_BOARD = { 0: 'SALES', 1: 'TECH', 2: 'IT', 3: 'HR', 4: 'ACC', 5: 'MKT' };

  validBoards.forEach((board, bi) => {
    const pool = board.members.filter((m) => m.role !== 'VIEWER');
    if (!pool.length) return;
    const hot = pool.slice(0, Math.min(3, pool.length)); // nhóm bị dồn việc
    const titles = CARD_TITLES[DEPT_OF_BOARD[bi]] || CARD_TITLES.TECH;
    const nCards = L.n(bi === 0 ? 70 : 42);

    for (let i = 0; i < nCards; i++) {
      const col = L.pick(board.columns);
      const isDone = /Hoàn thành/i.test(col.title);
      const createdAt = L.dAgo(L.ri(1, 180));
      const dueDate = L.dAhead(L.ri(-30, 45));
      const pr = L.rnd();
      const priority = pr < 0.12 ? 'URGENT' : pr < 0.38 ? 'HIGH' : pr < 0.78 ? 'MEDIUM' : 'LOW';

      // 65% thẻ về tay nhóm "hot" -> lệch tải rõ rệt
      const assignees = L.pickN(L.chance(0.65) ? hot : pool, L.ri(1, 2)).map((m) => ({
        userId: m.userId, name: m.name, avatar: m.avatar,
      }));

      const nCheck = L.ri(0, 5);
      const checklists = L.pickN(CHECKLIST_ITEMS, nCheck).map((t, k) => ({
        _id: new ObjectId(), title: t,
        isCompleted: isDone ? true : L.chance(0.45),
        position: k + 1,
      }));

      const comments = [];
      for (let k = 0; k < L.ri(0, 3); k++) {
        const who = L.pick(pool);
        comments.push({
          _id: new ObjectId(),
          userId: who.userId, userName: who.name,
          content: L.pick(CARD_COMMENTS),
          createdAt: new Date(createdAt.getTime() + L.ri(1, 40) * L.DAY * 0.5),
          updatedAt: null,
        });
      }

      const attachments = [];
      if (L.chance(0.22)) {
        const fn = L.pick(['bien-ban-hop.pdf', 'bao-gia.xlsx', 'anh-loi.png', 'phieu-ban-giao.pdf', 'ket-qua-kiem-thu.docx']);
        attachments.push({
          _id: new ObjectId(), fileName: fn, fileUrl: `/uploads/${Date.now() % 100000}-${fn}`,
          fileSize: L.ri(60, 6000) * 1024, fileType: fn.split('.').pop(),
          uploadedBy: new ObjectId(String(L.pick(pool).userId)), createdAt,
        });
      }

      const est = L.ri(1, 24);
      cards.push({
        _id: new ObjectId(),
        boardId: board._id,
        columnId: col._id,
        title: `${L.pick(titles)}${L.chance(0.3) ? ` (${L.pick(accounts.map((a) => a.companyName)) || 'nội bộ'})` : ''}`,
        description: L.pick([
          'Theo yêu cầu từ cuộc họp tuần, cần hoàn thành trước mốc báo cáo.',
          'Phát sinh từ phản hồi của khách hàng, ưu tiên xử lý sớm.',
          'Việc định kỳ theo quy trình nội bộ.',
          'Chuyển tiếp từ thẻ kỳ trước chưa xong.',
          null,
        ]),
        priority,
        startDate: L.chance(0.7) ? createdAt : null,
        dueDate,
        estimatedHours: est,
        actualHours: isDone ? Math.max(1, est + L.ri(-4, 10)) : (L.chance(0.5) ? L.ri(1, est) : 0),
        position: i + 1,
        isCompleted: isDone,
        completedAt: isDone ? L.dAgo(L.ri(0, 40)) : null,
        assignees,
        tagIds: L.pickN(board.tags, L.ri(0, 2)).map((t) => t._id),
        checklists,
        comments,
        attachments,
        createdBy: board.ownerId,
        createdAt,
        updatedAt: L.dAgo(L.ri(0, 20)),
      });
    }
  });
  await L.bulkInsert(C('kanbanCards'), cards, 'kanbanCards');

  // Thống kê nhanh độ lệch tải để in ra ngay lúc nạp
  const loadBy = {};
  for (const c of cards) {
    if (c.isCompleted) continue;
    for (const a of c.assignees) loadBy[a.name] = (loadBy[a.name] || 0) + 1;
  }
  const loads = Object.values(loadBy).sort((a, b) => b - a);
  if (loads.length) {
    L.log(`    thẻ chưa xong / người: cao nhất ${loads[0]}, thấp nhất ${loads[loads.length - 1]}, trung bình ${(loads.reduce((a, b) => a + b, 0) / loads.length).toFixed(1)}`);
  }

  // =========================================================================
  // 5.3 Lịch làm việc
  // =========================================================================
  for (const [name, color, desc] of CAL_CATEGORIES) {
    await C('calendarCategories').updateOne(
      { name },
      { $set: { color, description: desc, updatedAt: L.NOW }, $setOnInsert: { name, createdAt: L.NOW } },
      { upsert: true },
    );
  }
  // Dọn nhóm lạc ngoài danh sách chuẩn (các lần seed cũ để lại tên trùng nghĩa).
  // An toàn vì calendarEvents vừa được nạp lại ngay sau đây.
  if (!L.KEEP) {
    await C('calendarCategories').deleteMany({ name: { $nin: CAL_CATEGORIES.map((c) => c[0]) } });
  }
  const cats = await C('calendarCategories').find({}).toArray();
  const catBy = Object.fromEntries(cats.map((c) => [c.name, c]));
  L.log(`  ✔ ${'calendarCategories'.padEnd(24)} ${String(cats.length).padStart(6)} doc`);

  // [nhóm, mẫu tiêu đề, relatedType, số giờ, địa điểm]
  // Lịch lặp hằng tuần được suy ra từ tên ("giao ban") ở dưới, không phải từ cột này.
  const EVENTS = [
    ['Cuộc Họp Nội Bộ', 'Họp tổng kết tuần phòng {dept}', 'NONE', 1, 'Phòng họp lớn tầng 3'],
    ['Cuộc Họp Nội Bộ', 'Họp giao ban đầu tuần toàn công ty', 'NONE', 1, 'Phòng họp lớn tầng 3'],
    ['Họp Với Khách Hàng', 'Khảo sát nhu cầu tại {acc}', 'CRM_CUSTOMER', 2, 'Văn phòng khách hàng'],
    ['Họp Với Khách Hàng', 'Demo sản phẩm cho {acc}', 'CRM_DEAL', 2, 'Trực tuyến Google Meet'],
    ['Họp Với Khách Hàng', 'Ký kết hợp đồng với {acc}', 'CRM_DEAL', 2, 'Văn phòng Đất Việt Số'],
    ['Triển Khai & Bàn Giao', 'Bàn giao thiết bị & cài đặt tại {acc}', 'KANBAN_CARD', 4, 'Văn phòng khách hàng'],
    ['Bảo Trì Hệ Thống', 'Bảo trì định kỳ máy chủ nội bộ', 'ASSET_MAINTENANCE', 3, 'Phòng máy chủ'],
    ['Đào Tạo', 'Đào tạo sản phẩm cho đội Kinh doanh', 'NONE', 3, 'Phòng đào tạo tầng 2'],
    ['Đào Tạo', 'Hướng dẫn sử dụng hệ thống cho {acc}', 'CRM_CUSTOMER', 2, 'Trực tuyến'],
    ['Hạn Bản Quyền', 'Hết hạn license — cần gia hạn', 'LICENSE', 1, null],
    ['Hạn Chót Dự Án', 'Hạn chót bàn giao giai đoạn 1 — {acc}', 'KANBAN_CARD', 1, null],
    ['Tuyển Dụng & Nhân Sự', 'Phỏng vấn ứng viên vị trí {pos}', 'NONE', 1, 'Phòng họp nhỏ tầng 2'],
    ['Tuyển Dụng & Nhân Sự', 'Onboarding nhân sự mới', 'NONE', 2, 'Phòng đào tạo tầng 2'],
    ['Sự Kiện & Kỷ Niệm', 'Sự kiện gắn kết nội bộ', 'NONE', 5, 'Sân thượng toà nhà'],
  ];

  const events = [];
  const nEvent = L.n(260);
  for (let i = 0; i < nEvent; i++) {
    const [catName, titleTpl, relatedType, durH, location] = L.pick(EVENTS);
    const cat = catBy[catName];
    const creator = L.pick(internal);
    const dayOffset = L.ri(-45, 60);
    const base = L.dAhead(dayOffset);
    const startHour = L.pick([8, 9, 9, 10, 13, 14, 14, 15, 16]);
    const startTime = L.atHour(base, startHour, L.pick([0, 0, 30]));
    const isAllDay = catName === 'Nghỉ lễ & Sự kiện' && L.chance(0.5);
    const endTime = isAllDay ? L.atHour(base, 23, 59) : new Date(startTime.getTime() + durH * 3600000);

    const acc = accounts.length ? L.pick(accounts) : null;
    let title = titleTpl
      .replace('{dept}', ((creator.employee || {}).department || {}).name || 'nội bộ')
      .replace('{acc}', acc ? acc.companyName : 'khách hàng')
      .replace('{pos}', ((L.pick(internal).employee || {}).position || {}).title || 'Chuyên viên');

    let relatedId = null;
    if (relatedType === 'CRM_DEAL' && deals.length) relatedId = L.pick(deals)._id;
    else if (relatedType === 'CRM_CUSTOMER' && acc) relatedId = acc._id;
    else if (relatedType === 'KANBAN_CARD' && cards.length) relatedId = L.pick(cards)._id;
    else if (relatedType === 'ASSET_MAINTENANCE' && maints.length) relatedId = L.pick(maints)._id;
    else if (relatedType === 'LICENSE' && licReqs.length) {
      const r = L.pick(licReqs);
      relatedId = r._id;
      title = `Hết hạn ${r.licenseName} — ${r.customerName}`;
    }

    const guests = L.pickN(internal, L.ri(1, 7));
    const attendees = guests.map((u) => {
      const past = startTime < L.NOW;
      const r = L.rnd();
      const status = past
        ? (r < 0.72 ? 'ACCEPTED' : r < 0.86 ? 'DECLINED' : 'TENTATIVE')
        : (r < 0.46 ? 'ACCEPTED' : r < 0.62 ? 'TENTATIVE' : r < 0.74 ? 'DECLINED' : 'PENDING');
      return {
        userId: u._id,
        name: u.fullName,
        status,
        responseNote: status === 'DECLINED' ? L.pick(['Trùng lịch gặp khách', 'Đang nghỉ phép', 'Có việc gấp ở chi nhánh']) : null,
        createdAt: new Date(startTime.getTime() - L.ri(1, 10) * L.DAY),
      };
    });

    const reminders = [];
    for (const mins of L.pickN([15, 30, 60, 1440], L.ri(1, 2))) {
      reminders.push({
        _id: new ObjectId(),
        remindBeforeMinutes: mins,
        channel: L.pick(['IN_APP', 'IN_APP', 'EMAIL', 'CHAT']),
        status: startTime < L.NOW ? (L.chance(0.9) ? 'SENT' : 'FAILED') : 'PENDING',
        createdAt: new Date(startTime.getTime() - L.ri(2, 14) * L.DAY),
      });
    }

    const recurrence = titleTpl.includes('giao ban') ? 'WEEKLY' : (L.chance(0.08) ? L.pick(['DAILY', 'WEEKLY', 'MONTHLY']) : 'NONE');

    events.push({
      title,
      description: L.pick([
        'Nội dung chi tiết đã gửi kèm trong thư mời.',
        'Vui lòng chuẩn bị số liệu trước buổi họp.',
        'Có mời đại diện khách hàng tham dự.',
        'Buổi làm việc kết hợp trực tiếp và trực tuyến.',
        null,
      ]),
      categoryId: cat ? cat._id : null,
      category: cat ? { name: cat.name, color: cat.color } : null,
      startTime,
      endTime,
      isAllDay,
      location,
      meetingUrl: L.chance(0.35) ? `https://meet.google.com/${L.KHONG_DAU(L.pick(L.CTY_TEN))}-${L.ri(100, 999)}` : null,
      recurrenceRule: recurrence,
      recurrenceEnd: recurrence !== 'NONE' ? L.dAhead(L.ri(60, 300)) : null,
      relatedType,
      relatedId,
      attendees,
      reminders,
      createdBy: creator._id,
      createdAt: new Date(startTime.getTime() - L.ri(2, 20) * L.DAY),
      updatedAt: L.NOW,
    });
  }
  await L.bulkInsert(C('calendarEvents'), events, 'calendarEvents');

  return { boards: validBoards, cards, events };
};
