#!/usr/bin/env node
/**
 * LÀM GIÀU DỮ LIỆU TOÀN HỆ THỐNG — datvietso
 * ===========================================================================
 * Nạp dữ liệu phong phú, sát thực tế cho TẤT CẢ phân hệ, đủ khối lượng để
 * kiểm thử nghiệp vụ lẫn hiệu năng (tốc độ truy vấn, phân bổ công việc).
 *
 *   Nhân sự      departments, positions, users, attendances, leaveRequests
 *   Phân quyền   permissions, roles, userPermissions
 *   Tài sản      physicalAssets, digitalAssets (+keyPool), assetAssignments,
 *                assetMaintenances, assetAuditLogs, hardwareAssets
 *   License      licenseRequests (đủ 9 trạng thái vòng đời)
 *   Chat         departmentTags, conversations, messages
 *   Kanban/Lịch  kanbanBoards, kanbanCards, calendarCategories, calendarEvents
 *   CRM          crmCustomers, crmContacts, crmLeads, crmLeadRules,
 *                crmPipelines, crmDeals, crmDealActivities, crmDealComments,
 *                crmActivities, crmProducts, crmProductTrainings,
 *                crmProductFeedbacks, crmSavedReports, crmSettings
 *
 * Chạy:  node scripts/seed_enrich.js             quy mô mặc định (~15k doc)
 *        node scripts/seed_enrich.js --scale=3   gấp ba khối lượng
 *        node scripts/seed_enrich.js --keep      không xoá, chỉ bù thêm
 *
 * Giữ nguyên 4 tài khoản nền tảng (DVS-001..DVS-004) để đăng nhập cũ không hỏng.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { connectMongo, closeMongo } = require('../db/mongo');
const { syncSchema, COLLECTION_NAMES } = require('../db/schema');
const { ensureSeedPermissions, DEFAULT_PERMISSIONS, DEFAULT_ROLES } = require('../services/permission');
const { SCALE, KEEP, log } = require('./enrich/lib');

async function main() {
  const t0 = Date.now();
  log('='.repeat(72));
  log(`LÀM GIÀU DỮ LIỆU DATVIETSO  —  scale=${SCALE}${KEEP ? '  (giữ dữ liệu cũ)' : '  (nạp lại)'}`);
  log('='.repeat(72));

  const db = await connectMongo();

  // -------------------------------------------------------------------------
  // 0. Đồng bộ schema trước khi nạp.
  //
  //    Phải làm, không chỉ tạo collection thiếu: validator ĐANG LƯU trong
  //    database có thể cũ hơn db/schema.js. Ví dụ thật gặp phải — enum
  //    users.role trong DB mới chỉ có 5 vai trò, chưa có IT_LEAD / IT_MEMBER /
  //    CUSTOMER, nên mọi lệnh ghi nhân sự IT đều bị từ chối với lỗi 121.
  //
  //    CỐ Ý loại crmLeads / crmDeals / crmCustomers: routes/crm.js chủ động tắt
  //    validator của ba collection đó lúc khởi động (shape ERD mới khác validator
  //    cũ). Bật lại ở đây sẽ làm POST /api/crm/deals chết với lỗi 121 cho tới
  //    khi server restart.
  // -------------------------------------------------------------------------
  const CRM_SKIP = ['crmLeads', 'crmDeals', 'crmCustomers'];
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  const targets = COLLECTION_NAMES.filter((c) => !CRM_SKIP.includes(c));
  const missing = targets.filter((c) => !existing.has(c));
  log(`\n[0] Đồng bộ schema ${targets.length} collection`
    + `${missing.length ? ` (tạo mới: ${missing.join(', ')})` : ''}`
    + `, bỏ qua ${CRM_SKIP.join('/')} vì routes/crm.js tự tắt validator`);
  await syncSchema(db, { only: targets, verbose: false });

  await ensureSeedPermissions(db);
  log(`    Danh mục quyền: ${DEFAULT_PERMISSIONS.length} mã quyền, ${DEFAULT_ROLES.length} vai trò mẫu`);

  // -------------------------------------------------------------------------
  // Các phân hệ chạy tuần tự vì phụ thuộc nhau:
  //   hr    -> users/departments/positions (mọi phân hệ sau đều cần)
  //   crm   -> khách hàng (license request & chat hỗ trợ khách cần)
  //   asset -> thiết bị, bản quyền, phiếu, license request
  //   work  -> kanban + lịch (tham chiếu license request & deal)
  // -------------------------------------------------------------------------
  const ctx = { db, C: (name) => db.collection(name) };

  ctx.hr = await require('./enrich/hr')(ctx);
  ctx.crm = await require('./enrich/crm')(ctx);
  ctx.assets = await require('./enrich/assets')(ctx);
  ctx.chat = await require('./enrich/chat')(ctx);
  ctx.work = await require('./enrich/work')(ctx);

  // Index cho các collection ngoài db/schema.js (crm* phụ, hardwareAssets):
  // phải chạy SAU khi dữ liệu đã vào, để createIndex báo ngay nếu khoá unique
  // bị trùng thay vì âm thầm bỏ qua.
  log('\n[6/6] Index cho collection ngoài db/schema.js');
  ctx.indexes = await require('./enrich/indexes')(ctx);

  // -------------------------------------------------------------------------
  log(`\n${'='.repeat(72)}`);
  log('TỔNG KẾT DỮ LIỆU');
  log('='.repeat(72));
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).sort();
  let total = 0;
  for (const name of names) {
    const cnt = await db.collection(name).countDocuments();
    total += cnt;
    log(`  ${name.padEnd(26)} ${String(cnt).padStart(7)}`);
  }
  log(`  ${'-'.repeat(26)} ${'-'.repeat(7)}`);
  log(`  ${'TỔNG'.padEnd(26)} ${String(total).padStart(7)} doc / ${names.length} collection`);
  log(`\nHoàn tất trong ${((Date.now() - t0) / 1000).toFixed(1)}s`);

  await closeMongo();
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error('\nLỗi khi làm giàu dữ liệu:', err);
    try { await closeMongo(); } catch (e) { /* ignore */ }
    process.exit(1);
  });
}

module.exports = { main };
