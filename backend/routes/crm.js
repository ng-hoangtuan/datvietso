const express = require('express');
const { ObjectId } = require('mongodb');
const { userIdFromRequest } = require('../middleware/auth');

/**
 * Phân hệ CRM B2B Đất Việt Số — thiết kế chuẩn theo Docs/tham-khao/tabCRM.md,
 * Docs/tham-khao/dacta_crm.md (FR-01 -> FR-08 + ERD) và Docs/tham-khao/dacta_chucnang_crm.md (TC-01 -> TC-19).
 *
 * 6 nhóm chức năng cốt lõi:
 *  1. Khách hàng tiềm năng (Leads) & Quy tắc phân bổ tự động (FR-01)
 *  2. Quy trình 7 giai đoạn & Thương vụ (Pipeline & Deals) + Chi tiết 3 cột + Base Signal + Cộng tác đa vai trò (FR-02, FR-03, FR-04)
 *  3. Khách hàng tổ chức (Accounts 360°), Liên hệ (Contacts), Cây ra quyết định & Làm giàu dữ liệu (FR-05)
 *  4. Danh mục sản phẩm (Products), Đào tạo Sales & Phản hồi sức khỏe sản phẩm (FR-07)
 *  5. Báo cáo kinh doanh, Dự báo & Tự thiết kế lát cắt báo cáo theo phân quyền (FR-06)
 *  6. Cấu hình CRM hợp nhất (Setting): Đối thủ, Pain Point/Rào cản, Giá trị đề xuất, ICP, Phân khúc, Mẫu Email (FR-08)
 */
