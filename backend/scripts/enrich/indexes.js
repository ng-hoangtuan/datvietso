/**
 * Đảm bảo toàn bộ index nghiệp vụ đã được tạo.
 *
 * Toàn bộ 31+ index nghiệp vụ (gồm 10 collection mở rộng crmPipelines,
 * crmContacts, crmLeadRules, crmDealActivities, crmDealComments, crmProducts,
 * crmProductTrainings, crmProductFeedbacks, crmSavedReports, hardwareAssets
 * và các index bổ sung trên crmDeals, crmLeads, crmCustomers, crmActivities)
 * đã được hợp nhất về nguồn chuẩn duy nhất tại `backend/db/schema.js` để
 * `syncSchema()` tạo luôn trong luồng cài đặt chuẩn (`setup -> seed:all -> start`).
 *
 * File này chỉ gọi `syncSchema(db, { indexesOnly: true })` (không động tới
 * validator của crmLeads/crmDeals/crmCustomers) nhằm giữ tương thích cho
 * `scripts/seed_enrich.js` và xử lý an toàn khi dữ liệu đã vào.
 */
const L = require('./lib');
const { COLLECTIONS, syncSchema } = require('../../db/schema');

const INDEXES = Object.fromEntries(
  COLLECTIONS
    .filter((c) => Array.isArray(c.indexes) && c.indexes.length > 0)
    .map((c) => [c.name, c.indexes.map((i) => [i.keys, i.options])]),
);

module.exports = async function buildIndexes(ctx) {
  const { db } = ctx;
  const res = await syncSchema(db, { indexesOnly: true, verbose: false });
  const created = res.indexCreated || 0;
  const skipped = res.indexSkipped || 0;

  L.log(`  index (từ db/schema.js): tạo mới ${created}, đã có sẵn ${skipped}`);

  return { created, skipped };
};

module.exports.INDEXES = INDEXES;
