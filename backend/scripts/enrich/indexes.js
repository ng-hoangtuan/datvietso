/**
 * Index cho những collection KHÔNG nằm trong db/schema.js.
 *
 * db/schema.js chỉ quản lý 25 collection của đặc tả gốc. Các collection do
 * routes/crm.js và routes/assets.js tự tạo lúc chạy (crmPipelines, crmContacts,
 * crmDealActivities, crmDealComments, crmProducts, hardwareAssets...) không ai
 * tạo index, nên mọi truy vấn trên chúng đều quét cả collection: lúc còn vài
 * chục bản ghi thì không thấy gì, đến vài nghìn thì bảng chi tiết thương vụ
 * chậm hẳn.
 *
 * Đặt ở bước làm giàu dữ liệu vì đây cũng là lúc số bản ghi tăng lên thật.
 * Index đã tồn tại thì createIndex() không làm gì, chạy lại nhiều lần vô hại.
 */
const L = require('./lib');

const INDEXES = {
  crmPipelines: [
    [{ code: 1 }, { name: 'ux_pipeline_code', unique: true }],
    [{ isDefault: -1 }, { name: 'ix_pipeline_default' }],
  ],
  crmContacts: [
    [{ accountId: 1 }, { name: 'ix_contact_account' }],
    [{ decisionRole: 1 }, { name: 'ix_contact_role' }],
    [{ fullName: 1 }, { name: 'ix_contact_name' }],
  ],
  crmLeadRules: [
    [{ isActive: 1, priority: 1, createdAt: 1 }, { name: 'ix_rule_active_priority' }],
    [{ criteriaType: 1, criteriaValue: 1 }, { name: 'ix_rule_criteria' }],
  ],
  crmDeals: [
    [{ deletedAt: 1, status: 1, updatedAt: -1 }, { name: 'ix_deal_status_updated' }],
    [{ deletedAt: 1, pipelineId: 1, stageCode: 1 }, { name: 'ix_deal_pipeline_stage' }],
    [{ ownerId: 1, deletedAt: 1 }, { name: 'ix_deal_owner' }],
    [{ 'collaborators.userId': 1 }, { name: 'ix_deal_collaborator' }],
    [{ accountId: 1 }, { name: 'ix_deal_account' }],
  ],
  crmLeads: [
    [{ deletedAt: 1, status: 1, assignedTo: 1 }, { name: 'ix_lead_status_assignee' }],
    [{ assignedTo: 1, updatedAt: -1 }, { name: 'ix_lead_assignee_updated' }],
  ],
  crmDealActivities: [
    [{ dealId: 1, occurredAt: -1 }, { name: 'ix_act_deal_time' }],
    [{ activityType: 1 }, { name: 'ix_act_type' }],
    [{ userId: 1, occurredAt: -1 }, { name: 'ix_act_user' }],
  ],
  crmDealComments: [
    [{ dealId: 1, createdAt: -1 }, { name: 'ix_cmt_deal_time' }],
  ],
  crmActivities: [
    [{ dealId: 1, createdAt: -1 }, { name: 'ix_crmact_deal' }],
    [{ assignedTo: 1, status: 1 }, { name: 'ix_crmact_assignee' }],
  ],
  crmProducts: [
    [{ code: 1 }, { name: 'ux_product_code', unique: true }],
    [{ isActive: 1, category: 1 }, { name: 'ix_product_active_cat' }],
  ],
  crmProductTrainings: [
    [{ productId: 1, createdAt: -1 }, { name: 'ix_training_product' }],
  ],
  crmProductFeedbacks: [
    [{ productId: 1, createdAt: -1 }, { name: 'ix_feedback_product' }],
  ],
  crmSavedReports: [
    [{ createdBy: 1, createdAt: -1 }, { name: 'ix_report_owner' }],
  ],
  crmCustomers: [
    [{ companyName: 1 }, { name: 'ix_account_company' }],
    [{ code: 1 }, { name: 'ix_account_code' }],
    [{ tier: 1, customerType: 1 }, { name: 'ix_account_tier' }],
  ],
  hardwareAssets: [
    [{ endDate: 1 }, { name: 'ix_hw_warranty_end' }],
    [{ productCode: 1 }, { name: 'ix_hw_product_code' }],
    [{ createdAt: -1 }, { name: 'ix_hw_created' }],
  ],
};

module.exports = async function buildIndexes(ctx) {
  const { db } = ctx;
  let created = 0;
  let skipped = 0;

  for (const [coll, specs] of Object.entries(INDEXES)) {
    const c = db.collection(coll);
    const have = new Set((await c.indexes().catch(() => [])).map((i) => i.name));
    for (const [keys, opts] of specs) {
      if (have.has(opts.name)) { skipped += 1; continue; }
      try {
        await c.createIndex(keys, { ...opts, background: true });
        created += 1;
      } catch (err) {
        // Khoá unique trên dữ liệu đã trùng thì bỏ qua, không làm hỏng cả lần seed
        L.log(`  ! ${coll}.${opts.name}: ${err.message.slice(0, 90)}`);
        skipped += 1;
      }
    }
  }

  L.log(`  index: tạo mới ${created}, đã có sẵn ${skipped}`);

  return { created, skipped };
};

module.exports.INDEXES = INDEXES;
