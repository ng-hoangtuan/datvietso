/**
 * Phân hệ QUẢN LÝ TÀI SẢN & BẢN QUYỀN
 *   physicalAssets    thiết bị hữu hình, phủ đủ 5 condition x 5 status,
 *                     có máy kèm Windows OEM (chết theo mainboard) và máy không
 *   digitalAssets     kho bản quyền: tenant_seat / discrete_key_pool /
 *                     mak_volume_key / shared_account, có cả gói cha container
 *   assetAssignments  phiếu cấp phát — sổ cái, giữ nguyên bất biến không sửa
 *   assetMaintenances lịch sử bảo trì
 *   assetAuditLogs    nhật ký kiểm toán append-only (có VIEW_SECRET)
 *   licenseRequests   yêu cầu cấp phát License đủ 9 trạng thái vòng đời
 *   hardwareAssets    bảo hành phần cứng: còn hạn / sắp hết (<=30 ngày) / hết hạn,
 *                     và bản ghi trong 3 ngày (sửa được) lẫn quá 3 ngày (đã khoá)
 *
 * Bất biến được giữ đúng:
 *   - physicalAssets.currentHolderId khớp phiếu physical_handover đang active
 *   - digitalAssets.usedSeats = số phiếu license đang active của gói đó
 *   - key trong keyPool ở trạng thái Allocated/Active luôn có người nhận
 */
const { ObjectId } = require('mongodb');
const L = require('./lib');
const { encrypt, maskKey } = require('../../services/assetCrypto');

const LAPTOPS = [
  ['Dell Latitude 5440', 'Core i5-1335U / 16GB / 512GB SSD / 14" FHD', 24500000],
  ['Dell Latitude 7440', 'Core i7-1365U / 32GB / 1TB SSD / 14" FHD+', 38900000],
  ['HP ProBook 450 G10', 'Core i5-1335U / 16GB / 512GB SSD / 15.6"', 21900000],
  ['HP EliteBook 840 G10', 'Core i7-1355U / 16GB / 512GB SSD / 14"', 36500000],
  ['Lenovo ThinkPad E14 Gen 5', 'Ryzen 5 7530U / 16GB / 512GB SSD', 19800000],
  ['Lenovo ThinkPad X1 Carbon Gen 11', 'Core i7-1360P / 32GB / 1TB SSD', 52000000],
  ['MacBook Air M2 13"', 'Apple M2 / 16GB / 512GB SSD', 32900000],
  ['MacBook Pro 14" M3 Pro', 'Apple M3 Pro / 18GB / 512GB SSD', 54900000],
  ['Asus ExpertBook B1500', 'Core i5-1235U / 8GB / 512GB SSD', 16500000],
];
const PCS = [
  ['Dell OptiPlex 7010 SFF', 'Core i5-13500 / 16GB / 512GB SSD', 18900000],
  ['HP Pro Tower 400 G9', 'Core i5-13500 / 16GB / 512GB SSD', 17500000],
  ['Máy trạm Dell Precision 3660', 'Core i7-13700 / 32GB / RTX A2000', 48000000],
  ['PC lắp sẵn văn phòng', 'Core i3-13100 / 8GB / 256GB SSD', 9900000],
];
const MONITORS = [
  ['Màn hình Dell P2422H 24"', 'IPS FHD, chân nâng hạ, HDMI + DP', 3890000],
  ['Màn hình LG 27UP650 27"', 'IPS 4K, USB-C 60W', 8990000],
  ['Màn hình Samsung S27C310 27"', 'IPS FHD 75Hz', 3290000],
  ['Màn hình Dell U2723QE 27"', 'IPS Black 4K, hub USB-C', 15900000],
];
const MOBILES = [
  ['iPhone 14 (máy test iOS)', '128GB, dùng kiểm thử ứng dụng', 16900000],
  ['Samsung Galaxy A54 (máy test Android)', '8GB/256GB', 9200000],
  ['iPad 10th Gen (demo khách hàng)', '64GB WiFi', 10900000],
  ['Xiaomi Redmi Note 13 (máy test)', '8GB/256GB', 5200000],
];
const PERIPHERALS = [
  ['Bàn phím cơ Keychron K8 Pro', 'Hot-swap, kết nối Bluetooth', 2890000],
  ['Chuột Logitech MX Master 3S', 'Không dây, đa thiết bị', 2490000],
  ['Tai nghe Jabra Evolve2 40', 'Chống ồn, cho tổng đài hỗ trợ', 3590000],
  ['Webcam Logitech C920', 'FHD 1080p, cho phòng họp', 1690000],
  ['Dock Dell WD19S 130W', 'USB-C, 3 màn hình', 4890000],
];
const NETWORK = [
  ['Switch Cisco Catalyst 9200 48P', '48 cổng PoE+, uplink 10G', 72000000],
  ['Access Point Ubiquiti U6-Pro', 'WiFi 6, PoE', 4590000],
  ['Firewall FortiGate 60F', 'UTM 1 năm', 23500000],
  ['Router Draytek Vigor 2927', 'Dual WAN, VPN 50 kênh', 6890000],
];
const CATALOG = [
  ['laptop', LAPTOPS, 'LAP'], ['pc', PCS, 'PC'], ['monitor', MONITORS, 'MON'],
  ['mobile_device', MOBILES, 'MOB'], ['peripheral', PERIPHERALS, 'PER'], ['network', NETWORK, 'NET'],
];

const VENDORS = [
  'Công Ty TNHH Phân Phối FPT', 'Digiworld JSC', 'Synnex FPT', 'Petrosetco Distribution',
  'Viettel Store Doanh Nghiệp', 'Nhất Tín Technology', 'An Phát Computer', 'Phong Vũ B2B',
];

/** Sinh một key Windows đúng hình dạng 5 nhóm 5 ký tự. */
const CHARS = 'BCDFGHJKMPQRTVWXY2346789';
const winKey = () => Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => CHARS[L.ri(0, CHARS.length - 1)]).join('')).join('-');

