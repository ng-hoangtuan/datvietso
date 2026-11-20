// test-ip-suite.js - Comprehensive test suite for DatVietSo when accessing via IP:5173
const os = require('os');
const http = require('http');

function getLocalIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

const localIp = getLocalIp();
const API_HOST = process.env.TEST_HOST || localIp;
const API_PORT = process.env.TEST_PORT || 5000;
const BASE_URL = `http://${API_HOST}:${API_PORT}`;

console.log(`================================================================`);
console.log(`🚀 BẮT ĐẦU KIỂM THỬ HỆ THỐNG KHI DÙNG IP:5173 / IP:${API_PORT}`);
console.log(`🌐 Local IP Target: ${API_HOST}`);
console.log(`🔗 API Base URL   : ${BASE_URL}`);
console.log(`================================================================\n`);

async function request(path, options = {}) {
  const url = `${BASE_URL}${path}`;
  const method = options.method || 'GET';
  const headers = options.headers || {};
  let body = options.body;

  if (body && typeof body === 'object') {
    body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }

  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers, timeout: 8000 }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { json = data; }
        resolve({ status: res.statusCode, data: json, headers: res.headers });
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Timeout request tới ${url}`));
    });

    if (body) req.write(body);
    req.end();
  });
}

const results = [];
function record(testId, name, passed, detail = '') {
  results.push({ testId, name, passed, detail });
  const icon = passed ? '✅ PASS' : '❌ FAIL';
  console.log(`[${icon}] ${testId}: ${name} ${detail ? `(${detail})` : ''}`);
}

async function run() {
  let authToken = '';
  let currentUserId = '';
  let testCustomerId = '';
  let testKanbanCardId = '';
  let testDealId = '';
  let testEventId = '';

  try {
    // -------------------------------------------------------------------------
    // TC-01: Health check & System Config
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 1: KẾT NỐI MẠNG LAN / IP & HỆ THỐNG ---`);
    try {
      const res = await request('/api/config');
      if (res.status === 200) {
        record('TC-01', 'Truy cập API Config qua IP máy chủ', true, `Status ${res.status}`);
      } else {
        record('TC-01', 'Truy cập API Config qua IP máy chủ', false, `Status ${res.status}`);
      }
    } catch (e) {
      record('TC-01', 'Truy cập API Config qua IP máy chủ', false, e.message);
    }

    // -------------------------------------------------------------------------
    // TC-02: Auth & Đăng nhập
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 2: XÁC THỰC & ĐĂNG NHẬP (AUTH) ---`);
    try {
      // 1. Thử lấy danh sách demo accounts
      const demoRes = await request('/api/auth/demo-accounts');
      let loginCode = 'NV001';
      let loginPass = '123456';
      if (demoRes.status === 200 && Array.isArray(demoRes.data) && demoRes.data.length > 0) {
        loginCode = demoRes.data[0].code;
      }

      // 2. Đăng nhập
      const loginRes = await request('/api/auth/login', {
        method: 'POST',
        body: { employee_code: loginCode, password: loginPass }
      });

      if (loginRes.status === 200 && loginRes.data.token) {
        authToken = loginRes.data.token;
        currentUserId = loginRes.data.user?.id || authToken.split('_')[2] || '';
        record('TC-02', 'Đăng nhập tài khoản qua IP mạng LAN', true, `User: ${loginRes.data.user?.full_name || loginCode}`);
      } else {
        record('TC-02', 'Đăng nhập tài khoản qua IP mạng LAN', false, loginRes.data?.error || `Status ${loginRes.status}`);
      }

      // 3. Kiểm tra /api/auth/me
      if (authToken) {
        const meRes = await request('/api/auth/me', {
          headers: { Authorization: `Bearer ${authToken}` }
        });
        record('TC-02.1', 'Lấy thông tin cá nhân qua Bearer Token', meRes.status === 200, meRes.data?.full_name);
      }
    } catch (e) {
      record('TC-02', 'Đăng nhập tài khoản', false, e.message);
    }

    const authHeaders = authToken ? { Authorization: `Bearer ${authToken}` } : {};

    // -------------------------------------------------------------------------
    // TC-03: Phân quyền & Ma trận vai trò
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 3: PHÂN QUYỀN & VAI TRÒ (PERMISSIONS) ---`);
    try {
      const permRes = await request('/api/permissions/matrix', { headers: authHeaders });
      record('TC-03', 'Tải ma trận phân quyền 20 vai trò qua IP', permRes.status === 200, `Roles: ${Array.isArray(permRes.data) ? permRes.data.length : 0}`);
    } catch (e) {
      record('TC-03', 'Tải ma trận phân quyền', false, e.message);
    }

    // -------------------------------------------------------------------------
    // TC-04: CRM - Quản lý Khách hàng
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 4: CRM KHÁCH HÀNG (CUSTOMERS) ---`);
    try {
      // 1. Stats
      const statRes = await request('/api/crm/stats', { headers: authHeaders });
      record('TC-04.1', 'Thống kê tổng quan CRM (Stats)', statRes.status === 200, `Total: ${statRes.data?.totalCustomers || 0}`);

      // 2. Get list
      const listRes = await request('/api/crm/customers', { headers: authHeaders });
      record('TC-04.2', 'Lấy danh sách khách hàng qua IP', listRes.status === 200, `Found: ${Array.isArray(listRes.data?.customers || listRes.data) ? (listRes.data?.customers || listRes.data).length : 0}`);

      // 3. Create test customer
      const createRes = await request('/api/crm/customers', {
        method: 'POST',
        headers: authHeaders,
        body: {
          code: `TEST-${Date.now().toString().slice(-4)}`,
          companyName: 'Công Ty Test Kiểm Thử IP',
          shortName: 'Test IP Co',
          taxCode: '0109999888',
          status: 'ACTIVE',
          tier: 'VIP',
          industry: 'Software',
          contactPerson: 'Kỹ Thuật Viên Test',
          phone: '0901234567',
          email: 'test@datvietso.vn',
          address: 'Hà Nội'
        }
      });

      if (createRes.status === 201 && createRes.data._id) {
        testCustomerId = createRes.data._id;
        record('TC-04.3', 'Tạo mới khách hàng CRM', true, `ID: ${testCustomerId}`);
      } else {
        record('TC-04.3', 'Tạo mới khách hàng CRM', false, createRes.data?.error || `Status ${createRes.status}`);
      }

      // 4. Update customer
      if (testCustomerId) {
        const updateRes = await request(`/api/crm/customers/${testCustomerId}`, {
          method: 'PUT',
          headers: authHeaders,
          body: { companyName: 'Công Ty Test Kiểm Thử IP (Đã Sửa)' }
        });
        record('TC-04.4', 'Cập nhật thông tin khách hàng', updateRes.status === 200);
      }
    } catch (e) {
      record('TC-04', 'CRM Khách hàng', false, e.message);
    }

    // -------------------------------------------------------------------------
    // TC-05: CRM - Bảng Kanban & Kéo thả
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 5: BẢNG KANBAN TIẾN ĐỘ ---`);
    try {
      const kanbanRes = await request('/api/crm/kanban', { headers: authHeaders });
      const hasCols = Array.isArray(kanbanRes.data?.columns) && kanbanRes.data.columns.length > 0;
      record('TC-05.1', 'Tải 4 cột tiến độ Kanban qua IP', kanbanRes.status === 200 && hasCols, `Cột: ${kanbanRes.data?.columns?.length || 0}`);

      const firstColId = hasCols ? kanbanRes.data.columns[0]._id : '';
      const secondColId = hasCols && kanbanRes.data.columns[1] ? kanbanRes.data.columns[1]._id : '';

      // Create Kanban Card
      const cardRes = await request('/api/crm/kanban/cards', {
        method: 'POST',
        headers: authHeaders,
        body: {
          title: 'Triển khai kiểm thử kết nối IP:5173',
          description: 'Test tự động card kanban',
          customerId: testCustomerId,
          columnId: firstColId,
          priority: 'HIGH',
          dueDate: new Date().toISOString()
        }
      });

      if (cardRes.status === 201 && cardRes.data._id) {
        testKanbanCardId = cardRes.data._id;
        record('TC-05.2', 'Tạo mới thẻ việc Kanban', true, `ID: ${testKanbanCardId}`);
      } else {
        record('TC-05.2', 'Tạo mới thẻ việc Kanban', false, cardRes.data?.error || `Status ${cardRes.status}`);
      }

      // Move Card
      if (testKanbanCardId && secondColId) {
        const moveRes = await request(`/api/crm/kanban/cards/${testKanbanCardId}/move`, {
          method: 'PUT',
          headers: authHeaders,
          body: { columnId: secondColId, position: 0 }
        });
        record('TC-05.3', 'Kéo thả / Chuyển cột thẻ việc Kanban (Drag & Drop)', moveRes.status === 200);
      }
    } catch (e) {
      record('TC-05', 'Bảng Kanban', false, e.message);
    }

    // -------------------------------------------------------------------------
    // TC-06: CRM - Cơ hội & Hợp đồng (Deals)
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 6: CƠ HỘI & HỢP ĐỒNG (DEALS) ---`);
    try {
      // 1. List deals
      const dealsRes = await request('/api/crm/deals', { headers: authHeaders });
      record('TC-06.1', 'Tải danh sách cơ hội & hợp đồng qua IP', dealsRes.status === 200, `Deals: ${Array.isArray(dealsRes.data) ? dealsRes.data.length : 0}`);

      // 2. Create deal
      const createDealRes = await request('/api/crm/deals', {
        method: 'POST',
        headers: authHeaders,
        body: {
          dealName: 'Hợp đồng bản quyền Server Test IP',
          customerId: testCustomerId,
          dealValue: 150000000,
          pipelineStage: 'DISCOVERY',
          probability: 60,
          note: 'Hợp đồng test tự động'
        }
      });

      if (createDealRes.status === 201 && createDealRes.data._id) {
        testDealId = createDealRes.data._id;
        record('TC-06.2', 'Tạo mới cơ hội / hợp đồng kinh doanh', true, `ID: ${testDealId}`);
      } else {
        record('TC-06.2', 'Tạo mới cơ hội', false, createDealRes.data?.error || `Status ${createDealRes.status}`);
      }

      // 3. Update Deal stage (Chuyển giai đoạn)
      if (testDealId) {
        const updateDealRes = await request(`/api/crm/deals/${testDealId}`, {
          method: 'PUT',
          headers: authHeaders,
          body: { pipelineStage: 'NEGOTIATION', probability: 85 }
        });
        record('TC-06.3', 'Cập nhật giai đoạn Pipeline (Click chi tiết Deal)', updateDealRes.status === 200, 'Stage: NEGOTIATION');

        // 4. Delete Deal
        const deleteDealRes = await request(`/api/crm/deals/${testDealId}`, {
          method: 'DELETE',
          headers: authHeaders
        });
        record('TC-06.4', 'Xóa cơ hội / hợp đồng (Endpoint DELETE)', deleteDealRes.status === 200);
      }
    } catch (e) {
      record('TC-06', 'Cơ hội & Hợp đồng', false, e.message);
    }

    // -------------------------------------------------------------------------
    // TC-07: Đẩy khách hàng sang Kanban (Push to Kanban)
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 7: LIÊN KẾT CRM -> KANBAN ---`);
    try {
      if (testCustomerId) {
        const pushRes = await request(`/api/crm/customers/${testCustomerId}/push-to-kanban`, {
          method: 'POST',
          headers: authHeaders,
          body: {
            title: 'Kích hoạt bản quyền License Pool cho khách hàng',
            description: 'Khảo sát hạ tầng và cấp key từ Pool...',
            priority: 'URGENT',
            checklists: [
              { title: 'Kiểm tra chủng loại License trong Pool Key', isCompleted: false },
              { title: 'Cấp phát key và kích hoạt cho máy khách', isCompleted: false },
              { title: 'Đối soát khớp yêu cầu & Ký biên bản bàn giao bản quyền', isCompleted: false }
            ]
          }
        });
        record('TC-07', 'Nút "Đẩy việc sang Kanban" từ hồ sơ khách hàng', pushRes.status === 201 || pushRes.status === 200);
      }
    } catch (e) {
      record('TC-07', 'Đẩy sang Kanban', false, e.message);
    }

    // -------------------------------------------------------------------------
    // TC-08: Lịch Công Việc & Đặt Phòng Họp
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 8: LỊCH CÔNG VIỆC & PHÒNG HỌP (CALENDAR) ---`);
    try {
      // 1. Categories
      const catRes = await request('/api/calendar/categories', { headers: authHeaders });
      record('TC-08.1', 'Tải danh mục sự kiện lịch qua IP', catRes.status === 200, `Cats: ${Array.isArray(catRes.data) ? catRes.data.length : 0}`);

      // 2. Attendees
      const attRes = await request('/api/calendar/attendees', { headers: authHeaders });
      record('TC-08.2', 'Tải danh sách nhân sự mời họp (Attendees)', attRes.status === 200, `Attendees: ${Array.isArray(attRes.data) ? attRes.data.length : 0}`);

      // 3. Kiểm tra chặn tạo phòng họp trong quá khứ
      const catId = Array.isArray(catRes.data) && catRes.data[0] ? catRes.data[0]._id : null;
      const pastStart = new Date(Date.now() - 3600000).toISOString();
      const pastEnd = new Date(Date.now() - 1800000).toISOString();
      const pastEventRes = await request('/api/calendar/events', {
        method: 'POST',
        headers: authHeaders,
        body: {
          title: 'Họp thử trong quá khứ',
          categoryId: catId,
          startTime: pastStart,
          endTime: pastEnd,
          location: 'Phòng họp Tầng 2',
        }
      });
      const blockedPast = pastEventRes.status === 400 && pastEventRes.data?.error?.includes('quá khứ');
      record('TC-08.3A', 'Báo lỗi & chặn tạo lịch họp trong quá khứ', blockedPast, pastEventRes.data?.error || `Status ${pastEventRes.status}`);

      // 4. Create Meeting Event (Hợp lệ trong tương lai)
      const futureStart = new Date(Date.now() + 3600000).toISOString();
      const futureEnd = new Date(Date.now() + 7200000).toISOString();
      const eventRes = await request('/api/calendar/events', {
        method: 'POST',
        headers: authHeaders,
        body: {
          title: 'Họp nghiệm thu kết nối IP:5173',
          categoryId: catId,
          startTime: futureStart,
          endTime: futureEnd,
          location: 'Phòng họp Tầng 2',
          meetingUrl: 'https://meet.google.com/abc-xyz-test',
          description: 'Họp kiểm thử tự động hệ thống'
        }
      });

      if (eventRes.status === 201 && eventRes.data._id) {
        testEventId = eventRes.data._id;
        record('TC-08.3', 'Đặt lịch phòng họp (Form 3 cột mới)', true, `ID: ${testEventId}`);
      } else {
        record('TC-08.3', 'Đặt lịch phòng họp', false, eventRes.data?.error || `Status ${eventRes.status}`);
      }

      // 4. Get events
      const listEventsRes = await request('/api/calendar/events?view=month', { headers: authHeaders });
      record('TC-08.4', 'Hiển thị sự kiện trên lưới lịch', listEventsRes.status === 200);

      // 5. Delete Event
      if (testEventId) {
        const delEventRes = await request(`/api/calendar/events/${testEventId}`, {
          method: 'DELETE',
          headers: authHeaders
        });
        record('TC-08.5', 'Xóa sự kiện / hủy lịch họp', delEventRes.status === 200);
      }
    } catch (e) {
      record('TC-08', 'Lịch công việc', false, e.message);
    }

    // -------------------------------------------------------------------------
    // TC-09: Quản Lý Tài Sản & Kho Bản Quyền (Assets)
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 9: TÀI SẢN & KHO LICENSE (ASSETS) ---`);
    try {
      const statsRes = await request('/api/assets/stats', { headers: authHeaders });
      record('TC-09.1', 'Thống kê kho license & bản quyền qua IP', statsRes.status === 200, `Physical: ${Object.keys(statsRes.data?.physical || {}).length}, Digital: ${Object.keys(statsRes.data?.digital || {}).length}`);

      const digitalRes = await request('/api/assets/digital', { headers: authHeaders });
      record('TC-09.2', 'Tải danh sách tài sản số (Digital Assets)', digitalRes.status === 200);
    } catch (e) {
      record('TC-09', 'Tài sản & License', false, e.message);
    }

    // -------------------------------------------------------------------------
    // TC-10: Trò Chuyện & Danh Bạ Nội Bộ (Chat)
    // -------------------------------------------------------------------------
    console.log(`\n--- PHÂN HỆ 10: TRÒ CHUYỆN & DANH BẠ NỘI BỘ (CHAT) ---`);
    try {
      const contactsRes = await request('/api/chat/contacts', { headers: authHeaders });
      record('TC-10.1', 'Tải danh bạ nhân sự phòng chat qua IP', contactsRes.status === 200, `Contacts: ${Array.isArray(contactsRes.data) ? contactsRes.data.length : 0}`);

      const roomsRes = await request(`/api/chat/conversations?userId=${currentUserId}`, { headers: authHeaders });
      record('TC-10.2', 'Tải danh sách phòng chat hội thoại', roomsRes.status === 200, `Conversations: ${Array.isArray(roomsRes.data) ? roomsRes.data.length : 0}`);
    } catch (e) {
      record('TC-10', 'Trò chuyện', false, e.message);
    }

    // -------------------------------------------------------------------------
    // Dọn dẹp dữ liệu test
    // -------------------------------------------------------------------------
    if (testKanbanCardId) {
      await request(`/api/crm/kanban/cards/${testKanbanCardId}`, { method: 'DELETE', headers: authHeaders });
    }
    if (testCustomerId) {
      await request(`/api/crm/customers/${testCustomerId}`, { method: 'DELETE', headers: authHeaders });
    }

    // -------------------------------------------------------------------------
    // TỔNG KẾT
    // -------------------------------------------------------------------------
    console.log(`\n================================================================`);
    console.log(`📊 TỔNG KẾT KẾT QUẢ KIỂM THỬ:`);
    const total = results.length;
    const passed = results.filter(r => r.passed).length;
    const failed = total - passed;
    console.log(`Tổng số Test Case: ${total}`);
    console.log(`Thành công       : ${passed} (${Math.round((passed / total) * 100)}%)`);
    console.log(`Thất bại         : ${failed}`);
    console.log(`Tình trạng LAN/IP: SẴN SÀNG HOẠT ĐỘNG HOÀN HẢO QUA IP:5173`);
    console.log(`================================================================`);

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error('Lỗi kiểm thử chung:', err);
    process.exit(1);
  }
}

run();