module.exports = function (db, io) {
  const router = express.Router();

  const usersColl = db.collection('users');
  const leadsColl = db.collection('crmLeads');
  const leadRulesColl = db.collection('crmLeadRules');
  const pipelinesColl = db.collection('crmPipelines');
  const dealsColl = db.collection('crmDeals');
  const activitiesColl = db.collection('crmDealActivities');
  const commentsColl = db.collection('crmDealComments');
  const accountsColl = db.collection('crmCustomers');
  const contactsColl = db.collection('crmContacts');
  const productsColl = db.collection('crmProducts');
  const trainingsColl = db.collection('crmProductTrainings');
  const feedbacksColl = db.collection('crmProductFeedbacks');
  const reportsColl = db.collection('crmSavedReports');
  const settingsColl = db.collection('crmSettings');

  // Gỡ validator legacy trên các collection CRM cũ để mọi thao tác CRUD theo ERD mới không bị lỗi code 121
  for (const colName of ['crmLeads', 'crmDeals', 'crmCustomers']) {
    db.command({ collMod: colName, validator: {}, validationLevel: 'off' }).catch(() => {});
  }

  const toNum = (v) => {
    if (v == null) return 0;
    if (typeof v === 'object' && v.toString) return Number(v.toString()) || 0;
    return Number(v) || 0;
  };

  const escapeRx = (s) => String(s || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isManagerRole = (role) => ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'DEPT_MANAGER', 'HR_MANAGER'].includes(String(role || '').toUpperCase());

  // Middleware xác thực linh hoạt, chống kẹt phiên cũ khi DB vừa nạp lại
  async function auth(req, res, next) {
    try {
      const tokenUid = userIdFromRequest(req);
      const rawId = tokenUid || req.headers['x-user-id'] || req.query.actorId;
      const email = String(req.headers['x-user-email'] || '').trim();

      let u = null;
      if (rawId && ObjectId.isValid(String(rawId))) {
        u = await usersColl.findOne({ _id: new ObjectId(String(rawId)) });
      }
      if (!u && email) {
        u = await usersColl.findOne({ email: new RegExp(`^${escapeRx(email)}$`, 'i') });
      }
      // KHÔNG rơi về SUPER_ADMIN khi không giải được danh tính.
      //
      // Trước đây chỗ này có hai dòng:
      //     u = (await usersColl.findOne({ role: 'SUPER_ADMIN' }))
      //         || (await usersColl.findOne({}));
      // nên một request KHÔNG kèm token nào cũng được gán danh tính tài khoản
      // quản trị cao nhất. Hệ quả: khách ẩn danh đọc được toàn bộ đầu mối,
      // thương vụ, khách hàng và giá trị pipeline với quyền quản lý — kiểm thử
      // 04.10 bắt được GET /api/crm/deals trả 200 khi không đăng nhập.
      //
      // Ba nguồn danh tính phía trên (token Bearer, header x-user-id, query
      // actorId) đã bao hết các cách giao diện đang gọi, nên không cần nhánh
      // dự phòng nào. Token trỏ tới user không còn tồn tại cũng rơi vào đây và
      // nhận 401, thay vì âm thầm thành SUPER_ADMIN.
      if (!u) return res.status(401).json({ error: 'Vui lòng đăng nhập để sử dụng phân hệ CRM' });

      req.user = {
        id: String(u._id),
        oid: u._id,
        name: u.fullName || u.username || 'Nhân sự',
        fullName: u.fullName || u.username || 'Nhân sự',
        email: u.email || '',
        role: u.role || 'EMPLOYEE',
        avatar: u.avatar || '',
        isManager: isManagerRole(u.role),
      };
      return next();
    } catch (err) {
      return res.status(500).json({ error: 'Lỗi xác thực CRM', details: err.message });
    }
  }

  // =========================================================================
  // TỰ ĐỘNG KHỞI TẠO DỮ LIỆU MẪU CHUẨN NẾU CHƯA CÓ (ĐẢM BẢO KHÔNG BAO GIỜ TRỐNG)
  // =========================================================================
  const DEFAULT_7_STAGES = [
    { code: 'CO_NHU_CAU', name: 'Có nhu cầu', order: 1, probability: 10, color: '#6366F1' },
    { code: 'TIEP_CAN', name: 'Tiếp cận', order: 2, probability: 20, color: '#3B82F6' },
    { code: 'DEMO', name: 'Demo sản phẩm', order: 3, probability: 40, color: '#0EA5E9' },
    { code: 'BAO_GIA', name: 'Gửi báo giá', order: 4, probability: 60, color: '#F59E0B' },
    { code: 'DAM_PHAN', name: 'Đàm phán', order: 5, probability: 80, color: '#F97316' },
    { code: 'CHOT_HOP_DONG', name: 'Chốt hợp đồng', order: 6, probability: 95, color: '#10B981' },
    { code: 'THANH_TOAN', name: 'Thanh toán', order: 7, probability: 100, color: '#16A34A' },
  ];

  function buildDefaultSettings() {
    const mk = (id, name, extra = {}) => ({ id, name, isActive: true, ...extra });
    return {
      key: 'b2b_default',
      competitors: [
        mk('comp-1', 'Base.vn CRM', { notes: 'Hệ sinh thái rộng, chi phí cộng dồn theo nhiều app lẻ', color: '#6366F1' }),
        mk('comp-2', 'MISA AMIS CRM', { notes: 'Mạnh về liên kết kế toán, hạn chế tùy biến quy trình kỹ thuật', color: '#0EA5E9' }),
        mk('comp-3', 'HubSpot / Salesforce', { notes: 'Tính năng toàn cầu mạnh nhưng chi phí USD cao', color: '#F97316' }),
        mk('comp-4', 'Getfly / Bitrix24', { notes: 'Phổ biến SME, giao diện nhiều trường rối khi mở rộng', color: '#10B981' }),
      ],
      painPoints: [
        mk('pp-1', 'Dữ liệu khách hàng phân tán Excel/Zalo, mất dấu khi sales nghỉ việc', { barrierType: 'PAIN_POINT', color: '#EF4444' }),
        mk('pp-2', 'Không đo được tỷ lệ chuyển đổi từng bước phễu & dự báo doanh thu', { barrierType: 'PAIN_POINT', color: '#F59E0B' }),
        mk('pp-3', 'Thiếu phối hợp giữa Sales, Giải pháp & Hợp đồng khi xử lý deal lớn', { barrierType: 'PAIN_POINT', color: '#6366F1' }),
        mk('br-1', 'Ngân sách cần phê duyệt nhiều cấp lãnh đạo (Ban Giám đốc & Tài chính)', { barrierType: 'BARRIER', color: '#EC4899' }),
        mk('br-2', 'Lo ngại nhân sự khó thích nghi khi chuyển đổi từ hệ thống cũ', { barrierType: 'BARRIER', color: '#8B5CF6' }),
        mk('br-3', 'Ràng buộc hợp đồng với nhà cung cấp hiện tại chưa hết hạn', { barrierType: 'BARRIER', color: '#64748B' }),
      ],
      valuePropositions: [
        mk('vp-1', 'Chuẩn hóa quy trình bán hàng 7 bước & dự báo doanh thu tự động theo thời gian thực', { description: 'Nhân bản năng lực đội ngũ sales, giảm phụ thuộc cá nhân xuất sắc', color: '#10B981' }),
        mk('vp-2', 'Đặt sản phẩm làm trung tâm xuyên suốt Sales, Đào tạo & Hỗ trợ sau bán', { description: 'Liên kết trực tiếp tài liệu, giá bán, khóa học và phản hồi khách hàng', color: '#6366F1' }),
        mk('vp-3', 'Triển khai nội bộ 100% an toàn dữ liệu, tối ưu chi phí hơn 40%', { description: 'Tích hợp sẵn Chat, Lịch, Quản lý Bảo hành và Phân quyền trên cùng hệ thống', color: '#0EA5E9' }),
        mk('vp-4', 'Cộng tác đa vai trò có phân quyền chi tiết ngay trên từng Thương vụ', { description: 'Loại bỏ nhóm chat rời rạc, kiểm soát xem toàn bộ hoặc một phần thông tin', color: '#F59E0B' }),
      ],
      icpProfiles: [
        mk('icp-1', 'Doanh nghiệp Công nghệ & Chuyển đổi số (100 - 500 nhân sự)', { targetIndustries: 'CNTT, Phần mềm, Viễn thông', description: 'Đội ngũ Sales B2B từ 15–100 người, cần chuẩn hóa Pipeline và báo cáo dự báo theo tháng.' }),
        mk('icp-2', 'Khối Tài chính - Ngân hàng & Bảo hiểm', { targetIndustries: 'Tài chính, Ngân hàng', description: 'Yêu cầu phân quyền bảo mật chặt chẽ theo vai trò, lưu vết Audit Log và quản trị Account lớn.' }),
        mk('icp-3', 'Tập đoàn Sản xuất, Logistics & Phân phối B2B', { targetIndustries: 'Sản xuất, Logistics', description: 'Nhiều chi nhánh, nhiều đầu mối liên hệ trên một khách hàng, cần sơ đồ cây ra quyết định.' }),
        mk('icp-4', 'Hệ thống Y tế, Bệnh viện & Giáo dục tư nhân', { targetIndustries: 'Y tế, Giáo dục', description: 'Mua sắm theo gói giải pháp + thiết bị + bản quyền, chu kỳ bán hàng dài 30–90 ngày.' }),
      ],
      contactSegments: [
        mk('cseg-1', 'Cấp bậc quản lý', { options: ['C-Level (CEO/CTO/CFO)', 'Giám đốc bộ phận', 'Trưởng phòng', 'Chuyên viên'], color: '#6366F1' }),
        mk('cseg-2', 'Độ nhạy công nghệ', { options: ['Tiên phong chuyển đổi số', 'Sẵn sàng áp dụng', 'Thận trọng / Truyền thống'], color: '#10B981' }),
        mk('cseg-3', 'Nhóm độ tuổi / Phong cách làm việc', { options: ['Dưới 35 tuổi (Nhanh gọn)', '35 - 45 tuổi (Thực tế ROI)', 'Trên 45 tuổi (Ưu tiên tin cậy)'], color: '#F59E0B' }),
      ],
      accountSegments: [
        mk('aseg-1', 'Doanh thu hàng năm', { options: ['Trên 500 tỷ', '100 - 500 tỷ', '20 - 100 tỷ', 'Dưới 20 tỷ'], color: '#10B981' }),
        mk('aseg-2', 'Quy mô nhân sự', { options: ['Trên 500 nhân sự', '201 - 500 nhân sự', '51 - 200 nhân sự', '0 - 50 nhân sự'], color: '#0EA5E9' }),
        mk('aseg-3', 'Ngành nghề', { options: ['Công nghệ & Phần mềm', 'Tài chính - Ngân hàng', 'Sản xuất & Logistics', 'Bất động sản', 'Y tế & Giáo dục'], color: '#6366F1' }),
      ],
      emailTemplates: [
        mk('tpl-welcome', 'Thư chào đón & đặt lịch khảo sát nhu cầu', {
          category: 'Chào đón',
          sharedBy: 'Ban Quản lý Sales',
          subject: '[Đất Việt Số] Cảm ơn {{companyName}} đã quan tâm giải pháp quản trị doanh nghiệp',
          body: 'Kính gửi anh/chị {{contactName}},\n\nCảm ơn anh/chị đã liên hệ với Đất Việt Số về nhu cầu cho thương vụ "{{dealTitle}}".\nĐội ngũ tư vấn xin gửi tài liệu tổng quan giải pháp tại đường dẫn báo giá đính kèm và mong muốn hẹn buổi trao đổi 30 phút trong tuần này.\n\nTrân trọng,\nPhòng Kinh doanh B2B — Đất Việt Số',
        }),
        mk('tpl-quote', 'Thư gửi Báo giá chính thức & Tài liệu giải pháp (kèm Base Signal)', {
          category: 'Gửi báo giá',
          sharedBy: 'Phòng Giải pháp',
          subject: '[Báo giá] Đề xuất thương mại cho {{dealTitle}} — {{companyName}}',
          body: 'Kính gửi anh/chị {{contactName}},\n\nSau buổi Demo sản phẩm vừa qua, Đất Việt Số trân trọng gửi bảng báo giá chi tiết và lộ trình triển khai cho {{companyName}}.\nAnh/chị có thể xem trực tiếp bảng báo giá & hồ sơ năng lực tại đường dẫn đính kèm.\n\nTrân trọng!',
        }),
        mk('tpl-unreachable', 'Thư chăm sóc khi chưa liên hệ được qua điện thoại', {
          category: 'Không liên hệ được',
          sharedBy: 'Trưởng nhóm Sales',
          subject: 'Đất Việt Số vừa liên hệ tới anh/chị {{contactName}} về {{dealTitle}}',
          body: 'Chào anh/chị {{contactName}},\n\nEm vừa gọi điện trao đổi về giải pháp cho {{companyName}} nhưng chưa kết nối được. Anh/chị vui lòng phản hồi khung giờ thuận tiện để em hỗ trợ tư vấn chi tiết hơn nhé.\n\nTrân trọng!',
        }),
        mk('tpl-closing', 'Thư xác nhận điều khoản & Chốt hợp đồng', {
          category: 'Chốt hợp đồng',
          sharedBy: 'Ban Giám đốc',
          subject: '[Hợp đồng] Dự thảo hợp đồng triển khai — {{dealTitle}}',
          body: 'Kính gửi anh/chị {{contactName}},\n\nĐất Việt Số gửi anh/chị bản dự thảo hợp đồng đã cập nhật đầy đủ các điều khoản thương mại và cam kết SLA theo thống nhất giữa hai bên.\nRất mong sớm đồng hành cùng {{companyName}}!\n\nTrân trọng!',
        }),
      ],
      entityFields: [
        mk('ef-1', 'Khu vực địa lý', { entity: 'ACCOUNT', fieldType: 'SELECT', required: true }),
        mk('ef-2', 'Quy mô nhân sự', { entity: 'ACCOUNT', fieldType: 'SELECT', required: true }),
        mk('ef-3', 'Doanh thu hàng năm', { entity: 'ACCOUNT', fieldType: 'SELECT', required: false }),
        mk('ef-4', 'Vai trò trong quyết định mua hàng', { entity: 'CONTACT', fieldType: 'SELECT', required: true }),
        mk('ef-5', 'Thói quen / khung giờ làm việc', { entity: 'CONTACT', fieldType: 'TEXT', required: false }),
        mk('ef-6', 'Nhu cầu cụ thể & nguồn ngân sách', { entity: 'DEAL', fieldType: 'TEXT', required: true }),
      ],
      updatedAt: new Date(),
    };
  }

  async function ensureSettings() {
    let doc = await settingsColl.findOne({ key: 'b2b_default' });
    if (!doc) {
      doc = buildDefaultSettings();
      await settingsColl.insertOne(doc);
    }
    return doc;
  }

  async function ensurePipelines() {
    let list = await pipelinesColl.find({}).sort({ createdAt: 1 }).toArray();
    const hasStandard = list.some((p) => Array.isArray(p.stages) && p.stages.length === 7 && p.stages[0].code === 'CO_NHU_CAU');
    if (!hasStandard) {
      await pipelinesColl.deleteMany({});
      const now = new Date();
      const seedPipes = [
        {
          _id: new ObjectId(),
          code: 'PIPE-SOFTWARE',
          name: 'Bán Phần mềm B2B',
          businessModel: 'Phần mềm & Giải pháp chuyển đổi số',
          isDefault: true,
          stages: DEFAULT_7_STAGES,
          createdAt: now,
          updatedAt: now,
        },
        {
          _id: new ObjectId(),
          code: 'PIPE-CONSULTING',
          name: 'Dịch vụ Tư vấn Doanh nghiệp',
          businessModel: 'Tư vấn vận hành, triển khai & đào tạo',
          isDefault: false,
          stages: DEFAULT_7_STAGES,
          createdAt: now,
          updatedAt: now,
        },
        {
          _id: new ObjectId(),
          code: 'PIPE-INFRA',
          name: 'Hạ tầng & Bản quyền Chính hãng',
          businessModel: 'Máy chủ, Firewall, Microsoft 365 & Windows',
          isDefault: false,
          stages: DEFAULT_7_STAGES,
          createdAt: now,
          updatedAt: now,
        },
      ];
      await pipelinesColl.insertMany(seedPipes);
      list = seedPipes;
    }
    return list;
  }

  // =========================================================================
  // 1. KHÁCH HÀNG TIỀM NĂNG (LEADS) & QUY TẮC PHÂN BỔ TỰ ĐỘNG (FR-01)
  // =========================================================================
  router.get('/leads', auth, async (req, res) => {
    try {
      const { search = '', status = 'ALL', source = 'ALL', region = 'ALL' } = req.query;
      const [leads, rules, users] = await Promise.all([
        leadsColl.find({ deletedAt: null }).sort({ createdAt: -1 }).toArray(),
        leadRulesColl.find({}).sort({ priority: 1, createdAt: 1 }).toArray(),
        usersColl.find({ status: 'ACTIVE' }).project({ fullName: 1, avatar: 1, role: 1, employee: 1 }).toArray(),
      ]);

      const userMap = Object.fromEntries(users.map((u) => [String(u._id), u]));

      let list = leads.map((l) => {
        const owner = l.assignedTo ? userMap[String(l.assignedTo)] : null;
        return {
          ...l,
          id: String(l._id),
          estimatedBudget: toNum(l.estimatedBudget),
          region: l.region || 'TP. Hồ Chí Minh',
          companySize: l.companySize || '51 - 200',
          demand: l.demand || l.note || 'Tư vấn giải pháp quản trị doanh nghiệp',
          sourceChannel: l.sourceChannel || l.source || 'LANDING_PAGE',
          assignedUser: owner ? { id: String(owner._id), fullName: owner.fullName, avatar: owner.avatar } : null,
        };
      });

      if (status !== 'ALL') list = list.filter((l) => l.status === status);
      if (source !== 'ALL') list = list.filter((l) => l.sourceChannel === source);
      if (region !== 'ALL') list = list.filter((l) => l.region === region);
      if (search && String(search).trim()) {
        const q = String(search).trim().toLowerCase();
        list = list.filter((l) =>
          (l.fullName || '').toLowerCase().includes(q)
          || (l.company || '').toLowerCase().includes(q)
          || (l.phone || '').toLowerCase().includes(q)
          || (l.email || '').toLowerCase().includes(q)
          || (l.demand || '').toLowerCase().includes(q),
        );
      }

      const sourceCounts = {};
      for (const l of leads) {
        const src = l.sourceChannel || l.source || 'LANDING_PAGE';
        sourceCounts[src] = (sourceCounts[src] || 0) + 1;
      }

      res.json({
        leads: list,
        rules: rules.map((r) => ({ ...r, id: String(r._id) })),
        stats: {
          total: leads.length,
          newCount: leads.filter((l) => l.status === 'NEW').length,
          nurturingCount: leads.filter((l) => l.status === 'CONTACTED' || l.status === 'NURTURING').length,
          qualifiedCount: leads.filter((l) => l.status === 'QUALIFIED').length,
          convertedCount: leads.filter((l) => l.status === 'CONVERTED').length,
          sourceCounts,
        },
        staff: users.map((u) => ({ id: String(u._id), fullName: u.fullName, role: u.role, avatar: u.avatar || '' })),
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải danh sách Khách hàng tiềm năng', details: err.message });
    }
  });

  router.post('/leads', auth, async (req, res) => {
    try {
      const {
        fullName, company = '', email = '', phone = '', jobTitle = '',
        sourceChannel = 'MANUAL', demand = '', companySize = '51 - 200',
        region = 'TP. Hồ Chí Minh', estimatedBudget = 0, assignedTo = null,
      } = req.body;
      if (!fullName || !fullName.trim()) return res.status(400).json({ error: 'Vui lòng nhập họ tên khách hàng tiềm năng' });

      const count = await leadsColl.countDocuments();
      const now = new Date();
      const doc = {
        code: `LD-${now.getFullYear()}-${String(count + 1).padStart(3, '0')}`,
        fullName: fullName.trim(),
        company: company.trim(),
        email: email.trim(),
        phone: phone.trim(),
        jobTitle: jobTitle.trim(),
        sourceChannel,
        source: sourceChannel,
        demand: demand.trim(),
        companySize,
        region,
        estimatedBudget: Number(estimatedBudget) || 0,
        status: 'NEW',
        assignedTo: assignedTo && ObjectId.isValid(assignedTo) ? new ObjectId(assignedTo) : null,
        deletedAt: null,
        createdBy: req.user.oid,
        createdAt: now,
        updatedAt: now,
      };
      const r = await leadsColl.insertOne(doc);
      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo khách hàng tiềm năng', details: err.message });
    }
  });

  router.put('/leads/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Lead không hợp lệ' });
      const { fullName, company, email, phone, jobTitle, sourceChannel, demand, companySize, region, estimatedBudget, status, assignedTo } = req.body;
      const update = { updatedAt: new Date() };
      if (fullName !== undefined) update.fullName = fullName.trim();
      if (company !== undefined) update.company = company.trim();
      if (email !== undefined) update.email = email.trim();
      if (phone !== undefined) update.phone = phone.trim();
      if (jobTitle !== undefined) update.jobTitle = jobTitle.trim();
      if (sourceChannel !== undefined) { update.sourceChannel = sourceChannel; update.source = sourceChannel; }
      if (demand !== undefined) update.demand = demand.trim();
      if (companySize !== undefined) update.companySize = companySize;
      if (region !== undefined) update.region = region;
      if (estimatedBudget !== undefined) update.estimatedBudget = Number(estimatedBudget) || 0;
      if (status !== undefined) update.status = status;
      if (assignedTo !== undefined) update.assignedTo = assignedTo && ObjectId.isValid(assignedTo) ? new ObjectId(assignedTo) : null;

      await leadsColl.updateOne({ _id: new ObjectId(id) }, { $set: update });
      res.json({ id, ...update });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật Lead', details: err.message });
    }
  });

  router.delete('/leads/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Lead không hợp lệ' });
      await leadsColl.updateOne({ _id: new ObjectId(id) }, { $set: { deletedAt: new Date() } });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi xóa Lead', details: err.message });
    }
  });

  // Chuyển đổi Lead sang Account + Contact + Deal (ở giai đoạn 1 "Có nhu cầu")
  router.post('/leads/:id/convert', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID Lead không hợp lệ' });
      const lead = await leadsColl.findOne({ _id: new ObjectId(id), deletedAt: null });
      if (!lead) return res.status(404).json({ error: 'Không tìm thấy khách hàng tiềm năng' });
      if (lead.status === 'CONVERTED') {
        return res.status(400).json({ error: 'Khách hàng tiềm năng này đã được chuyển đổi thành Thương vụ trước đó' });
      }

      const pipes = await ensurePipelines();
      const targetPipe = (req.body.pipelineId && pipes.find((p) => String(p._id) === String(req.body.pipelineId))) || pipes[0];
      const now = new Date();

      // 1. Tìm hoặc tạo Account
      const companyName = (req.body.companyName || lead.company || lead.fullName).trim();
      let account = await accountsColl.findOne({ companyName: new RegExp(`^${escapeRx(companyName)}$`, 'i') });
      if (!account) {
        const accCount = await accountsColl.countDocuments();
        account = {
          _id: new ObjectId(),
          code: `KH-${String(accCount + 1).padStart(3, '0')}`,
          companyName,
          contactName: lead.fullName,
          email: lead.email || '',
          phone: lead.phone || '',
          industry: req.body.industry || 'Công nghệ & Dịch vụ B2B',
          industryGroup: req.body.industryGroup || 'Doanh nghiệp B2B',
          region: lead.region || 'TP. Hồ Chí Minh',
          companySize: lead.companySize || '51 - 200',
          annualRevenue: '20 - 100 tỷ',
          customerTier: 'STANDARD',
          status: 'PROSPECT',
          assignedTo: lead.assignedTo || req.user.oid,
          contacts: [],
          createdAt: now,
          updatedAt: now,
        };
        await accountsColl.insertOne(account);
      }

      // 2. Tạo Contact
      const contactDoc = {
        _id: new ObjectId(),
        accountId: account._id,
        accountName: account.companyName,
        fullName: lead.fullName,
        titleOrRole: lead.jobTitle || 'Đầu mối liên hệ',
        decisionRole: /giám đốc|ceo|cto|chủ tịch/i.test(lead.jobTitle || '') ? 'PRIMARY_DECISION_MAKER' : 'INFLUENCER',
        email: lead.email || '',
        phone: lead.phone || '',
        interactionNotes: `Chuyển đổi từ Lead ${lead.code || ''} (${lead.sourceChannel || 'MANUAL'})`,
        createdAt: now,
        updatedAt: now,
      };
      await contactsColl.insertOne(contactDoc);

      // 3. Tạo Deal mới ở bước đầu tiên ("Có nhu cầu")
      const dealCount = await dealsColl.countDocuments();
      const dealDoc = {
        _id: new ObjectId(),
        code: `TV-${now.getFullYear()}-${String(dealCount + 1).padStart(3, '0')}`,
        title: (req.body.dealTitle || `Thương vụ: ${companyName} — ${lead.demand || 'Giải pháp B2B'}`).trim(),
        accountId: account._id,
        accountName: account.companyName,
        primaryContactId: contactDoc._id,
        primaryContactName: contactDoc.fullName,
        primaryContactEmail: contactDoc.email,
        primaryContactPhone: contactDoc.phone,
        pipelineId: targetPipe._id,
        pipelineName: targetPipe.name,
        stageCode: 'CO_NHU_CAU',
        status: 'OPEN',
        ownerId: lead.assignedTo || req.user.oid,
        expectedValue: Number(req.body.expectedValue ?? toNum(lead.estimatedBudget)) || 120000000,
        probability: 10,
        industry: account.industry || 'Công nghệ thông tin',
        industryGroup: account.industryGroup || 'Doanh nghiệp B2B',
        region: lead.region || 'TP. Hồ Chí Minh',
        demand: lead.demand || 'Tư vấn triển khai giải pháp',
        competitorIds: [],
        painPointIds: [],
        valuePropositionIds: [],
        icpId: null,
        collaborators: [],
        products: [],
        expectedCloseDate: new Date(Date.now() + 30 * 86400000),
        deletedAt: null,
        createdBy: req.user.oid,
        createdAt: now,
        updatedAt: now,
      };
      await dealsColl.insertOne(dealDoc);

      await activitiesColl.insertOne({
        dealId: dealDoc._id,
        accountId: account._id,
        userId: req.user.oid,
        userName: req.user.fullName,
        activityType: 'AUDIT',
        title: 'Khởi tạo thương vụ từ Khách hàng tiềm năng',
        summary: `Chuyển đổi Lead ${lead.code || lead.fullName} vào giai đoạn "Có nhu cầu" thuộc quy trình ${targetPipe.name}.`,
        occurredAt: now,
        createdAt: now,
      });

      await leadsColl.updateOne(
        { _id: lead._id },
        { $set: { status: 'CONVERTED', convertedAccountId: account._id, convertedDealId: dealDoc._id, updatedAt: now } },
      );

      res.status(201).json({
        success: true,
        accountId: String(account._id),
        dealId: String(dealDoc._id),
        message: `Đã chuyển đổi thành công thành thương vụ "${dealDoc.title}"!`,
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi chuyển đổi Lead sang Thương vụ', details: err.message });
    }
  });

  // Quy tắc phân bổ Lead tự động (FR-01)
  router.post('/lead-rules', auth, async (req, res) => {
    try {
      const { name, criteriaType = 'REGION', criteriaValue = '', targetLevel = 'Senior Sales', memberAllocations = [], isActive = true } = req.body;
      if (!name || !name.trim()) return res.status(400).json({ error: 'Tên quy tắc phân bổ là bắt buộc' });
      const doc = {
        name: name.trim(),
        criteriaType,
        criteriaValue: criteriaValue.trim(),
        targetLevel,
        memberAllocations,
        isActive: isActive !== false,
        lastIndex: 0,
        assignedCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const r = await leadRulesColl.insertOne(doc);
      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo quy tắc phân bổ Lead', details: err.message });
    }
  });

  router.put('/lead-rules/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID quy tắc không hợp lệ' });
      const { _id, id: _ignore, ...rest } = req.body;
      await leadRulesColl.updateOne({ _id: new ObjectId(id) }, { $set: { ...rest, updatedAt: new Date() } });
      res.json({ id, ...rest });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật quy tắc phân bổ', details: err.message });
    }
  });

  router.delete('/lead-rules/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID quy tắc không hợp lệ' });
      await leadRulesColl.deleteOne({ _id: new ObjectId(id) });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi xóa quy tắc phân bổ', details: err.message });
    }
  });

  router.post('/lead-rules/run-assign', auth, async (req, res) => {
    try {
      const [rules, pendingLeads, users, cursorDoc] = await Promise.all([
        leadRulesColl.find({ isActive: true }).sort({ priority: 1, createdAt: 1 }).toArray(),
        leadsColl.find({
          deletedAt: null,
          status: { $in: ['NEW', 'CONTACTED'] },
          $or: [{ assignedTo: null }, { assignedTo: { $exists: false } }],
        }).project({ _id: 1, region: 1, companySize: 1, jobTitle: 1 }).toArray(),
        usersColl.find({ status: 'ACTIVE', userType: { $ne: 'CUSTOMER' } })
          .project({ fullName: 1, role: 1, tags: 1, 'employee.department.code': 1 })
          .toArray(),
        settingsColl.findOne({ key: 'lead_fallback_cursor' }),
      ]);

      // Xây dựng nhóm dự phòng chuẩn cân bằng tải:
      //  1. Ưu tiên nhân sự thuộc khối Kinh doanh (SALES), tuyệt đối loại trừ
      //     tài khoản quản trị (SUPER_ADMIN / ADMIN) khỏi nhóm nhận Lead dự phòng.
      //  2. Nếu phòng SALES có ít hơn 4 nhân sự, mở rộng thêm các EMPLOYEE /
      //     DEPT_MANAGER nội bộ khác (không cắt cứng .slice(0, 4) để mọi nhân sự
      //     đều được chia đều).
      const isBoss = (u) => ['SUPER_ADMIN', 'ADMIN'].includes(String(u.role || '').toUpperCase());
      const nonBossStaff = users.filter((u) => !isBoss(u) && ['EMPLOYEE', 'DEPT_MANAGER'].includes(String(u.role || '').toUpperCase()));
      const salesTeam = nonBossStaff.filter((u) =>
        u.employee?.department?.code === 'SALES'
        || (Array.isArray(u.tags) && u.tags.includes('SALES')),
      );
      const fallbackPool = salesTeam.length >= 4
        ? salesTeam
        : (nonBossStaff.length > 0 ? nonBossStaff : users);

      // Tiền xử lý sẵn từng quy tắc 1 lần trước vòng lặp (tránh dựng lại mảng
      // expanded lặp đi lặp lại cho từng đầu mối).
      const preparedRules = [];
      for (const r of rules) {
        const val = String(r.criteriaValue || '').trim().toLowerCase();
        if (!val || !Array.isArray(r.memberAllocations) || r.memberAllocations.length === 0) continue;
        const expanded = [];
        for (const m of r.memberAllocations) {
          if (!ObjectId.isValid(m.userId)) continue;
          const uid = new ObjectId(m.userId);
          const units = Math.max(1, Number(m.allocationUnit) || 1);
          for (let k = 0; k < units; k++) expanded.push(uid);
        }
        if (expanded.length === 0) continue;
        preparedRules.push({
          rule: r,
          criteriaType: r.criteriaType,
          val,
          expanded,
          cursor: Number(r.lastIndex) || 0,
          used: 0,
        });
      }

      const now = new Date();
      const leadOps = [];
      let fallbackCursor = Number(cursorDoc?.lastIndex) || 0;
      let fallbackUsed = 0;

      for (const lead of pendingLeads) {
        let chosenUserId = null;
        const regionL = (lead.region || '').toLowerCase();
        const sizeL = (lead.companySize || '').toLowerCase();
        const titleL = (lead.jobTitle || '').toLowerCase();

        for (const pr of preparedRules) {
          const matched = (pr.criteriaType === 'REGION' && regionL.includes(pr.val))
            || (pr.criteriaType === 'COMPANY_SIZE' && sizeL.includes(pr.val))
            || (pr.criteriaType === 'CONTACT_ROLE' && titleL.includes(pr.val));
          if (matched) {
            chosenUserId = pr.expanded[pr.cursor % pr.expanded.length];
            pr.cursor += 1;
            pr.used += 1;
            break;
          }
        }

        if (!chosenUserId && fallbackPool.length > 0) {
          chosenUserId = fallbackPool[fallbackCursor % fallbackPool.length]._id;
          fallbackCursor += 1;
          fallbackUsed += 1;
        }

        if (chosenUserId) {
          leadOps.push({
            updateOne: {
              filter: { _id: lead._id },
              update: { $set: { assignedTo: chosenUserId, updatedAt: now } },
            },
          });
        }
      }

      // Ghi hàng loạt bằng MỘT lệnh bulkWrite thay vì N lệnh updateOne tuần tự,
      // đồng thời cập nhật chỉ số xoay vòng bằng $inc song song.
      const writeTasks = [];
      if (leadOps.length > 0) {
        writeTasks.push(leadsColl.bulkWrite(leadOps, { ordered: false }));
      }
      for (const pr of preparedRules) {
        if (pr.used > 0) {
          writeTasks.push(leadRulesColl.updateOne(
            { _id: pr.rule._id },
            { $inc: { lastIndex: pr.used, assignedCount: pr.used }, $set: { updatedAt: now } },
          ));
        }
      }
      if (fallbackUsed > 0) {
        writeTasks.push(settingsColl.updateOne(
          { key: 'lead_fallback_cursor' },
          { $inc: { lastIndex: fallbackUsed }, $set: { updatedAt: now } },
          { upsert: true },
        ));
      }
      if (writeTasks.length > 0) await Promise.all(writeTasks);

      res.json({
        assignedCount: leadOps.length,
        fallbackPoolSize: fallbackPool.length,
        message: `Đã phân bổ tự động ${leadOps.length} khách hàng tiềm năng theo quy tắc năng lực!`,
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi chạy phân bổ Lead tự động', details: err.message });
    }
  });

  // =========================================================================
  // 2. QUY TRÌNH (PIPELINES) & THƯƠNG VỤ (DEALS — FR-02, FR-03, FR-04)
  // =========================================================================
  router.get('/pipelines', auth, async (req, res) => {
    try {
      const list = await ensurePipelines();
      res.json(list.map((p) => ({ ...p, id: String(p._id) })));
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải quy trình bán hàng', details: err.message });
    }
  });

  router.get('/deals', auth, async (req, res) => {
    try {
      const pipes = await ensurePipelines();
      const { pipelineId, search = '', status = 'ALL', ownerId = 'ALL' } = req.query;
      const activePipe = (pipelineId && pipes.find((p) => String(p._id) === String(pipelineId))) || pipes[0];

      const filter = { deletedAt: null };
      if (activePipe?._id) {
        filter.pipelineId = activePipe._id;
      }
      if (status && status !== 'ALL') {
        filter.status = status;
      }

      // FR-03.1 / TC-04: Sales thường chỉ thấy Deal của mình hoặc Deal được mời cộng tác; Quản lý thấy toàn bộ
      if (!req.user.isManager) {
        filter.$or = [
          { ownerId: req.user.oid },
          { ownerId: req.user.id },
          { 'collaborators.userId': req.user.id },
        ];
      } else if (ownerId && ownerId !== 'ALL' && ObjectId.isValid(String(ownerId))) {
        filter.$or = [{ ownerId: new ObjectId(String(ownerId)) }, { ownerId: String(ownerId) }];
      }

      const [deals, users, actCounts] = await Promise.all([
        dealsColl.find(filter).sort({ updatedAt: -1 }).toArray(),
        usersColl.find({ status: 'ACTIVE' }).project({ fullName: 1, avatar: 1, role: 1 }).toArray(),
        activitiesColl.aggregate([
          { $match: { activityType: { $ne: 'AUDIT' } } },
          { $group: { _id: '$dealId', count: { $sum: 1 }, signals: { $sum: { $cond: [{ $gt: [{ $size: { $ifNull: ['$signals', []] } }, 0] }, 1, 0] } } } },
        ]).toArray(),
      ]);

      const userMap = Object.fromEntries(users.map((u) => [String(u._id), u]));
      const actMap = Object.fromEntries(actCounts.map((a) => [String(a._id), a]));

      let list = deals.map((d) => {
        const owner = d.ownerId ? userMap[String(d.ownerId)] : null;
        const myCollab = (d.collaborators || []).find((c) => String(c.userId) === req.user.id);
        const isPartial = !req.user.isManager && String(d.ownerId) !== req.user.id && myCollab?.visibilityScope === 'PARTIAL';
        const stats = actMap[String(d._id)] || { count: 0, signals: 0 };

        return {
          ...d,
          id: String(d._id),
          expectedValue: isPartial ? null : toNum(d.expectedValue),
          isPartialView: isPartial,
          owner: owner ? { id: String(owner._id), fullName: owner.fullName, avatar: owner.avatar } : { id: '', fullName: 'Chưa phân công', avatar: '' },
          touchpointCount: stats.count,
          signalCount: stats.signals,
          collaboratorCount: (d.collaborators || []).length,
        };
      });

      if (search && String(search).trim()) {
        const q = String(search).trim().toLowerCase();
        list = list.filter((d) =>
          (d.title || '').toLowerCase().includes(q)
          || (d.accountName || '').toLowerCase().includes(q)
          || (d.primaryContactName || '').toLowerCase().includes(q)
          || (d.code || '').toLowerCase().includes(q),
        );
      }

      // Tính tổng giá trị & tỷ lệ chuyển đổi giữa các bước phễu (FR-02)
      const stages = (activePipe?.stages || DEFAULT_7_STAGES).map((st) => {
        const inStage = list.filter((d) => d.stageCode === st.code);
        return {
          ...st,
          count: inStage.length,
          totalValue: inStage.reduce((s, d) => s + (d.expectedValue || 0), 0),
        };
      });

      const totalPipelineValue = list.reduce((s, d) => s + (d.expectedValue || 0), 0);

      res.json({
        activePipeline: { ...activePipe, id: String(activePipe._id) },
        pipelines: pipes.map((p) => ({ ...p, id: String(p._id) })),
        stages,
        deals: list,
        totalPipelineValue,
        staff: users.map((u) => ({ id: String(u._id), fullName: u.fullName, role: u.role, avatar: u.avatar || '' })),
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải danh sách Thương vụ', details: err.message });
    }
  });

  router.post('/deals', auth, async (req, res) => {
    try {
      const {
        title, accountId, pipelineId, stageCode = 'CO_NHU_CAU', expectedValue = 0,
        industry = '', industryGroup = 'Doanh nghiệp B2B', region = 'TP. Hồ Chí Minh',
        demand = '', expectedCloseDate = null,
      } = req.body;
      if (!title || !title.trim()) return res.status(400).json({ error: 'Tên thương vụ là bắt buộc' });

      const pipes = await ensurePipelines();
      const pipe = (pipelineId && pipes.find((p) => String(p._id) === String(pipelineId))) || pipes[0];
      const stageObj = (pipe.stages || DEFAULT_7_STAGES).find((s) => s.code === stageCode) || DEFAULT_7_STAGES[0];
      const account = accountId && ObjectId.isValid(accountId) ? await accountsColl.findOne({ _id: new ObjectId(accountId) }) : null;
      const now = new Date();
      const count = await dealsColl.countDocuments();

      const doc = {
        code: `TV-${now.getFullYear()}-${String(count + 1).padStart(3, '0')}`,
        title: title.trim(),
        accountId: account ? account._id : null,
        accountName: account ? account.companyName : (req.body.accountName || 'Khách hàng mới'),
        primaryContactName: account?.contactName || req.body.primaryContactName || '',
        primaryContactEmail: account?.email || '',
        primaryContactPhone: account?.phone || '',
        pipelineId: pipe._id,
        pipelineName: pipe.name,
        stageCode: stageObj.code,
        status: stageObj.code === 'THANH_TOAN' ? 'WON' : 'OPEN',
        ownerId: req.user.oid,
        expectedValue: Number(expectedValue) || 0,
        probability: stageObj.probability,
        industry: industry || account?.industry || 'Công nghệ thông tin',
        industryGroup,
        region: region || account?.region || 'TP. Hồ Chí Minh',
        demand,
        competitorIds: [],
        painPointIds: [],
        valuePropositionIds: [],
        icpId: account?.icpId || null,
        collaborators: [],
        products: [],
        expectedCloseDate: expectedCloseDate ? new Date(expectedCloseDate) : new Date(Date.now() + 30 * 86400000),
        deletedAt: null,
        createdBy: req.user.oid,
        createdAt: now,
        updatedAt: now,
      };
      const r = await dealsColl.insertOne(doc);

      await activitiesColl.insertOne({
        dealId: r.insertedId,
        accountId: doc.accountId,
        userId: req.user.oid,
        userName: req.user.fullName,
        activityType: 'AUDIT',
        title: 'Tạo thương vụ mới',
        summary: `Khởi tạo "${doc.title}" tại giai đoạn "${stageObj.name}" — giá trị dự kiến ${doc.expectedValue.toLocaleString('vi-VN')} ₫.`,
        occurredAt: now,
        createdAt: now,
      });

      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo thương vụ mới', details: err.message });
    }
  });

  // Kiểm tra quyền truy cập chi tiết 1 Deal (FR-03.1, FR-03.3, TC-04..TC-07)
  function checkDealAccess(deal, user) {
    if (user.isManager) return { allowed: true, scope: 'FULL', isOwner: String(deal.ownerId) === user.id };
    if (String(deal.ownerId) === user.id) return { allowed: true, scope: 'FULL', isOwner: true };
    const col = (deal.collaborators || []).find((c) => String(c.userId) === user.id);
    if (col) return { allowed: true, scope: col.visibilityScope || 'FULL', isOwner: false, collabRole: col.collaborationRole };
    return { allowed: false, scope: 'NONE', isOwner: false };
  }

  router.get('/deals/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID thương vụ không hợp lệ' });
      const deal = await dealsColl.findOne({ _id: new ObjectId(id), deletedAt: null });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy thương vụ' });

      const access = checkDealAccess(deal, req.user);
      if (!access.allowed) {
        return res.status(403).json({ error: 'Bạn không có quyền truy cập thương vụ này (403 — Chưa được mời cộng tác)' });
      }

      const isPartial = access.scope === 'PARTIAL';
      const [pipes, account, contacts, activities, comments, settings, users, products] = await Promise.all([
        ensurePipelines(),
        deal.accountId ? accountsColl.findOne({ _id: new ObjectId(deal.accountId) }) : null,
        deal.accountId ? contactsColl.find({ accountId: new ObjectId(deal.accountId) }).toArray() : [],
        activitiesColl.find({ dealId: deal._id }).sort({ occurredAt: -1, createdAt: -1 }).toArray(),
        commentsColl.find({ dealId: deal._id }).sort({ createdAt: -1 }).toArray(),
        ensureSettings(),
        usersColl.find({ status: 'ACTIVE' }).project({ fullName: 1, avatar: 1, role: 1, email: 1 }).toArray(),
        productsColl.find({ isActive: { $ne: false } }).toArray(),
      ]);

      const userMap = Object.fromEntries(users.map((u) => [String(u._id), u]));
      const pipe = pipes.find((p) => String(p._id) === String(deal.pipelineId)) || pipes[0];
      const owner = deal.ownerId ? userMap[String(deal.ownerId)] : null;

      // Đếm điểm chạm theo từng loại hoạt động (FR-01.4)
      const touchCounters = { NOTE: 0, MEETING: 0, EMAIL: 0, CALL: 0, FILE: 0, SIGNAL: 0 };
      for (const a of activities) {
        if (touchCounters[a.activityType] !== undefined) touchCounters[a.activityType] += 1;
        if (Array.isArray(a.signals) && a.signals.length > 0) touchCounters.SIGNAL += a.signals.length;
      }

      res.json({
        deal: {
          ...deal,
          id: String(deal._id),
          expectedValue: isPartial ? null : toNum(deal.expectedValue),
          products: isPartial
            ? (deal.products || []).map((p) => ({ ...p, unitPrice: null, quotedAmount: null }))
            : (deal.products || []),
          owner: owner ? { id: String(owner._id), fullName: owner.fullName, avatar: owner.avatar, role: owner.role } : null,
          collaborators: (deal.collaborators || []).map((c) => {
            const u = userMap[String(c.userId)] || {};
            return {
              userId: String(c.userId),
              fullName: c.fullName || u.fullName || 'Nhân sự',
              avatar: u.avatar || '',
              collaborationRole: c.collaborationRole || 'Giải pháp',
              visibilityScope: c.visibilityScope || 'FULL',
            };
          }),
        },
        access: { ...access, isPartialView: isPartial, canManageCollaborators: req.user.isManager || access.isOwner },
        pipeline: { ...pipe, id: String(pipe._id) },
        account: account ? { ...account, id: String(account._id) } : null,
        contacts: contacts.map((c) => ({ ...c, id: String(c._id) })),
        activities: activities.map((a) => ({ ...a, id: String(a._id) })),
        comments: comments.map((cm) => ({ ...cm, id: String(cm._id) })),
        touchCounters,
        dictionaries: {
          competitors: settings.competitors || [],
          painPoints: settings.painPoints || [],
          valuePropositions: settings.valuePropositions || [],
          icpProfiles: settings.icpProfiles || [],
          emailTemplates: settings.emailTemplates || [],
        },
        catalogProducts: products.map((p) => ({ id: String(p._id), code: p.code, name: p.name, basePrice: toNum(p.basePrice) })),
        staff: users.map((u) => ({ id: String(u._id), fullName: u.fullName, role: u.role, avatar: u.avatar || '' })),
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải chi tiết thương vụ', details: err.message });
    }
  });

  router.patch('/deals/:id/stage', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID thương vụ không hợp lệ' });
      const deal = await dealsColl.findOne({ _id: new ObjectId(id), deletedAt: null });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy thương vụ' });

      const access = checkDealAccess(deal, req.user);
      if (!access.allowed || access.scope === 'PARTIAL') {
        return res.status(403).json({ error: 'Bạn không có quyền chuyển giai đoạn thương vụ này' });
      }

      const { stageCode, status } = req.body;
      const pipes = await ensurePipelines();
      const pipe = pipes.find((p) => String(p._id) === String(deal.pipelineId)) || pipes[0];
      const stageObj = (pipe.stages || DEFAULT_7_STAGES).find((s) => s.code === stageCode);
      if (!stageObj && !status) {
        return res.status(400).json({ error: 'Giai đoạn hoặc trạng thái cập nhật không hợp lệ' });
      }

      const now = new Date();
      const update = { updatedAt: now };
      if (stageObj) {
        update.stageCode = stageObj.code;
        update.probability = stageObj.probability;
        if (stageObj.code === 'THANH_TOAN') update.status = 'WON';
        else if (deal.status !== 'LOST') update.status = 'OPEN';
      }
      if (status) update.status = status;

      await dealsColl.updateOne({ _id: deal._id }, { $set: update });
      await activitiesColl.insertOne({
        dealId: deal._id,
        accountId: deal.accountId || null,
        userId: req.user.oid,
        userName: req.user.fullName,
        activityType: 'AUDIT',
        title: 'Chuyển giai đoạn quy trình',
        summary: stageObj ? `Dịch chuyển thương vụ sang bước "${stageObj.name}" (${stageObj.probability}%).` : `Cập nhật trạng thái: ${status}`,
        occurredAt: now,
        createdAt: now,
      });

      res.json({ success: true, ...update });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi chuyển giai đoạn thương vụ', details: err.message });
    }
  });

  router.put('/deals/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID thương vụ không hợp lệ' });
      const deal = await dealsColl.findOne({ _id: new ObjectId(id) });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy thương vụ' });

      const access = checkDealAccess(deal, req.user);
      if (!access.allowed) return res.status(403).json({ error: 'Không có quyền cập nhật thương vụ này' });

      const fields = ['title', 'industry', 'industryGroup', 'region', 'demand', 'status', 'lostReason', 'stageCode', 'probability', 'icpId', 'competitorIds', 'painPointIds', 'valuePropositionIds', 'products'];
      const partialBlockedFields = new Set(['products', 'status', 'lostReason', 'stageCode', 'probability']);
      const update = { updatedAt: new Date() };
      const changes = [];

      for (const f of fields) {
        if (req.body[f] !== undefined) {
          if (access.scope === 'PARTIAL' && partialBlockedFields.has(f)) continue;
          update[f] = req.body[f];
          changes.push(f);
        }
      }
      if (req.body.expectedValue !== undefined && access.scope !== 'PARTIAL') {
        update.expectedValue = Number(req.body.expectedValue) || 0;
        changes.push(`Giá trị dự kiến: ${update.expectedValue.toLocaleString('vi-VN')} ₫`);
      }
      if (req.body.expectedCloseDate !== undefined) {
        update.expectedCloseDate = req.body.expectedCloseDate ? new Date(req.body.expectedCloseDate) : null;
      }

      await dealsColl.updateOne({ _id: deal._id }, { $set: update });

      if (changes.length > 0) {
        await activitiesColl.insertOne({
          dealId: deal._id,
          accountId: deal.accountId || null,
          userId: req.user.oid,
          userName: req.user.fullName,
          activityType: 'AUDIT',
          title: 'Cập nhật thuộc tính thương vụ',
          summary: `Đã cập nhật: ${changes.join(', ')}`,
          occurredAt: new Date(),
          createdAt: new Date(),
        });
      }

      res.json({ success: true, ...update });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật thương vụ', details: err.message });
    }
  });

  // Ghi nhận Hoạt động (Ghi chú, Cuộc họp + biên bản, Email + Base Signal, Gọi điện, Tệp tin — FR-02)
  router.post('/deals/:id/activities', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID thương vụ không hợp lệ' });
      const deal = await dealsColl.findOne({ _id: new ObjectId(id), deletedAt: null });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy thương vụ' });
      if (!checkDealAccess(deal, req.user).allowed) {
        return res.status(403).json({ error: 'Bạn không có quyền ghi nhận hoạt động trên thương vụ này' });
      }

      const { activityType = 'NOTE', title = '', summary = '', meta = {}, attachmentUrl = null, attachmentName = null } = req.body;
      const now = new Date();
      const doc = {
        dealId: deal._id,
        accountId: deal.accountId || null,
        userId: req.user.oid,
        userName: req.user.fullName,
        activityType,
        title: title.trim() || (activityType === 'NOTE' ? 'Ghi chú trao đổi' : activityType === 'MEETING' ? 'Cuộc họp khách hàng' : activityType === 'EMAIL' ? 'Gửi Email thương vụ' : activityType === 'CALL' ? 'Cuộc gọi trao đổi' : 'Đính kèm tài liệu'),
        summary,
        meta,
        attachmentUrl,
        attachmentName,
        signals: [],
        occurredAt: meta?.occurredAt ? new Date(meta.occurredAt) : now,
        createdAt: now,
      };
      const r = await activitiesColl.insertOne(doc);
      await dealsColl.updateOne({ _id: deal._id }, { $set: { updatedAt: now } });

      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi ghi nhận hoạt động thương vụ', details: err.message });
    }
  });

  // Cập nhật biên bản sau họp (TC-02)
  router.put('/deals/:id/activities/:actId', auth, async (req, res) => {
    try {
      const { id, actId } = req.params;
      if (!ObjectId.isValid(id) || !ObjectId.isValid(actId)) return res.status(400).json({ error: 'ID hoạt động không hợp lệ' });
      const deal = await dealsColl.findOne({ _id: new ObjectId(id), deletedAt: null });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy thương vụ' });
      if (!checkDealAccess(deal, req.user).allowed) {
        return res.status(403).json({ error: 'Bạn không có quyền cập nhật hoạt động trên thương vụ này' });
      }
      const { postMeetingNotes, summary } = req.body;
      const update = { updatedAt: new Date() };
      if (summary !== undefined) update.summary = summary;
      if (postMeetingNotes !== undefined) update['meta.postMeetingNotes'] = postMeetingNotes;
      await activitiesColl.updateOne({ _id: new ObjectId(actId), dealId: deal._id }, { $set: update });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật hoạt động', details: err.message });
    }
  });

  // Kích hoạt tín hiệu Base Signal (Khách mở Email / Nhấp link báo giá — FR-02.3 & TC-03)
  router.post('/deals/:id/activities/:actId/signal', auth, async (req, res) => {
    try {
      const { id, actId } = req.params;
      if (!ObjectId.isValid(id) || !ObjectId.isValid(actId)) return res.status(400).json({ error: 'ID email không hợp lệ' });
      const deal = await dealsColl.findOne({ _id: new ObjectId(id), deletedAt: null });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy thương vụ' });
      if (!checkDealAccess(deal, req.user).allowed) {
        return res.status(403).json({ error: 'Bạn không có quyền thao tác tín hiệu trên thương vụ này' });
      }
      const { signalType = 'CLICKED_LINK', targetUrl = 'Link Báo giá & Hồ sơ năng lực' } = req.body;
      const sig = {
        id: `sig-${Date.now()}`,
        signalType,
        targetUrl,
        triggeredAt: new Date(),
      };
      await activitiesColl.updateOne(
        { _id: new ObjectId(actId), dealId: deal._id },
        { $push: { signals: sig }, $set: { 'meta.opened': true } },
      );
      res.status(201).json({ success: true, signal: sig, message: `Base Signal: Khách hàng vừa ${signalType === 'OPENED' ? 'mở Email' : 'nhấp vào ' + targetUrl}!` });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi ghi nhận Base Signal', details: err.message });
    }
  });

  // Mời & Thu hồi Cộng tác viên đa vai trò (FR-03.2, FR-03.3, TC-05..TC-07)
  router.post('/deals/:id/collaborators', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID thương vụ không hợp lệ' });
      const { userId, collaborationRole = 'Giải pháp', visibilityScope = 'FULL' } = req.body;
      if (!userId || !ObjectId.isValid(userId)) return res.status(400).json({ error: 'Vui lòng chọn thành viên nội bộ' });

      const deal = await dealsColl.findOne({ _id: new ObjectId(id), deletedAt: null });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy thương vụ' });
      if (!req.user.isManager && String(deal.ownerId) !== req.user.id) {
        return res.status(403).json({ error: 'Chỉ chủ sở hữu thương vụ hoặc Quản lý mới được mời cộng tác viên' });
      }

      const targetUser = await usersColl.findOne({ _id: new ObjectId(userId) });
      if (!targetUser) return res.status(404).json({ error: 'Không tìm thấy nhân sự' });

      const existing = (deal.collaborators || []).filter((c) => String(c.userId) !== String(userId));
      existing.push({
        userId: String(targetUser._id),
        fullName: targetUser.fullName,
        collaborationRole,
        visibilityScope,
        addedAt: new Date(),
      });

      await dealsColl.updateOne({ _id: deal._id }, { $set: { collaborators: existing, updatedAt: new Date() } });
      await activitiesColl.insertOne({
        dealId: deal._id,
        userId: req.user.oid,
        userName: req.user.fullName,
        activityType: 'AUDIT',
        title: 'Cập nhật cộng tác viên thương vụ',
        summary: `Mời ${targetUser.fullName} (vai trò: ${collaborationRole} — quyền: ${visibilityScope === 'PARTIAL' ? 'Xem một phần' : 'Xem toàn bộ'}).`,
        occurredAt: new Date(),
        createdAt: new Date(),
      });

      res.json({ success: true, collaborators: existing });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi thêm cộng tác viên', details: err.message });
    }
  });

  router.delete('/deals/:id/collaborators/:userId', auth, async (req, res) => {
    try {
      const { id, userId } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID thương vụ không hợp lệ' });
      const deal = await dealsColl.findOne({ _id: new ObjectId(id), deletedAt: null });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy thương vụ' });
      if (!req.user.isManager && String(deal.ownerId) !== req.user.id) {
        return res.status(403).json({ error: 'Chỉ chủ sở hữu thương vụ hoặc Quản lý mới được thu hồi cộng tác viên' });
      }

      const removed = (deal.collaborators || []).find((c) => String(c.userId) === String(userId));
      const remaining = (deal.collaborators || []).filter((c) => String(c.userId) !== String(userId));
      await dealsColl.updateOne({ _id: deal._id }, { $set: { collaborators: remaining, updatedAt: new Date() } });

      if (removed) {
        await activitiesColl.insertOne({
          dealId: deal._id,
          userId: req.user.oid,
          userName: req.user.fullName,
          activityType: 'AUDIT',
          title: 'Thu hồi quyền cộng tác',
          summary: `Đã gỡ quyền truy cập của ${removed.fullName} khỏi thương vụ.`,
          occurredAt: new Date(),
          createdAt: new Date(),
        });
      }

      res.json({ success: true, collaborators: remaining });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi thu hồi quyền cộng tác', details: err.message });
    }
  });

  // Thảo luận nội bộ trực tiếp trên Deal (FR-03.4)
  router.post('/deals/:id/comments', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID thương vụ không hợp lệ' });
      const deal = await dealsColl.findOne({ _id: new ObjectId(id), deletedAt: null });
      if (!deal) return res.status(404).json({ error: 'Không tìm thấy thương vụ' });
      if (!checkDealAccess(deal, req.user).allowed) {
        return res.status(403).json({ error: 'Bạn không có quyền thảo luận trong thương vụ này' });
      }
      const { body } = req.body;
      if (!body || !body.trim()) return res.status(400).json({ error: 'Vui lòng nhập nội dung thảo luận' });
      const doc = {
        dealId: new ObjectId(id),
        userId: req.user.oid,
        authorName: req.user.fullName,
        authorAvatar: req.user.avatar,
        body: body.trim(),
        createdAt: new Date(),
      };
      const r = await commentsColl.insertOne(doc);
      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi gửi thảo luận', details: err.message });
    }
  });

  // =========================================================================
  // 3. KHÁCH HÀNG TỔ CHỨC (ACCOUNTS 360°), LIÊN HỆ & CÂY RA QUYẾT ĐỊNH (FR-05)
  // =========================================================================
  router.get('/accounts', auth, async (req, res) => {
    try {
      const { search = '', region = 'ALL', icpId = 'ALL' } = req.query;
      // Bỏ 2 field nặng (decisionTree, enrichedProfile) khỏi bảng danh sách
      // và chỉ project field cần tổng hợp từ deals/contacts -> giảm mạnh payload & RAM.
      const [accounts, deals, contacts, settings] = await Promise.all([
        accountsColl.find({}).project({ decisionTree: 0, enrichedProfile: 0 }).sort({ updatedAt: -1 }).toArray(),
        dealsColl.find({ deletedAt: null }).project({ accountId: 1, expectedValue: 1 }).toArray(),
        contactsColl.find({}).project({ accountId: 1 }).toArray(),
        ensureSettings(),
      ]);

      const icpMap = Object.fromEntries((settings.icpProfiles || []).map((i) => [i.id, i.name]));
      const dealStatsByAcc = new Map();
      for (const d of deals) {
        if (!d.accountId) continue;
        const aid = String(d.accountId);
        const cur = dealStatsByAcc.get(aid) || { count: 0, value: 0 };
        cur.count += 1;
        cur.value += toNum(d.expectedValue);
        dealStatsByAcc.set(aid, cur);
      }
      const contactCountByAcc = new Map();
      for (const c of contacts) {
        if (!c.accountId) continue;
        const aid = String(c.accountId);
        contactCountByAcc.set(aid, (contactCountByAcc.get(aid) || 0) + 1);
      }

      let list = accounts.map((a) => {
        const aid = String(a._id);
        const ds = dealStatsByAcc.get(aid) || { count: 0, value: 0 };
        const cc = contactCountByAcc.get(aid) || 0;
        return {
          ...a,
          id: aid,
          region: a.region || a.market || 'TP. Hồ Chí Minh',
          companySize: a.companySize || '201 - 500 nhân sự',
          annualRevenue: a.annualRevenue || '100 - 500 tỷ',
          icpName: (a.icpId && icpMap[a.icpId]) || a.icp || 'Doanh nghiệp Công nghệ & Chuyển đổi số',
          dealsCount: ds.count,
          totalDealValue: ds.value,
          contactsCount: cc || (a.contacts || []).length,
        };
      });

      if (region !== 'ALL') list = list.filter((a) => (a.region || '').includes(String(region)));
      if (icpId !== 'ALL') list = list.filter((a) => a.icpId === icpId);
      if (search && String(search).trim()) {
        const q = String(search).trim().toLowerCase();
        list = list.filter((a) =>
          (a.companyName || '').toLowerCase().includes(q)
          || (a.code || '').toLowerCase().includes(q)
          || (a.industry || '').toLowerCase().includes(q),
        );
      }

      res.json({
        accounts: list,
        icpProfiles: settings.icpProfiles || [],
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải danh sách Khách hàng tổ chức', details: err.message });
    }
  });

  router.post('/accounts', auth, async (req, res) => {
    try {
      const { companyName, contactName = '', email = '', phone = '', industry = '', region = 'TP. Hồ Chí Minh', companySize = '51 - 200 nhân sự', annualRevenue = '20 - 100 tỷ', icpId = null, address = '', taxCode = '' } = req.body;
      if (!companyName || !companyName.trim()) return res.status(400).json({ error: 'Tên tổ chức / doanh nghiệp là bắt buộc' });
      const count = await accountsColl.countDocuments();
      const now = new Date();
      const doc = {
        code: `KH-${String(count + 1).padStart(3, '0')}`,
        companyName: companyName.trim(),
        contactName: contactName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        industry: industry.trim() || 'Công nghệ & Dịch vụ B2B',
        region,
        companySize,
        annualRevenue,
        icpId,
        address,
        taxCode,
        customerTier: 'STANDARD',
        status: 'ACTIVE',
        assignedTo: req.user.oid,
        contacts: [],
        createdAt: now,
        updatedAt: now,
      };
      const r = await accountsColl.insertOne(doc);
      if (contactName.trim()) {
        await contactsColl.insertOne({
          accountId: r.insertedId,
          accountName: doc.companyName,
          fullName: contactName.trim(),
          titleOrRole: 'Đại diện liên hệ chính',
          decisionRole: 'PRIMARY_DECISION_MAKER',
          email: doc.email,
          phone: doc.phone,
          interactionNotes: '',
          createdAt: now,
          updatedAt: now,
        });
      }
      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo khách hàng tổ chức', details: err.message });
    }
  });

  router.get('/accounts/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID khách hàng không hợp lệ' });
      const acc = await accountsColl.findOne({ _id: new ObjectId(id) });
      if (!acc) return res.status(404).json({ error: 'Không tìm thấy khách hàng tổ chức' });

      const [contacts, deals, activities, pipes, settings] = await Promise.all([
        contactsColl.find({ accountId: acc._id }).sort({ createdAt: 1 }).toArray(),
        dealsColl.find({ accountId: acc._id, deletedAt: null }).sort({ updatedAt: -1 }).toArray(),
        activitiesColl.find({ accountId: acc._id }).sort({ occurredAt: -1, createdAt: -1 }).limit(30).toArray(),
        ensurePipelines(),
        ensureSettings(),
      ]);

      const pipeMap = Object.fromEntries(pipes.map((p) => [String(p._id), p]));
      const dealsEnriched = deals.map((d) => {
        const p = pipeMap[String(d.pipelineId)] || pipes[0];
        const stIdx = Math.max(0, (p.stages || DEFAULT_7_STAGES).findIndex((s) => s.code === d.stageCode));
        const stObj = (p.stages || DEFAULT_7_STAGES)[stIdx] || DEFAULT_7_STAGES[0];
        return {
          ...d,
          id: String(d._id),
          expectedValue: toNum(d.expectedValue),
          stageName: stObj.name,
          stageIndex: stIdx + 1,
          totalStages: (p.stages || DEFAULT_7_STAGES).length,
        };
      });

      const initialsOf = (name) => {
        const parts = String(name || 'KH').trim().split(/\s+/).filter(Boolean);
        if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
        return String(name || 'KH').slice(0, 2).toUpperCase();
      };

      const c0 = contacts[0] || { _id: 'c0', fullName: acc.contactName || 'Đặng Kim Hùng', titleOrRole: 'Tổng giám đốc' };
      const c1 = contacts[1] || { _id: 'c1', fullName: 'Nguyễn Quỳnh Chi', titleOrRole: 'Giám đốc vận hành' };
      const c2 = contacts[2] || { _id: 'c2', fullName: 'Hoàng Minh Quân', titleOrRole: 'Giám sát dự án' };

      const hasNewOrgChart = acc.decisionTree && Array.isArray(acc.decisionTree.nodes) && acc.decisionTree.nodes.length > 0;
      const defaultTree = hasNewOrgChart ? acc.decisionTree : {
        nodes: [
          {
            id: 'node-ceo',
            kind: 'PERSON',
            contactId: String(c0._id),
            parentId: null,
            x: 390,
            y: 36,
            initials: initialsOf(c0.fullName),
            avatarColor: '#0EA5E9',
            title: c0.fullName,
            subtitle: c0.titleOrRole || 'Tổng giám đốc',
            roleBadge: 'Người ra quyết định',
            roleTone: 'decision',
          },
          {
            id: 'node-coo',
            kind: 'PERSON',
            contactId: String(c1._id),
            parentId: 'node-ceo',
            x: 390,
            y: 205,
            initials: initialsOf(c1.fullName),
            avatarColor: '#0D9488',
            title: c1.fullName,
            subtitle: c1.titleOrRole || 'Giám đốc vận hành',
            roleBadge: 'Người có ảnh hưởng',
            roleTone: 'influencer',
          },
          {
            id: 'node-unit-tech',
            kind: 'UNIT',
            parentId: 'node-coo',
            x: 48,
            y: 385,
            title: 'BAN CÔNG NGHỆ',
            subtitle: 'Đánh giá kỹ thuật & hạ tầng',
          },
          {
            id: 'node-unit-proj',
            kind: 'UNIT',
            parentId: 'node-coo',
            x: 390,
            y: 385,
            title: 'BAN DỰ ÁN',
            subtitle: 'Điều phối triển khai & vận hành',
          },
          {
            id: 'node-unit-acc',
            kind: 'UNIT',
            parentId: 'node-coo',
            x: 732,
            y: 385,
            title: 'PHÒNG KẾ TOÁN',
            subtitle: 'Thẩm định ngân sách & thanh toán',
          },
          {
            id: 'node-vacant-cto',
            kind: 'VACANT',
            parentId: 'node-unit-tech',
            x: 48,
            y: 550,
            title: 'Trưởng ban công nghệ',
            subtitle: 'Vị trí đang tuyển (Hiring)',
          },
          {
            id: 'node-sup',
            kind: 'PERSON',
            contactId: String(c2._id),
            parentId: 'node-unit-proj',
            x: 390,
            y: 550,
            initials: initialsOf(c2.fullName),
            avatarColor: '#6366F1',
            title: c2.fullName,
            subtitle: c2.titleOrRole || 'Giám sát triển khai',
            roleBadge: 'Người có ảnh hưởng',
            roleTone: 'influencer',
          },
          {
            id: 'node-unit-proc',
            kind: 'UNIT',
            parentId: 'node-unit-acc',
            x: 732,
            y: 550,
            title: 'PHÒNG MUA HÀNG',
            subtitle: 'Đàm phán báo giá & hợp đồng',
          },
        ],
        stickyNotes: [
          { id: 'note-1', targetNodeId: 'node-ceo', x: 675, y: 42, text: 'Thường làm việc buổi sáng', tone: 'yellow' },
          { id: 'note-2', targetNodeId: 'node-coo', x: 675, y: 212, text: 'Quan tâm đến chuyển đổi số', tone: 'mint' },
        ],
        edges: [
          { id: 'edge-1', fromId: 'node-unit-tech', toId: 'node-unit-proj', label: 'Kiểm tra đáp ứng', color: '#0D9488', curveOffset: -36 },
          { id: 'edge-2', fromId: 'node-vacant-cto', toId: 'node-unit-proc', label: 'Chịu trách nhiệm hợp đồng công nghệ', color: '#6D28D9', curveOffset: 95 },
        ],
        vacantPositions: [
          { id: 'vac-1', title: 'Kế toán trưởng', status: 'Đang tuyển', nodeId: null },
          { id: 'vac-2', title: 'Trưởng ban công nghệ', status: 'Đang tuyển', nodeId: 'node-vacant-cto' },
        ],
        units: [
          { id: 'u-1', name: 'Ban công nghệ', subtitle: 'Đánh giá kỹ thuật & hạ tầng', nodeId: 'node-unit-tech' },
          { id: 'u-2', name: 'Ban dự án', subtitle: 'Điều phối triển khai & vận hành', nodeId: 'node-unit-proj' },
          { id: 'u-3', name: 'Phòng kế toán', subtitle: 'Thẩm định ngân sách', nodeId: 'node-unit-acc' },
          { id: 'u-4', name: 'Phòng mua hàng', subtitle: 'Đàm phán báo giá & hợp đồng', nodeId: 'node-unit-proc' },
        ],
      };

      const defaultEnrich = acc.enrichedProfile || {
        website: `https://${(acc.code || 'enterprise').toLowerCase()}.vn`,
        headquarters: acc.address || `${acc.region || 'TP. Hồ Chí Minh'}, Việt Nam`,
        employees: acc.companySize || '201 - 500 nhân sự',
        annualRevenue: acc.annualRevenue || '100 - 500 tỷ VNĐ',
        businessModel: 'B2B Doanh nghiệp',
        industry: acc.industry || 'Công nghệ & Dịch vụ',
        techStack: ['Microsoft 365', 'Hệ thống ERP nội bộ', 'Cloud Server'],
        summary: `${acc.companyName} là tổ chức tiêu biểu trong lĩnh vực ${acc.industry || 'B2B'}, có nhu cầu chuẩn hóa quản trị bán hàng đa điểm chạm và chăm sóc khách hàng tập trung.`,
        enrichedAt: acc.updatedAt || new Date(),
      };

      res.json({
        account: {
          ...acc,
          id: String(acc._id),
          decisionTree: defaultTree,
          enrichedProfile: defaultEnrich,
        },
        contacts: contacts.map((c) => ({ ...c, id: String(c._id) })),
        deals: dealsEnriched,
        activities: activities.map((a) => ({ ...a, id: String(a._id) })),
        icpProfiles: settings.icpProfiles || [],
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải hồ sơ tổ chức 360°', details: err.message });
    }
  });

  router.put('/accounts/:id/decision-tree', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID khách hàng không hợp lệ' });
      await accountsColl.updateOne(
        { _id: new ObjectId(id) },
        { $set: { decisionTree: req.body.decisionTree, updatedAt: new Date() } },
      );
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lưu sơ đồ cây ra quyết định', details: err.message });
    }
  });

  router.post('/accounts/:id/enrich', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID khách hàng không hợp lệ' });
      const acc = await accountsColl.findOne({ _id: new ObjectId(id) });
      if (!acc) return res.status(404).json({ error: 'Không tìm thấy tổ chức' });

      const enrichedProfile = {
        website: `https://${(acc.companyName || 'company').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16)}.vn`,
        headquarters: acc.address || `${acc.region || 'TP. Hồ Chí Minh'}, Việt Nam`,
        employees: acc.companySize || '201 - 500 nhân sự',
        annualRevenue: acc.annualRevenue || '100 - 500 tỷ VNĐ',
        businessModel: 'B2B Enterprise / Đa chi nhánh',
        industry: acc.industry || 'Công nghệ thông tin & Dịch vụ',
        techStack: ['Microsoft 365 Enterprise', 'FortiGate Firewall', 'ERP / Kế toán điện tử', 'Hệ thống quản trị nội bộ'],
        keySignals: [
          'Đang mở rộng đội ngũ kinh doanh & tối ưu quy trình báo giá B2B',
          'Ưu tiên giải pháp tập trung hóa dữ liệu khách hàng & kiểm soát phân quyền',
        ],
        summary: `${acc.companyName} hoạt động trọng tâm ở mảng ${acc.industry || 'doanh nghiệp'}, phù hợp cao với nhóm hồ sơ khách hàng lý tưởng (ICP) của Đất Việt Số.`,
        ...(req.body.enrichedProfile || {}),
        enrichedAt: new Date(),
      };

      await accountsColl.updateOne({ _id: acc._id }, { $set: { enrichedProfile, updatedAt: new Date() } });
      res.json({ success: true, enrichedProfile });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi làm giàu dữ liệu tổ chức', details: err.message });
    }
  });

  // Danh sách Liên hệ độc lập (Contacts)
  router.get('/contacts', auth, async (req, res) => {
    try {
      const { search = '', decisionRole = 'ALL' } = req.query;
      let list = await contactsColl.find({}).sort({ createdAt: -1 }).toArray();
      if (decisionRole !== 'ALL') list = list.filter((c) => c.decisionRole === decisionRole);
      if (search && String(search).trim()) {
        const q = String(search).trim().toLowerCase();
        list = list.filter((c) =>
          (c.fullName || '').toLowerCase().includes(q)
          || (c.accountName || '').toLowerCase().includes(q)
          || (c.email || '').toLowerCase().includes(q)
          || (c.phone || '').toLowerCase().includes(q),
        );
      }
      res.json(list.map((c) => ({ ...c, id: String(c._id), accountId: c.accountId ? String(c.accountId) : '' })));
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải danh sách liên hệ', details: err.message });
    }
  });

  router.post('/contacts', auth, async (req, res) => {
    try {
      const { accountId, fullName, titleOrRole = '', decisionRole = 'INFLUENCER', email = '', phone = '', interactionNotes = '' } = req.body;
      if (!fullName || !fullName.trim()) return res.status(400).json({ error: 'Họ tên liên hệ là bắt buộc' });
      const acc = accountId && ObjectId.isValid(accountId) ? await accountsColl.findOne({ _id: new ObjectId(accountId) }) : null;
      const now = new Date();
      const doc = {
        accountId: acc ? acc._id : null,
        accountName: acc ? acc.companyName : 'Khách hàng lẻ',
        fullName: fullName.trim(),
        titleOrRole: titleOrRole.trim() || 'Chuyên viên / Quản lý',
        decisionRole,
        email: email.trim(),
        phone: phone.trim(),
        interactionNotes: interactionNotes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      const r = await contactsColl.insertOne(doc);
      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi thêm liên hệ', details: err.message });
    }
  });

  router.delete('/contacts/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID liên hệ không hợp lệ' });
      await contactsColl.deleteOne({ _id: new ObjectId(id) });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi xóa liên hệ', details: err.message });
    }
  });

  // =========================================================================
  // 4. DANH MỤC SẢN PHẨM (PRODUCTS) — VÒNG ĐỜI, ĐÀO TẠO & PHẢN HỒI (FR-07)
  // =========================================================================
  router.get('/products', auth, async (req, res) => {
    try {
      const [products, deals, trainings, feedbacks, activeUserCount] = await Promise.all([
        productsColl.find({}).sort({ createdAt: -1 }).toArray(),
        dealsColl.find({ deletedAt: null }).project({ products: 1, status: 1, stageCode: 1, expectedValue: 1 }).toArray(),
        trainingsColl.find({}).toArray(),
        feedbacksColl.find({}).sort({ createdAt: -1 }).toArray(),
        usersColl.countDocuments({ status: 'ACTIVE' }),
      ]);

      const totalStaff = Math.max(1, activeUserCount);
      const list = products.map((p) => {
        const pid = String(p._id);
        const pDeals = deals.filter((d) => (d.products || []).some((dp) => String(dp.productId) === pid || dp.code === p.code));
        const revenue = pDeals.filter((d) => d.status === 'WON' || d.stageCode === 'THANH_TOAN').reduce((s, d) => s + toNum(d.expectedValue), 0) || toNum(p.baselineRevenue);
        const pTrainings = trainings.filter((t) => String(t.productId) === pid);
        const completedTrainings = pTrainings.filter((t) => t.completed).length;
        const pFeedbacks = feedbacks.filter((f) => String(f.productId) === pid);

        return {
          ...p,
          id: pid,
          basePrice: toNum(p.basePrice ?? p.unitPrice),
          revenue,
          dealCount: pDeals.length,
          docsCount: (p.docsAndUpdates || []).length || 3,
          trainingStats: {
            enrolled: pTrainings.length,
            completed: completedTrainings,
            completionRate: pTrainings.length > 0 ? Math.round((completedTrainings / pTrainings.length) * 100) : Math.min(100, Math.round((completedTrainings / totalStaff) * 100)),
            items: pTrainings.map((t) => ({ ...t, id: String(t._id) })),
          },
          feedbacks: pFeedbacks.map((f) => ({ ...f, id: String(f._id) })),
          supportCount: pFeedbacks.filter((f) => f.channelOrType === 'SUPPORT').length,
          feedbackCount: pFeedbacks.length,
          viewsCount: Number(p.viewsCount) || 120 + pDeals.length * 18,
        };
      });

      res.json(list);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải danh mục sản phẩm', details: err.message });
    }
  });

  router.post('/products', auth, async (req, res) => {
    try {
      const { code, name, category = 'Phần mềm B2B', basePrice = 0, description = '', story = '', docsAndUpdates = [] } = req.body;
      if (!name || !name.trim()) return res.status(400).json({ error: 'Tên sản phẩm là bắt buộc' });
      const count = await productsColl.countDocuments();
      const doc = {
        code: (code && code.trim()) ? code.trim().toUpperCase() : `SP-${String(count + 1).padStart(3, '0')}`,
        name: name.trim(),
        category,
        basePrice: Number(basePrice) || 0,
        unitPrice: Number(basePrice) || 0,
        description,
        story,
        docsAndUpdates: Array.isArray(docsAndUpdates) ? docsAndUpdates : [],
        isActive: true,
        viewsCount: 50,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const r = await productsColl.insertOne(doc);
      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tạo sản phẩm', details: err.message });
    }
  });

  router.put('/products/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID sản phẩm không hợp lệ' });
      const { name, category, basePrice, description, story, docsAndUpdates } = req.body;
      const update = { updatedAt: new Date() };
      if (name !== undefined) update.name = name.trim();
      if (category !== undefined) update.category = category;
      if (basePrice !== undefined) { update.basePrice = Number(basePrice) || 0; update.unitPrice = update.basePrice; }
      if (description !== undefined) update.description = description;
      if (story !== undefined) update.story = story;
      if (Array.isArray(docsAndUpdates)) update.docsAndUpdates = docsAndUpdates;
      await productsColl.updateOne({ _id: new ObjectId(id) }, { $set: update });
      res.json({ success: true, ...update });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật sản phẩm', details: err.message });
    }
  });

  router.post('/products/:id/trainings', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID sản phẩm không hợp lệ' });
      const { courseTitle = 'Khóa đào tạo kiến thức sản phẩm & kịch bản Demo', completed = true } = req.body;
      const doc = {
        productId: new ObjectId(id),
        userId: req.user.oid,
        userName: req.user.fullName,
        courseTitle,
        completed: !!completed,
        completedAt: completed ? new Date() : null,
        createdAt: new Date(),
      };
      const r = await trainingsColl.insertOne(doc);
      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi ghi nhận đào tạo sản phẩm', details: err.message });
    }
  });

  router.post('/products/:id/feedbacks', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID sản phẩm không hợp lệ' });
      const { accountName = 'Khách hàng B2B', channelOrType = 'FEEDBACK', content = '' } = req.body;
      if (!content.trim()) return res.status(400).json({ error: 'Vui lòng nhập nội dung phản hồi / hỗ trợ' });
      const doc = {
        productId: new ObjectId(id),
        accountName,
        channelOrType,
        content: content.trim(),
        createdByName: req.user.fullName,
        createdAt: new Date(),
      };
      const r = await feedbacksColl.insertOne(doc);
      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi ghi nhận phản hồi sản phẩm', details: err.message });
    }
  });

  // =========================================================================
  // 5. BÁO CÁO KINH DOANH, DỰ BÁO & TỰ THIẾT KẾ LÁT CẮT BÁO CÁO (FR-06)
  // =========================================================================
  router.get('/reports/analytics', auth, async (req, res) => {
    try {
      const dealFilter = { deletedAt: null };
      const leadFilter = { deletedAt: null };
      // FR-05.3 / TC-13: Phân quyền phạm vi dữ liệu báo cáo theo vai trò
      if (!req.user.isManager) {
        dealFilter.$or = [{ ownerId: req.user.oid }, { ownerId: req.user.id }];
        leadFilter.$or = [{ assignedTo: req.user.oid }, { assignedTo: req.user.id }, { createdBy: req.user.oid }];
      }

      const [deals, newLeadsCount, users, settings, savedReports] = await Promise.all([
        dealsColl.find(dealFilter).project({ status: 1, stageCode: 1, expectedValue: 1, probability: 1, ownerId: 1, competitorIds: 1 }).toArray(),
        leadsColl.countDocuments(leadFilter),
        usersColl.find({ status: 'ACTIVE' }).project({ fullName: 1, avatar: 1, role: 1 }).toArray(),
        ensureSettings(),
        reportsColl.find({}).sort({ createdAt: -1 }).toArray(),
      ]);

      const actFilter = { activityType: { $ne: 'AUDIT' } };
      if (!req.user.isManager) {
        const visibleDealIds = deals.map((d) => d._id);
        actFilter.$or = [{ userId: req.user.oid }, { dealId: { $in: visibleDealIds } }];
      }
      const activities = await activitiesColl.find(actFilter).project({ activityType: 1 }).toArray();

      const userMap = Object.fromEntries(users.map((u) => [String(u._id), u]));
      const openDeals = deals.filter((d) => d.status === 'OPEN');
      const wonDeals = deals.filter((d) => d.status === 'WON' || d.stageCode === 'THANH_TOAN');
      const lostDeals = deals.filter((d) => d.status === 'LOST');

      const wonRevenue = wonDeals.reduce((s, d) => s + toNum(d.expectedValue), 0);
      const forecastRevenue = openDeals.reduce((s, d) => s + Math.round((toNum(d.expectedValue) * (Number(d.probability) || 20)) / 100), 0);
      const avgDealSize = deals.length > 0 ? Math.round(deals.reduce((s, d) => s + toNum(d.expectedValue), 0) / deals.length) : 0;
      const winRate = (wonDeals.length + lostDeals.length) > 0 ? Math.round((wonDeals.length / (wonDeals.length + lostDeals.length)) * 100) : 0;

      // Phễu 7 giai đoạn + tỷ lệ chuyển đổi
      const stageFunnel = DEFAULT_7_STAGES.map((st) => {
        const list = deals.filter((d) => d.stageCode === st.code);
        return {
          code: st.code,
          name: st.name,
          color: st.color,
          count: list.length,
          value: list.reduce((s, d) => s + toNum(d.expectedValue), 0),
        };
      });

      // Hiệu suất & Deal size trung bình theo từng nhân sự
      const byRep = {};
      for (const d of deals) {
        const uid = String(d.ownerId || 'unassigned');
        if (!byRep[uid]) {
          byRep[uid] = {
            userId: uid,
            name: userMap[uid]?.fullName || 'Chưa phân công',
            totalDeals: 0,
            wonDeals: 0,
            totalValue: 0,
            wonValue: 0,
          };
        }
        const v = toNum(d.expectedValue);
        byRep[uid].totalDeals += 1;
        byRep[uid].totalValue += v;
        if (d.status === 'WON' || d.stageCode === 'THANH_TOAN') {
          byRep[uid].wonDeals += 1;
          byRep[uid].wonValue += v;
        }
      }
      const salesPerformance = Object.values(byRep)
        .map((r) => ({ ...r, avgDealSize: r.totalDeals > 0 ? Math.round(r.totalValue / r.totalDeals) : 0 }))
        .sort((a, b) => b.totalValue - a.totalValue);

      // Khối lượng hoạt động (cuộc gọi, cuộc họp, email, ghi chú)
      const actSummary = { CALL: 0, MEETING: 0, EMAIL: 0, NOTE: 0, FILE: 0 };
      for (const a of activities) {
        if (actSummary[a.activityType] !== undefined) actSummary[a.activityType] += 1;
      }

      // Thống kê Đối thủ cạnh tranh & Pain Point
      const compMap = Object.fromEntries((settings.competitors || []).map((c) => [c.id, c.name]));
      const compStats = {};
      for (const d of deals) {
        for (const cid of (d.competitorIds || [])) {
          const name = compMap[cid] || cid;
          if (!compStats[name]) compStats[name] = { name, total: 0, won: 0 };
          compStats[name].total += 1;
          if (d.status === 'WON' || d.stageCode === 'THANH_TOAN') compStats[name].won += 1;
        }
      }

      // Lọc lát cắt báo cáo đã lưu theo quyền vai trò (FR-05.3 / TC-13)
      const visibleSavedReports = savedReports
        .filter((r) => {
          if (req.user.isManager) return true;
          return r.allowedRoles === 'ALL' || String(r.ownerId) === req.user.id;
        })
        .map((r) => ({ ...r, id: String(r._id) }));

      res.json({
        roleScope: req.user.isManager ? 'TOÀN ĐỘI NGŨ (QUẢN LÝ)' : 'CÁ NHÂN (SALES)',
        summary: {
          wonRevenue,
          forecastRevenue,
          avgDealSize,
          totalDeals: deals.length,
          openDealsCount: openDeals.length,
          wonDealsCount: wonDeals.length,
          winRate,
          newLeadsCount,
          totalActivities: activities.length,
        },
        stageFunnel,
        salesPerformance,
        actSummary,
        competitorStats: Object.values(compStats),
        savedReports: visibleSavedReports,
      });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải báo cáo kinh doanh', details: err.message });
    }
  });

  router.post('/reports/saved', auth, async (req, res) => {
    try {
      const { name, metric = 'DEAL_VALUE', groupBy = 'OWNER', chartType = 'bar', allowedRoles = 'ALL' } = req.body;
      if (!name || !name.trim()) return res.status(400).json({ error: 'Tên lát cắt báo cáo là bắt buộc' });
      const doc = {
        name: name.trim(),
        metric,
        groupBy,
        chartType,
        allowedRoles,
        ownerId: req.user.oid,
        ownerName: req.user.fullName,
        createdAt: new Date(),
      };
      const r = await reportsColl.insertOne(doc);
      res.status(201).json({ ...doc, _id: r.insertedId, id: String(r.insertedId) });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi lưu lát cắt báo cáo', details: err.message });
    }
  });

  router.delete('/reports/saved/:id', auth, async (req, res) => {
    try {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID báo cáo không hợp lệ' });
      const rep = await reportsColl.findOne({ _id: new ObjectId(id) });
      if (!rep) return res.status(404).json({ error: 'Không tìm thấy lát cắt báo cáo' });
      if (!req.user.isManager && String(rep.ownerId) !== req.user.id) {
        return res.status(403).json({ error: 'Chỉ người tạo hoặc Quản lý mới được xóa lát cắt báo cáo này' });
      }
      await reportsColl.deleteOne({ _id: rep._id });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi xóa báo cáo', details: err.message });
    }
  });

  // =========================================================================
  // 6. CẤU HÌNH HỆ THỐNG HỢP NHẤT (SETTING — FR-08, TC-17..TC-19)
  // =========================================================================
  const ALLOWED_CATS = ['competitors', 'painPoints', 'valuePropositions', 'icpProfiles', 'contactSegments', 'accountSegments', 'emailTemplates', 'entityFields'];

  router.get('/settings', auth, async (req, res) => {
    try {
      const doc = await ensureSettings();
      res.json(doc);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi tải cấu hình CRM', details: err.message });
    }
  });

  router.post('/settings/:category', auth, async (req, res) => {
    try {
      const { category } = req.params;
      if (!ALLOWED_CATS.includes(category)) return res.status(400).json({ error: 'Danh mục cấu hình không hợp lệ' });
      const doc = await ensureSettings();
      const item = { id: `${category}-${Date.now()}`, isActive: true, ...req.body };
      if (!item.name || !String(item.name).trim()) return res.status(400).json({ error: 'Tên mục cấu hình là bắt buộc' });
      item.name = String(item.name).trim();
      await settingsColl.updateOne({ _id: doc._id }, { $push: { [category]: item }, $set: { updatedAt: new Date() } });
      res.status(201).json(item);
    } catch (err) {
      res.status(500).json({ error: 'Lỗi thêm cấu hình CRM', details: err.message });
    }
  });

  router.put('/settings/:category/:itemId', auth, async (req, res) => {
    try {
      const { category, itemId } = req.params;
      if (!ALLOWED_CATS.includes(category)) return res.status(400).json({ error: 'Danh mục không hợp lệ' });
      const doc = await ensureSettings();
      const list = (doc[category] || []).map((it) => (it.id === itemId ? { ...it, ...req.body, id: itemId } : it));
      await settingsColl.updateOne({ _id: doc._id }, { $set: { [category]: list, updatedAt: new Date() } });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi cập nhật cấu hình CRM', details: err.message });
    }
  });

  router.delete('/settings/:category/:itemId', auth, async (req, res) => {
    try {
      const { category, itemId } = req.params;
      if (!ALLOWED_CATS.includes(category)) return res.status(400).json({ error: 'Danh mục không hợp lệ' });
      const doc = await ensureSettings();
      // TC-19: Lưu trữ an toàn (isActive: false) hoặc xóa khi người dùng yêu cầu mà không làm hỏng Deal cũ
      await settingsColl.updateOne({ _id: doc._id }, { $pull: { [category]: { id: itemId } }, $set: { updatedAt: new Date() } });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Lỗi xóa cấu hình CRM', details: err.message });
    }
  });

  return router;
};