module.exports = async function enrichAssets({ db, C }) {
  L.log('\n[3] TÀI SẢN, BẢN QUYỀN & LICENSE');

  const users = await C('users').find({}).toArray();
  const internal = users.filter((u) => u.employee && u.status === 'ACTIVE');
  const working = internal.filter((u) => ['WORKING', 'PROBATION'].includes(u.employee.status));
  const resigned = users.filter((u) => u.employee && u.employee.status === 'RESIGNED');
  const deptOf = (u) => ((u.employee || {}).department || {}).code;
  const itStaff = internal.filter((u) => ['IT_LEAD', 'IT_MEMBER'].includes(u.role) || deptOf(u) === 'IT');
  const itMembers = internal.filter((u) => u.role === 'IT_MEMBER');
  const itPool = itMembers.length >= 2 ? itMembers : (itStaff.length ? itStaff : internal.slice(0, 4));
  const itLead = internal.find((u) => u.role === 'IT_LEAD') || internal.find((u) => u.role === 'SUPER_ADMIN');
  const admin = internal.find((u) => u.role === 'SUPER_ADMIN') || internal[0];
  const accounts = await C('crmCustomers').find({}).toArray();

  await L.wipe(db, [
    'physicalAssets', 'digitalAssets', 'assetAssignments', 'assetMaintenances',
    'assetAuditLogs', 'licenseRequests', 'hardwareAssets',
  ]);

  const audits = [];
  const pushAudit = (assetId, assetKind, action, actor, details, when, snapshot = null) => audits.push({
    assetId, assetKind, action,
    actorId: actor ? actor._id : null,
    actorName: actor ? actor.fullName : 'Hệ thống',
    details, snapshot, createdAt: when,
  });

  // =========================================================================
  // 3.1 Thiết bị hữu hình
  // =========================================================================
  const physical = [];
  const nPhys = L.n(200);
  const serials = new Set();
  const nextSerial = (prefix) => {
    let s = `${prefix}${L.ri(100000, 999999)}${L.ri(10, 99)}`;
    while (serials.has(s)) s = `${prefix}${L.ri(100000, 999999)}${L.ri(10, 99)}`;
    serials.add(s);
    return s;
  };

  for (let i = 0; i < nPhys; i++) {
    const [category, list, prefix] = L.pick(CATALOG);
    const [name, specs, cost] = L.pick(list);
    const purchase = L.dAgo(L.ri(30, 1400));
    const warrantyMonths = L.pick([12, 24, 36, 36, 48]);
    const warrantyExpiry = new Date(purchase.getTime() + warrantyMonths * 30.44 * L.DAY);

    const cR = L.rnd();
    const condition = cR < 0.2 ? 'new' : cR < 0.74 ? 'good' : cR < 0.86 ? 'needs_repair' : cR < 0.95 ? 'broken' : 'liquidated';
    // Thiết bị hỏng / thanh lý không thể đang được cấp cho ai
    const sR = L.rnd();
    let status;
    if (condition === 'liquidated') status = 'retired';
    else if (condition === 'broken') status = L.chance(0.6) ? 'maintenance' : 'retired';
    else if (condition === 'needs_repair') status = 'maintenance';
    else status = sR < 0.6 ? 'assigned' : sR < 0.93 ? 'available' : (L.chance(0.5) ? 'lost' : 'maintenance');

    // Windows OEM đi theo máy: chỉ laptop/pc, và chỉ máy Windows
    const isWindowsBox = ['laptop', 'pc'].includes(category) && !/MacBook/i.test(name);
    const hasOem = isWindowsBox && L.chance(0.55);

    physical.push({
      _id: new ObjectId(),
      assetCode: `${prefix}-${purchase.getFullYear()}-${L.pad(i + 1, 3)}`,
      serialNumber: nextSerial(prefix),
      name,
      category,
      specs,
      bundledOemLicense: isWindowsBox
        ? {
          hasOem,
          osName: hasOem ? L.pick(['Windows 11 Pro OEM', 'Windows 10 Pro OEM']) : null,
          encryptedKey: hasOem && L.chance(0.75) ? encrypt(winKey()) : null,
        }
        : null,
      condition,
      status,
      currentHolderId: null,
      currentHolderName: null,
      assignedAt: null,
      purchaseDate: purchase,
      warrantyExpiry,
      cost: L.money(cost),
      note: L.pick([
        null, null,
        `Mua theo đơn hàng ${L.pick(VENDORS)}`,
        'Thiết bị dùng chung cho phòng họp',
        'Đã thay pin tháng trước',
        'Có vết xước nhẹ ở nắp lưng khi nhận',
      ]),
      createdAt: purchase,
      updatedAt: L.dAgo(L.ri(0, 30)),
    });
  }

  // =========================================================================
  // 3.2 Kho bản quyền số
  // =========================================================================
  const digital = [];
  const tenantId = new ObjectId();

  // Gói cha: cổng quản trị tenant M365, không cấp phát trực tiếp
  digital.push({
    _id: tenantId,
    parentAssetId: null,
    isContainerOnly: true,
    name: 'Microsoft 365 Tenant — datvietso.onmicrosoft.com',
    provider: 'Microsoft',
    packagingType: 'cloud_subscription',
    fulfillmentMethod: 'tenant_seat',
    bindingTarget: 'user',
    isKeyReusable: false,
    totalSeats: null,
    usedSeats: 0,
    loginIdentifier: 'admin@datvietso.onmicrosoft.com',
    encryptedSecret: encrypt(`Dvs#${L.ri(100000, 999999)}@Tenant`),
    keyPool: [],
    physicalStorageLocation: null,
    recoveryEmail: 'it@datvietso.vn',
    has2FA: true,
    twoFactorNote: 'MFA qua Microsoft Authenticator trên điện thoại IT Lead',
    requiresPasswordRotation: false,
    cost: L.money(0),
    currency: 'VND',
    billingCycle: 'yearly',
    expiryDate: L.dAhead(260),
    autoRenew: true,
    status: 'available',
    ownerId: (itLead || admin)._id,
    note: 'Cổng quản trị tổng. Mọi gói con bên dưới trừ seat từ tenant này.',
    createdAt: L.dAgo(700),
    updatedAt: L.NOW,
  });

  const DIGITAL_SPECS = [
    // [name, provider, packaging, fulfillment, binding, seats, cost, cycle, reusable, parent]
    ['Microsoft 365 Business Basic', 'Microsoft', 'cloud_subscription', 'tenant_seat', 'user', 40, 1690000, 'yearly', false, true],
    ['Microsoft 365 Business Standard', 'Microsoft', 'cloud_subscription', 'tenant_seat', 'user', 60, 3250000, 'yearly', false, true],
    ['Microsoft 365 Business Premium', 'Microsoft', 'cloud_subscription', 'tenant_seat', 'user', 25, 5400000, 'yearly', false, true],
    ['Microsoft 365 E3', 'Microsoft', 'cloud_subscription', 'tenant_seat', 'user', 15, 8900000, 'yearly', false, true],
    ['Windows 11 Pro FPP (hộp bán lẻ)', 'Microsoft', 'physical_box_fpp', 'discrete_key_pool', 'device', 30, 3890000, 'one_time', true, false],
    ['Windows 11 Pro ESD (bản điện tử)', 'Microsoft', 'digital_esd', 'discrete_key_pool', 'device', 40, 3290000, 'one_time', false, false],
  // Ba gói key rời bên dưới thêm vào để kho có đủ key cho mọi yêu cầu đã cấp.
  // Trước đây chỉ có 2 gói / 70 key mà 94 yêu cầu cần key, nên dù sửa đúng cách
  // ghép key vẫn không đủ — kho phải nhiều hơn số yêu cầu.
    ['Office LTSC 2021 Pro Plus (ESD)', 'Microsoft', 'digital_esd', 'discrete_key_pool', 'device', 45, 5590000, 'one_time', false, false],
    ['Windows Server 2022 Standard (OEM)', 'Microsoft', 'physical_box_fpp', 'discrete_key_pool', 'device', 25, 18900000, 'one_time', true, false],
    ['AutoCAD LT 2024 (key rời)', 'Autodesk', 'digital_esd', 'discrete_key_pool', 'user', 20, 12900000, 'yearly', false, false],
    ['Windows Server 2022 Standard', 'Microsoft', 'volume_portal', 'mak_volume_key', 'device', 50, 28900000, 'one_time', false, false],
    ['Office LTSC Professional Plus 2021', 'Microsoft', 'volume_portal', 'mak_volume_key', 'device', 80, 7200000, 'one_time', false, false],
    ['SQL Server 2022 Standard (2 core)', 'Microsoft', 'volume_portal', 'mak_volume_key', 'device', 8, 189000000, 'one_time', false, false],
    ['Adobe Creative Cloud All Apps', 'Adobe', 'cloud_subscription', 'tenant_seat', 'user', 12, 16800000, 'yearly', false, false],
    ['Adobe Acrobat Pro DC', 'Adobe', 'cloud_subscription', 'tenant_seat', 'user', 20, 4200000, 'yearly', false, false],
    ['AutoCAD LT 2024', 'Autodesk', 'cloud_subscription', 'tenant_seat', 'user', 6, 14200000, 'yearly', false, false],
    ['Figma Organization', 'Figma', 'cloud_subscription', 'tenant_seat', 'user', 18, 12400000, 'yearly', false, false],
    ['JetBrains All Products Pack', 'JetBrains', 'cloud_subscription', 'tenant_seat', 'user', 14, 17900000, 'yearly', false, false],
    ['GitHub Team', 'GitHub', 'cloud_subscription', 'tenant_seat', 'user', 25, 1200000, 'monthly', false, false],
    ['Zoom Workplace Pro', 'Zoom', 'cloud_subscription', 'tenant_seat', 'user', 10, 3600000, 'yearly', false, false],
    ['Kaspersky Endpoint Security', 'Kaspersky', 'volume_portal', 'mak_volume_key', 'device', 120, 390000, 'yearly', false, false],
    ['TeamViewer Corporate', 'TeamViewer', 'shared_account', 'shared_account', 'user', null, 29900000, 'yearly', false, false],
    ['Canva Teams (tài khoản dùng chung)', 'Canva', 'shared_account', 'shared_account', 'user', null, 3900000, 'yearly', false, false],
    ['ChatGPT Team (tài khoản dùng chung)', 'OpenAI', 'shared_account', 'shared_account', 'user', null, 18200000, 'yearly', false, false],
    ['Ngrok Pro (hạ tầng demo)', 'ngrok', 'shared_account', 'shared_account', 'user', null, 2400000, 'yearly', false, false],
    ['Sophos Intercept X Advanced', 'Sophos', 'volume_portal', 'mak_volume_key', 'device', 60, 690000, 'yearly', false, false],
    ['Veeam Backup Essentials', 'Veeam', 'volume_portal', 'mak_volume_key', 'device', 4, 42000000, 'yearly', false, false],
    ['Atlassian Jira Software', 'Atlassian', 'cloud_subscription', 'tenant_seat', 'user', 30, 2100000, 'yearly', false, false],
  ];

  // Bản rõ của từng key, theo keyId. CHỈ tồn tại trong bộ nhớ lúc sinh dữ liệu —
  // không bao giờ ghi xuống database. Cần nó để tính allocatedKeyMasked của yêu
  // cầu đúng bằng mask của key THẬT: bản cũ gọi maskKey(winKey()) nên chuỗi che
  // hiện trên giao diện chẳng liên quan gì tới key được cấp.
  const rawByKeyId = new Map();

  for (const [name, provider, packaging, fulfillment, binding, seats, cost, cycle, reusable, underTenant] of DIGITAL_SPECS) {
    const _id = new ObjectId();
    // Hạn dùng: cố ý có gói đã hết hạn, gói sắp hết hạn trong 30 ngày, gói còn dài
    const eR = L.rnd();
    const expiryDate = cycle === 'one_time'
      ? null
      : eR < 0.14 ? L.dAgo(L.ri(1, 90)) : eR < 0.34 ? L.dAhead(L.ri(1, 30)) : L.dAhead(L.ri(45, 400));

    const keyPool = [];
    if (fulfillment === 'discrete_key_pool') {
      const total = seats || 20;
      // Sinh toàn bộ key ở trạng thái Available, KHÔNG gán người giữ ở đây.
      //
      // Bản cũ rắc trạng thái ngẫu nhiên (Allocated / Active / Revoked...) kèm
      // khách hàng ngẫu nhiên ngay tại đây, độc lập hoàn toàn với các yêu cầu
      // cấp phát sinh sau. Kết quả là key thì ghi đang cấp cho khách A còn yêu
      // cầu lại ghi key đó cấp cho khách B — hai nguồn sự thật không khớp nhau.
      //
      // Giờ vòng lặp yêu cầu cấp phát (mục 3.5) mới là nơi duy nhất đặt trạng
      // thái và người giữ, nên dữ liệu khớp nhau theo cách dựng chứ không phải
      // nhờ may mắn. Key không yêu cầu nào dùng thì ở lại Available.
      for (let k = 0; k < total; k++) {
        const raw = winKey();
        const keyId = new ObjectId();
        rawByKeyId.set(String(keyId), raw);
        keyPool.push({
          keyId,
          encryptedKey: encrypt(raw),
          status: 'Available',
          label: packaging === 'physical_box_fpp' ? `Hộp số ${k + 1} — tủ kho IT` : `Lô ESD ${L.pad(k + 1, 3)}`,
          assignedToAssignmentId: null,
          assignedToMemberId: null,
          assignedToMemberName: null,
          customerId: null,
          customerName: null,
          allocatedAt: null,
          activatedAt: null,
          assignedBy: null,
          assignedByName: null,
          expiryDate: null,
          note: null,
        });
      }
    }

    digital.push({
      _id,
      parentAssetId: underTenant ? tenantId : null,
      isContainerOnly: false,
      name, provider,
      packagingType: packaging,
      fulfillmentMethod: fulfillment,
      bindingTarget: binding,
      isKeyReusable: reusable,
      totalSeats: seats,
      usedSeats: 0, // tính lại sau khi sinh phiếu
      loginIdentifier: fulfillment === 'shared_account' ? `${L.KHONG_DAU(provider)}.team@datvietso.vn` : null,
      encryptedSecret: fulfillment === 'shared_account'
        ? encrypt(`Dvs#${L.ri(100000, 999999)}@${L.KHONG_DAU(provider)}`)
        : fulfillment === 'mak_volume_key' ? encrypt(winKey()) : null,
      keyPool,
      physicalStorageLocation: packaging === 'physical_box_fpp' ? `Tủ kho IT — kệ ${L.pick(['A', 'B', 'C'])}${L.ri(1, 4)}` : null,
      recoveryEmail: fulfillment === 'shared_account' ? 'it@datvietso.vn' : null,
      has2FA: fulfillment === 'shared_account' ? L.chance(0.7) : false,
      twoFactorNote: fulfillment === 'shared_account' && L.chance(0.7) ? 'Mã OTP gửi về số điện thoại trực IT' : null,
      requiresPasswordRotation: fulfillment === 'shared_account' && L.chance(0.3),
      cost: L.money(cost),
      currency: 'VND',
      billingCycle: cycle,
      expiryDate,
      autoRenew: cycle !== 'one_time' ? L.chance(0.6) : false,
      status: expiryDate && expiryDate < L.NOW ? 'expired' : 'available',
      ownerId: (itLead || admin)._id,
      note: null,
      createdAt: L.dAgo(L.ri(60, 700)),
      updatedAt: L.NOW,
    });
  }

  // =========================================================================
  // 3.3 Phiếu cấp phát — giữ đúng bất biến với kho
  // =========================================================================
  const assignments = [];

  // (a) Bàn giao thiết bị: mỗi máy 'assigned' phải có đúng 1 phiếu active
  for (const p of physical) {
    const history = [];
    // Vòng đời trước đó: 0-2 phiếu đã thu hồi
    const past = L.ri(0, 2);
    let cursor = new Date(p.purchaseDate.getTime() + L.ri(1, 20) * L.DAY);
    for (let k = 0; k < past; k++) {
      const holder = L.pick(internal);
      const revokedAt = new Date(cursor.getTime() + L.ri(40, 300) * L.DAY);
      if (revokedAt > L.NOW) break;
      history.push({
        _id: new ObjectId(),
        assignmentType: 'physical_handover',
        employeeId: holder._id,
        employeeName: holder.fullName,
        employeeEmail: holder.email || null,
        physicalAssetId: p._id,
        digitalAssetId: null,
        allocatedKeyId: null,
        assignedIdentifier: null,
        accessScope: null,
        status: 'revoked',
        holderReleased: false,
        assignedBy: (itLead || admin)._id,
        assignedAt: cursor,
        activatedAt: cursor,
        handoverConditionNote: L.pick(['Máy mới nguyên seal, kèm sạc và túi chống sốc', 'Máy đã vệ sinh, cài sẵn Windows và Office', 'Kèm dock và chuột không dây']),
        revokedBy: (itLead || admin)._id,
        revokedAt,
        revokeReason: L.pick(['Nhân sự chuyển sang máy cấu hình cao hơn', 'Nhân sự nghỉ việc, thu hồi theo quy trình offboarding', 'Đổi máy do lỗi bàn phím']),
        returnConditionNote: L.pick(['Máy còn đủ phụ kiện, ngoại hình tốt', 'Thiếu sạc, đã lập biên bản', 'Màn hình có điểm sáng nhẹ']),
        keyReturnedToPool: null,
        note: null,
        createdAt: cursor,
        updatedAt: revokedAt,
      });
      cursor = new Date(revokedAt.getTime() + L.ri(1, 30) * L.DAY);
    }

    if (p.status === 'assigned') {
      const holder = L.pick(working.length ? working : internal);
      const assignedAt = cursor > L.NOW ? L.dAgo(L.ri(1, 60)) : cursor;
      const pending = L.chance(0.15);
      history.push({
        _id: new ObjectId(),
        assignmentType: 'physical_handover',
        employeeId: holder._id,
        employeeName: holder.fullName,
        employeeEmail: holder.email || null,
        physicalAssetId: p._id,
        digitalAssetId: null,
        allocatedKeyId: null,
        assignedIdentifier: null,
        accessScope: null,
        status: pending ? 'pending_activation' : 'active',
        holderReleased: false,
        assignedBy: (itLead || admin)._id,
        // Phiếu chờ xác nhận: cố ý có phiếu quá 3 ngày để job nhắc nhở có việc
        assignedAt: pending ? L.dAgo(L.ri(0, 9)) : assignedAt,
        activatedAt: pending ? null : assignedAt,
        handoverConditionNote: L.pick(['Máy mới nguyên seal, kèm sạc và túi chống sốc', 'Đã cài sẵn bộ phần mềm chuẩn của công ty', 'Kèm 1 màn hình rời và dock']),
        revokedBy: null, revokedAt: null, revokeReason: null, returnConditionNote: null,
        keyReturnedToPool: null,
        note: null,
        createdAt: pending ? L.dAgo(L.ri(0, 9)) : assignedAt,
        updatedAt: L.NOW,
      });
      p.currentHolderId = holder._id;
      p.currentHolderName = holder.fullName;
      p.assignedAt = assignedAt;
    }

    for (const h of history) {
      assignments.push(h);
      pushAudit(p._id, 'physical', h.status === 'revoked' ? 'REVOKE' : 'ASSIGN', itLead,
        `${h.status === 'revoked' ? 'Thu hồi' : 'Cấp phát'} ${p.assetCode} ${h.status === 'revoked' ? 'từ' : 'cho'} ${h.employeeName}`,
        h.status === 'revoked' ? h.revokedAt : h.assignedAt);
    }
    pushAudit(p._id, 'physical', 'CREATE', admin, `Nhập kho ${p.assetCode} — ${p.name}`, p.createdAt);
  }

  // (b) Bản quyền theo người (tenant_seat) và theo máy (key rời / MAK)
  const usedSeatCount = {};
  for (const d of digital) {
    if (d.isContainerOnly) continue;

    if (d.fulfillmentMethod === 'tenant_seat') {
      const cap = d.totalSeats || 10;
      const want = Math.min(cap, L.ri(Math.floor(cap * 0.3), cap));
      for (const u of L.pickN(working, want)) {
        const assignedAt = L.dAgo(L.ri(5, 400));
        const pending = L.chance(0.1);
        assignments.push({
          _id: new ObjectId(),
          assignmentType: 'digital_user_license',
          employeeId: u._id,
          employeeName: u.fullName,
          employeeEmail: u.email || null,
          physicalAssetId: null,
          digitalAssetId: d._id,
          allocatedKeyId: null,
          assignedIdentifier: u.email || `${u.username}@datvietso.vn`,
          accessScope: L.pick(['Standard User', 'Editor', 'Global Admin', 'Viewer']),
          status: pending ? 'pending_activation' : 'active',
          holderReleased: false,
          assignedBy: (itLead || admin)._id,
          assignedAt,
          activatedAt: pending ? null : assignedAt,
          handoverConditionNote: null,
          revokedBy: null, revokedAt: null, revokeReason: null, returnConditionNote: null,
          keyReturnedToPool: null,
          note: null,
          createdAt: assignedAt,
          updatedAt: L.NOW,
        });
        usedSeatCount[String(d._id)] = (usedSeatCount[String(d._id)] || 0) + 1;
      }
      // Một ít phiếu đã thu hồi để lịch sử có chiều sâu
      for (const u of L.pickN(internal, L.ri(0, 3))) {
        const assignedAt = L.dAgo(L.ri(200, 600));
        const revokedAt = new Date(assignedAt.getTime() + L.ri(60, 180) * L.DAY);
        if (revokedAt > L.NOW) continue;
        assignments.push({
          _id: new ObjectId(),
          assignmentType: 'digital_user_license',
          employeeId: u._id, employeeName: u.fullName, employeeEmail: u.email || null,
          physicalAssetId: null, digitalAssetId: d._id, allocatedKeyId: null,
          assignedIdentifier: u.email || null, accessScope: 'Standard User',
          status: 'revoked', holderReleased: u.employee.status === 'RESIGNED',
          assignedBy: (itLead || admin)._id, assignedAt, activatedAt: assignedAt,
          handoverConditionNote: null,
          revokedBy: (itLead || admin)._id, revokedAt,
          revokeReason: L.pick(['Nhân sự nghỉ việc', 'Chuyển sang gói cao hơn', 'Tối ưu chi phí thuê bao']),
          returnConditionNote: null, keyReturnedToPool: null, note: null,
          createdAt: assignedAt, updatedAt: revokedAt,
        });
      }
    }

    if (d.fulfillmentMethod === 'discrete_key_pool') {
      const assignedMachines = L.shuffled(physical.filter((p) => ['laptop', 'pc'].includes(p.category)));
      let mi = 0;
      for (const k of d.keyPool) {
        if (!['Allocated', 'Active'].includes(k.status)) continue;
        const machine = assignedMachines[mi % assignedMachines.length];
        mi += 1;
        const holder = internal.find((u) => String(u._id) === String(machine.currentHolderId)) || L.pick(working);
        const aid = new ObjectId();
        k.assignedToAssignmentId = aid;
        assignments.push({
          _id: aid,
          assignmentType: 'digital_device_license',
          employeeId: holder._id,
          employeeName: holder.fullName,
          employeeEmail: holder.email || null,
          physicalAssetId: machine._id,
          digitalAssetId: d._id,
          allocatedKeyId: k.keyId,
          assignedIdentifier: machine.serialNumber,
          accessScope: 'Device License',
          status: k.status === 'Active' ? 'active' : 'pending_activation',
          holderReleased: false,
          assignedBy: (itLead || admin)._id,
          assignedAt: k.allocatedAt || L.dAgo(L.ri(1, 100)),
          activatedAt: k.activatedAt,
          handoverConditionNote: `Key cài trên máy ${machine.assetCode} (${machine.serialNumber})`,
          revokedBy: null, revokedAt: null, revokeReason: null, returnConditionNote: null,
          keyReturnedToPool: null, note: null,
          createdAt: k.allocatedAt || L.dAgo(L.ri(1, 100)),
          updatedAt: L.NOW,
        });
        usedSeatCount[String(d._id)] = (usedSeatCount[String(d._id)] || 0) + 1;
      }
    }

    if (d.fulfillmentMethod === 'mak_volume_key') {
      const cap = d.totalSeats || 20;
      const want = Math.min(cap, L.ri(Math.floor(cap * 0.2), Math.floor(cap * 0.8)));
      const machines = L.pickN(physical.filter((p) => p.status === 'assigned'), want);
      for (const m of machines) {
        const holder = internal.find((u) => String(u._id) === String(m.currentHolderId)) || L.pick(working);
        const assignedAt = L.dAgo(L.ri(5, 300));
        assignments.push({
          _id: new ObjectId(),
          assignmentType: 'digital_device_license',
          employeeId: holder._id, employeeName: holder.fullName, employeeEmail: holder.email || null,
          physicalAssetId: m._id, digitalAssetId: d._id, allocatedKeyId: null,
          assignedIdentifier: m.serialNumber, accessScope: 'MAK Activation',
          status: 'active', holderReleased: false,
          assignedBy: (itLead || admin)._id, assignedAt, activatedAt: assignedAt,
          handoverConditionNote: `Kích hoạt MAK trên ${m.assetCode}`,
          revokedBy: null, revokedAt: null, revokeReason: null, returnConditionNote: null,
          keyReturnedToPool: null, note: null,
          createdAt: assignedAt, updatedAt: L.NOW,
        });
        usedSeatCount[String(d._id)] = (usedSeatCount[String(d._id)] || 0) + 1;
      }
    }

    if (d.fulfillmentMethod === 'shared_account') {
      for (const u of L.pickN(working, L.ri(2, 6))) {
        const assignedAt = L.dAgo(L.ri(5, 250));
        assignments.push({
          _id: new ObjectId(),
          assignmentType: 'digital_user_license',
          employeeId: u._id, employeeName: u.fullName, employeeEmail: u.email || null,
          physicalAssetId: null, digitalAssetId: d._id, allocatedKeyId: null,
          assignedIdentifier: d.loginIdentifier, accessScope: 'Shared Account',
          status: 'active', holderReleased: false,
          assignedBy: (itLead || admin)._id, assignedAt, activatedAt: assignedAt,
          handoverConditionNote: 'Tài khoản dùng chung — không được đổi mật khẩu',
          revokedBy: null, revokedAt: null, revokeReason: null, returnConditionNote: null,
          keyReturnedToPool: null, note: null,
          createdAt: assignedAt, updatedAt: L.NOW,
        });
        usedSeatCount[String(d._id)] = (usedSeatCount[String(d._id)] || 0) + 1;
      }
    }

    pushAudit(d._id, 'digital', 'CREATE', admin, `Thêm gói bản quyền ${d.name}`, d.createdAt);
    if (d.keyPool.length) {
      pushAudit(d._id, 'digital', 'CREATE', itLead, `Nhập ${d.keyPool.length} key vào kho ${d.name}`, d.createdAt);
    }
  }

  // Đồng bộ usedSeats và status fully_assigned
  for (const d of digital) {
    const used = usedSeatCount[String(d._id)] || 0;
    d.usedSeats = used;
    if (d.totalSeats != null && used >= d.totalSeats && d.status === 'available') d.status = 'fully_assigned';
  }

  // Một số lần xem bí mật — chính là thứ VIEW_SECRET phải ghi lại
  for (let i = 0; i < L.n(40); i++) {
    const d = L.pick(digital);
    const who = L.pick([itLead, admin, ...itPool].filter(Boolean));
    pushAudit(d._id, 'digital', 'VIEW_SECRET', who,
      `Xem ${d.fulfillmentMethod === 'shared_account' ? 'mật khẩu tài khoản dùng chung' : 'key bản quyền'} của ${d.name}`,
      L.dAgo(L.ri(0, 120)), { maskedHint: maskKey(winKey()) });
  }

  await L.bulkInsert(C('physicalAssets'), physical, 'physicalAssets');
  await L.bulkInsert(C('digitalAssets'), digital, 'digitalAssets');
  await L.bulkInsert(C('assetAssignments'), assignments, 'assetAssignments');

  // =========================================================================
  // 3.4 Bảo trì
  // =========================================================================
  const maints = [];
  for (let i = 0; i < L.n(120); i++) {
    const p = L.pick(physical);
    const type = L.pick(['ROUTINE', 'REPAIR', 'REPAIR', 'UPGRADE', 'WARRANTY']);
    const start = L.dAgo(L.ri(0, 400));
    const r = L.rnd();
    const status = r < 0.6 ? 'COMPLETED' : r < 0.78 ? 'IN_PROGRESS' : r < 0.92 ? 'SCHEDULED' : 'CANCELLED';
    maints.push({
      assetId: p._id,
      assetKind: 'physical',
      maintenanceType: type,
      cost: L.money(type === 'WARRANTY' ? 0 : L.ri(0, 60) * 100000),
      performedBy: L.pick([...VENDORS, 'Nội bộ — Phòng Hạ Tầng IT']),
      startDate: start,
      completionDate: status === 'COMPLETED' ? new Date(start.getTime() + L.ri(1, 14) * L.DAY) : null,
      status,
      note: {
        ROUTINE: 'Vệ sinh, tra keo tản nhiệt, cập nhật driver và BIOS',
        REPAIR: L.pick(['Thay bàn phím do liệt phím', 'Thay pin phồng', 'Thay quạt tản nhiệt kêu to', 'Thay SSD lỗi bad sector']),
        UPGRADE: L.pick(['Nâng RAM 8GB lên 16GB', 'Thay SSD 256GB lên 1TB', 'Bổ sung thanh RAM thứ hai']),
        WARRANTY: 'Gửi bảo hành hãng, còn trong thời hạn',
      }[type],
      createdAt: start,
      updatedAt: L.NOW,
    });
    pushAudit(p._id, 'physical', 'MAINTENANCE', itLead, `Bảo trì ${type} cho ${p.assetCode}`, start);
  }
  await L.bulkInsert(C('assetMaintenances'), maints, 'assetMaintenances');

  // =========================================================================
  // 3.5 Yêu cầu cấp phát License — đủ 9 trạng thái vòng đời
  // =========================================================================
  const poolAssets = digital.filter((d) => d.fulfillmentMethod === 'discrete_key_pool');
  const STATUS_MIX = [
    ['PENDING_ASSIGNMENT', 16], ['ASSIGNED_MEMBER', 14], ['KEY_ALLOCATED', 12],
    ['ACTIVE', 22], ['COMPLETED', 14], ['RETURNED', 7],
    ['REVOKED', 6], ['EXPIRED', 5], ['CANCELLED', 4],
  ];
  const statusBag = [];
  for (const [s, w] of STATUS_MIX) for (let k = 0; k < w; k++) statusBag.push(s);

  // Hàng đợi (tài sản, key) còn rảnh, lấy KHÔNG hoàn lại — mỗi key chỉ về tay
  // đúng một yêu cầu.
  //
  // Bản cũ chọn digitalAssetId ở một tài sản rồi lấy key ở tài sản KHÁC
  // (`L.pick(poolAssets)`), nên allocatedKeyId không bao giờ nằm trong pool của
  // tài sản được ghi: 90/94 yêu cầu bấm "Xem Key đầy đủ" là báo "Không tìm thấy
  // Key trong Pool". Nó cũng lấy có hoàn lại, nên một key rơi vào nhiều yêu cầu
  // — đúng điều bất biến kho key phải ngăn.
  const freeKeyQueue = L.shuffled(
    poolAssets.flatMap((d) => d.keyPool.map((key) => ({ asset: d, key }))),
  );

  const licReqs = [];
  const nReq = L.n(140);
  for (let i = 0; i < nReq; i++) {
    const cust = accounts.length ? L.pick(accounts) : null;
    if (!cust) break;
    const asset = L.pick(digital.filter((d) => !d.isContainerOnly));
    const status = L.pick(statusBag);
    const createdAt = L.dAgo(L.ri(0, 240));
    const hasMember = !['PENDING_ASSIGNMENT', 'CANCELLED'].includes(status);
    const hasKey = ['KEY_ALLOCATED', 'ACTIVE', 'COMPLETED', 'RETURNED', 'REVOKED', 'EXPIRED'].includes(status);
    const member = hasMember ? L.pick(itPool) : null;

    // Lấy một suất key còn rảnh. Tài sản của yêu cầu phải là tài sản SỞ HỮU key
    // đó, nếu không thì reveal-key không tìm được key trong pool.
    const slot = hasKey ? freeKeyQueue.shift() : null;
    const keySrc = slot ? slot.asset : null;
    const keyItem = slot ? slot.key : null;
    const licAsset = keySrc || asset;

    const reassignHistory = [];
    if (hasMember && L.chance(0.18)) {
      const prev = L.pick(itPool);
      reassignHistory.push({
        previousMemberId: prev._id,
        previousMemberName: prev.fullName,
        newMemberId: member._id,
        newMemberName: member.fullName,
        changedBy: (itLead || admin)._id,
        changedByName: (itLead || admin).fullName,
        changedAt: new Date(createdAt.getTime() + L.ri(1, 5) * L.DAY),
        reason: L.pick(['Nhân sự cũ đang quá tải', 'Nhân sự cũ nghỉ phép dài', 'Chuyển cho người thạo sản phẩm này hơn']),
      });
    }

    licReqs.push({
      _id: new ObjectId(),
      code: `REQ-${createdAt.getFullYear()}-${L.pad(i + 1, 4)}`,
      customerId: cust._id,
      customerName: cust.companyName,
      customerCode: cust.code,
      digitalAssetId: licAsset._id,
      licenseName: licAsset.name,
      requestType: L.pick(['NEW', 'NEW', 'NEW', 'RENEW', 'REVOKE']),
      status,
      scenario: L.chance(0.7) ? 'SCENARIO_A' : 'SCENARIO_B',
      assignedMemberId: member ? member._id : null,
      assignedMemberName: member ? member.fullName : null,
      assignedBy: hasMember && itLead ? itLead._id : null,
      assignedByName: hasMember && itLead ? itLead.fullName : null,
      assignedByRole: hasMember && itLead ? itLead.role : null,
      reassignHistory,
      allocatedKeyId: keyItem ? keyItem.keyId : null,
      // Mask của key THẬT, không phải một key mới sinh ra cho đẹp mắt
      allocatedKeyMasked: keyItem ? maskKey(rawByKeyId.get(String(keyItem.keyId))) : null,
      expiryDate: ['ACTIVE', 'COMPLETED', 'EXPIRED'].includes(status)
        ? (status === 'EXPIRED' ? L.dAgo(L.ri(1, 60)) : L.dAhead(L.ri(10, 400)))
        : null,
      activatedAt: ['ACTIVE', 'COMPLETED', 'RETURNED', 'EXPIRED'].includes(status)
        ? new Date(createdAt.getTime() + L.ri(1, 14) * L.DAY)
        : null,
      kanbanCardId: null,
      calendarEventId: null,
      note: L.pick([
        `Khách ${cust.companyName} yêu cầu cấp ${licAsset.name} cho đợt mở rộng nhân sự.`,
        'Gia hạn theo hợp đồng bảo trì năm.',
        'Cấp bổ sung sau khi khách tuyển thêm người.',
        'Thu hồi do khách giảm quy mô sử dụng.',
        '',
      ]),
      createdAt,
      updatedAt: L.dAgo(L.ri(0, 20)),
    });
  }

  // Đồng bộ trạng thái key trong pool theo trạng thái yêu cầu đã dùng nó.
  //
  // Đây là nơi DUY NHẤT đặt trạng thái và người giữ của key, nên kho key và
  // yêu cầu cấp phát không thể lệch nhau. Bộ kiểm thử 01.3 kiểm đúng bất biến
  // này: key Allocated/Active luôn có người nhận.
  const KEY_STATUS_FOR = {
    KEY_ALLOCATED: 'Allocated',
    ACTIVE: 'Active',
    COMPLETED: 'Active', // yêu cầu xong việc nhưng khách vẫn đang dùng key
    RETURNED: 'Available', // đã hoàn về kho — key vẫn còn trong pool để tra lại
    REVOKED: 'Revoked',
    EXPIRED: 'Expired',
  };
  for (const r of licReqs) {
    if (!r.allocatedKeyId) continue;
    const d = poolAssets.find((x) => String(x._id) === String(r.digitalAssetId));
    const k = d && d.keyPool.find((x) => String(x.keyId) === String(r.allocatedKeyId));
    if (!k) continue;

    k.status = KEY_STATUS_FOR[r.status] || 'Allocated';
    const held = ['Allocated', 'Active'].includes(k.status);
    k.assignedToMemberId = held ? r.assignedMemberId : null;
    k.assignedToMemberName = held ? r.assignedMemberName : null;
    k.customerId = held ? r.customerId : null;
    k.customerName = held ? r.customerName : null;
    k.allocatedAt = held ? r.createdAt : null;
    k.activatedAt = k.status === 'Active' ? r.activatedAt : null;
    k.assignedBy = held && itLead ? itLead._id : null;
    k.assignedByName = held && itLead ? itLead.fullName : null;
    k.expiryDate = held ? r.expiryDate : null;
    k.note = k.status === 'Revoked' ? 'Key bị thu hồi do khách huỷ hợp đồng'
      : k.status === 'Expired' ? 'Hết hiệu lực theo chu kỳ' : null;
  }

  // digitalAssets đã insert ở mục 3.4 nên pool vừa sửa phải ghi lại riêng.
  for (const d of poolAssets) {
    await C('digitalAssets').updateOne({ _id: d._id }, { $set: { keyPool: d.keyPool } });
  }
  L.log(`  đồng bộ kho key: ${poolAssets.length} gói, `
    + `${poolAssets.reduce((n, d) => n + d.keyPool.length, 0)} key, `
    + `${poolAssets.reduce((n, d) => n + d.keyPool.filter((k) => k.status === 'Available').length, 0)} còn rảnh`);

  await L.bulkInsert(C('licenseRequests'), licReqs, 'licenseRequests');

  // Audit cho các mốc vòng đời license
  for (const r of licReqs) {
    if (r.assignedMemberId) {
      pushAudit(r.digitalAssetId, 'digital', 'ASSIGN', itLead,
        `${r.code}: phân công ${r.assignedMemberName} xử lý cho ${r.customerName}`, r.createdAt);
    }
    if (r.allocatedKeyId) {
      pushAudit(r.digitalAssetId, 'digital', 'ASSIGN', itLead,
        `${r.code}: cấp key ${r.allocatedKeyMasked} cho ${r.customerName}`, r.createdAt);
    }
    if (r.activatedAt) {
      pushAudit(r.digitalAssetId, 'digital', 'ACTIVATE', itLead,
        `${r.code}: kích hoạt thành công cho ${r.customerName}`, r.activatedAt);
    }
    if (r.status === 'RETURNED') {
      pushAudit(r.digitalAssetId, 'digital', 'REVOKE', itLead, `${r.code}: hoàn key về kho`, r.updatedAt);
    }
  }
  await L.bulkInsert(C('assetAuditLogs'), audits, 'assetAuditLogs');

  // =========================================================================
  // 3.6 Bảo hành phần cứng (hardwareAssets)
  //     Phủ 3 trạng thái hạn và cả hai phía mốc 3 ngày được sửa/xoá.
  // =========================================================================
  const HW_ITEMS = [
    ['Máy chủ Dell PowerEdge R650', 'SRV-R650'], ['Máy chủ HPE ProLiant DL380 Gen10', 'SRV-DL380'],
    ['Firewall FortiGate 100F', 'FW-100F'], ['Firewall FortiGate 60F', 'FW-60F'],
    ['Switch Cisco Catalyst 9200 48P', 'SW-C9200'], ['Switch Aruba 2930F 24G', 'SW-2930F'],
    ['NAS Synology RS822+', 'NAS-RS822'], ['NAS QNAP TS-464U', 'NAS-TS464'],
    ['UPS APC Smart-UPS 3000VA', 'UPS-SMT3000'], ['UPS Santak C3KS', 'UPS-C3KS'],
    ['Access Point Ubiquiti U6-Pro', 'AP-U6PRO'], ['Router Draytek Vigor 2927', 'RT-V2927'],
    ['Máy in HP LaserJet M428fdw', 'PRN-M428'], ['Máy in Canon LBP6030w', 'PRN-LBP6030'],
    ['Máy scan Fujitsu fi-7160', 'SCN-FI7160'], ['Máy chiếu Epson EB-X51', 'PRJ-EBX51'],
    ['Màn hình ghép phòng họp 65"', 'DSP-65'], ['Camera hội nghị Logitech Rally', 'CAM-RALLY'],
    ['Tổng đài IP Grandstream UCM6304', 'PBX-UCM6304'], ['Ổ cứng NAS Seagate IronWolf 8TB', 'HDD-IW8TB'],
  ];
  const hw = [];
  const nHw = L.n(120);
  for (let i = 0; i < nHw; i++) {
    const [name, code] = L.pick(HW_ITEMS);
    const months = L.pick([12, 12, 24, 24, 36, 36, 48, 60]);
    // Chọn startDate sao cho endDate rơi vào 3 nhóm: hết hạn / sắp hết / còn dài
    const bucket = L.rnd();
    let endOffsetDays;
    if (bucket < 0.22) endOffsetDays = -L.ri(1, 400);       // đã hết hạn
    else if (bucket < 0.45) endOffsetDays = L.ri(0, 30);    // sắp hết hạn <= 30 ngày
    else endOffsetDays = L.ri(31, 1200);                    // còn hạn dài
    const endDate = L.dAhead(endOffsetDays);
    const startDate = new Date(endDate.getTime() - months * 30.44 * L.DAY);
    // 25% bản ghi tạo trong 3 ngày -> vẫn sửa/xoá được; còn lại đã khoá
    const createdAt = L.chance(0.25) ? L.dAgo(L.ri(0, 2)) : L.dAgo(L.ri(4, 300));
    const creator = L.pick([...itPool, itLead, admin].filter(Boolean));
    hw.push({
      name,
      productCode: `${code}-${L.pad(i + 1, 3)}`,
      quantity: L.ri(1, 24),
      warrantyPeriodMonths: months,
      startDate,
      endDate,
      supplier: L.pick(VENDORS),
      note: L.pick([
        `Mua kèm hợp đồng bảo trì, liên hệ ${L.pick(VENDORS)}`,
        'Bảo hành tại chỗ (onsite) 4 giờ',
        'Bảo hành đổi mới trong 12 tháng đầu',
        'Đã gia hạn thêm 1 năm',
        'Hàng nhập khẩu, bảo hành qua đại lý uỷ quyền',
      ]),
      createdBy: creator._id,
      createdByName: creator.fullName,
      createdAt,
      updatedAt: createdAt,
    });
  }
  await L.bulkInsert(C('hardwareAssets'), hw, 'hardwareAssets');

  return { physical, digital, assignments, licReqs, hw, itPool, itLead, admin };
};
