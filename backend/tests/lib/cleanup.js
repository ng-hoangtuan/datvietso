/**
 * Dọn dẹp bản ghi do kiểm thử tạo, kể cả những bản ghi PHỤ mà hệ thống tự sinh
 * kèm theo.
 *
 * Lý do phải có file riêng: nhiều nghiệp vụ ghi lan sang collection khác mà lời
 * gọi API không nói ra. Rõ nhất là phân công yêu cầu bản quyền
 * (services/poolLicense.js dòng 430-487): một lệnh assign-member tạo thêm một
 * thẻ Kanban và một sự kiện lịch. Xoá yêu cầu mà không xoá hai thứ kia thì bộ
 * kiểm thử toàn vẹn dữ liệu (01) sẽ báo bản ghi mồ côi ở lần chạy sau — và đó
 * là lỗi của bộ kiểm thử, không phải lỗi của hệ thống.
 */
const { ObjectId } = require('mongodb');

const oid = (v) => new ObjectId(String(v));
const RX_KT = { $regex: '^\\[KT\\]' };

/** Xoá một yêu cầu bản quyền cùng thẻ Kanban và sự kiện lịch nó sinh ra. */
async function dropLicenseRequest(db, id) {
  let doc = null;
  try { doc = await db.collection('licenseRequests').findOne({ _id: oid(id) }); } catch (e) { return; }

  const cardIds = [doc && doc.kanbanCardId].filter(Boolean).map(oid);
  const eventIds = [doc && doc.calendarEventId].filter(Boolean).map(oid);

  if (cardIds.length) await db.collection('kanbanCards').deleteMany({ _id: { $in: cardIds } });
  if (eventIds.length) await db.collection('calendarEvents').deleteMany({ _id: { $in: eventIds } });

  // Phòng khi bản ghi không lưu lại id: dọn theo liên kết nghiệp vụ
  await db.collection('calendarEvents').deleteMany({ relatedType: 'LICENSE', relatedId: oid(id) });
  await db.collection('licenseRequests').deleteOne({ _id: oid(id) });
}

/** Xoá một cuộc trò chuyện cùng toàn bộ tin nhắn của nó. */
async function dropConversation(db, id) {
  try {
    await db.collection('messages').deleteMany({ conversationId: oid(id) });
    await db.collection('conversations').deleteOne({ _id: oid(id) });
  } catch (e) { /* bỏ qua */ }
}

/** Xoá một sản phẩm CRM cùng đào tạo và phản hồi gắn với nó. */
async function dropProduct(db, id) {
  try {
    await db.collection('crmProductTrainings').deleteMany({ productId: oid(id) });
    await db.collection('crmProductFeedbacks').deleteMany({ productId: oid(id) });
    await db.collection('crmProducts').deleteOne({ _id: oid(id) });
  } catch (e) { /* bỏ qua */ }
}

/** Xoá một thương vụ cùng hoạt động và bình luận của nó. */
async function dropDeal(db, id) {
  try {
    await db.collection('crmDealActivities').deleteMany({ dealId: oid(id) });
    await db.collection('crmDealComments').deleteMany({ dealId: oid(id) });
    await db.collection('crmActivities').deleteMany({ dealId: oid(id) });
    await db.collection('crmDeals').deleteOne({ _id: oid(id) });
  } catch (e) { /* bỏ qua */ }
}

/**
 * Quét sạch mọi bản ghi mang dấu [KT] còn sót, kèm bản ghi con mồ côi.
 * Gọi ở cuối mỗi bộ kiểm thử; chạy nhiều lần vô hại.
 */
async function sweep(db) {
  const C = (n) => db.collection(n);

  // Tin nhắn của phòng [KT] phải xoá TRƯỚC khi xoá phòng, nếu không sẽ mồ côi
  const ktConvs = await C('conversations').find({ name: RX_KT }).project({ _id: 1 }).toArray();
  for (const c of ktConvs) await dropConversation(db, c._id);
  await C('messages').deleteMany({ content: RX_KT });

  const ktProducts = await C('crmProducts').find({ name: RX_KT }).project({ _id: 1 }).toArray();
  for (const p of ktProducts) await dropProduct(db, p._id);

  const ktDeals = await C('crmDeals').find({ title: RX_KT }).project({ _id: 1 }).toArray();
  for (const d of ktDeals) await dropDeal(db, d._id);

  const ktReqs = await C('licenseRequests').find({ note: RX_KT }).project({ _id: 1 }).toArray();
  for (const r of ktReqs) await dropLicenseRequest(db, r._id);

  await C('crmLeads').deleteMany({ fullName: RX_KT });
  await C('crmCustomers').deleteMany({ companyName: RX_KT });
  await C('crmContacts').deleteMany({ fullName: RX_KT });
  await C('crmLeadRules').deleteMany({ name: RX_KT });
  await C('crmSavedReports').deleteMany({ name: RX_KT });
  await C('physicalAssets').deleteMany({ name: RX_KT });
  await C('digitalAssets').deleteMany({ name: RX_KT });
  await C('hardwareAssets').deleteMany({ name: RX_KT });
  await C('calendarEvents').deleteMany({ title: RX_KT });
  await C('calendarCategories').deleteMany({ name: RX_KT });
  await C('departmentTags').deleteMany({ name: RX_KT });
  await C('users').deleteMany({ fullName: RX_KT });
  await C('crmSettings').updateMany({}, {
    $pull: {
      competitors: { name: RX_KT }, painPoints: { name: RX_KT },
      valuePropositions: { name: RX_KT }, icpProfiles: { name: RX_KT },
      contactSegments: { name: RX_KT }, accountSegments: { name: RX_KT },
      emailTemplates: { name: RX_KT }, entityFields: { name: RX_KT },
    },
  });

  // Tin nhắn còn trỏ tới phòng đã bị xoá. Không lọc theo [KT] được vì tin hệ
  // thống do server tự viết ("… đã tạo nhóm …") nên không có tiền tố.
  const liveConvs = new Set((await C('conversations').find({}).project({ _id: 1 }).toArray()).map((x) => String(x._id)));
  const deadMsgConvs = (await C('messages').distinct('conversationId'))
    .filter((id) => !liveConvs.has(String(id)));
  if (deadMsgConvs.length) await C('messages').deleteMany({ conversationId: { $in: deadMsgConvs } });

  // Bản ghi con mồ côi: phiếu / nhật ký / thẻ / sự kiện trỏ tới bản ghi đã mất
  const assetIds = new Set([
    ...(await C('physicalAssets').find({}).project({ _id: 1 }).toArray()).map((x) => String(x._id)),
    ...(await C('digitalAssets').find({}).project({ _id: 1 }).toArray()).map((x) => String(x._id)),
  ]);
  const deadAsg = (await C('assetAssignments').find({}).project({ physicalAssetId: 1, digitalAssetId: 1 }).toArray())
    .filter((a) => (a.physicalAssetId && !assetIds.has(String(a.physicalAssetId)))
      || (a.digitalAssetId && !assetIds.has(String(a.digitalAssetId))))
    .map((a) => a._id);
  if (deadAsg.length) await C('assetAssignments').deleteMany({ _id: { $in: deadAsg } });

  const reqIds = new Set((await C('licenseRequests').find({}).project({ _id: 1 }).toArray()).map((x) => String(x._id)));
  const deadEv = (await C('calendarEvents').find({ relatedType: 'LICENSE' }).project({ relatedId: 1 }).toArray())
    .filter((e) => !e.relatedId || !reqIds.has(String(e.relatedId)))
    .map((e) => e._id);
  if (deadEv.length) await C('calendarEvents').deleteMany({ _id: { $in: deadEv } });

  // Thẻ Kanban [License] do phân công bản quyền sinh ra, nay không còn yêu cầu
  const licCards = await C('kanbanCards').find({ title: { $regex: '^\\[License\\]' } })
    .project({ _id: 1, title: 1 }).toArray();
  const liveTitles = new Set((await C('licenseRequests').find({}).project({ licenseName: 1, customerName: 1 }).toArray())
    .map((r) => `[License] Kích hoạt ${r.licenseName} - ${r.customerName || ''}`));
  const deadCards = licCards.filter((c) => !liveTitles.has(c.title)).map((c) => c._id);
  if (deadCards.length) await C('kanbanCards').deleteMany({ _id: { $in: deadCards } });

  // Nhật ký kiểm toán trỏ tới tài sản đã mất. Trong hệ thống thật, nhật ký nên
  // sống lâu hơn tài sản; ở đây chỉ dọn phần do chính bộ kiểm thử sinh ra, vì
  // tài sản [KT] đã bị xoá nên nhật ký của nó không còn ý nghĩa đối soát.
  const deadLogs = (await C('assetAuditLogs').find({ assetId: { $ne: null } })
    .project({ assetId: 1 }).toArray())
    .filter((l) => !assetIds.has(String(l.assetId)))
    .map((l) => l._id);
  if (deadLogs.length) await C('assetAuditLogs').deleteMany({ _id: { $in: deadLogs } });

  // Liên hệ của khách hàng đã mất (chuyển đổi đầu mối cũng sinh liên hệ kèm
  // khách hàng, nên xoá khách hàng mà bỏ liên hệ là để lại bản ghi mồ côi)
  const liveAccounts = new Set((await C('crmCustomers').find({}).project({ _id: 1 }).toArray()).map((x) => String(x._id)));
  const deadContacts = (await C('crmContacts').find({ accountId: { $ne: null } }).project({ accountId: 1 }).toArray())
    .filter((x) => !liveAccounts.has(String(x.accountId)))
    .map((x) => x._id);
  if (deadContacts.length) await C('crmContacts').deleteMany({ _id: { $in: deadContacts } });

  // Đào tạo / phản hồi của sản phẩm đã mất
  const liveProducts = new Set((await C('crmProducts').find({}).project({ _id: 1 }).toArray()).map((x) => String(x._id)));
  let deadChild = 0;
  for (const coll of ['crmProductTrainings', 'crmProductFeedbacks']) {
    const dead = (await C(coll).find({}).project({ productId: 1 }).toArray())
      .filter((x) => !x.productId || !liveProducts.has(String(x.productId)))
      .map((x) => x._id);
    if (dead.length) await C(coll).deleteMany({ _id: { $in: dead } });
    deadChild += dead.length;
  }

  return {
    phong: ktConvs.length, sanPham: ktProducts.length, thuongVu: ktDeals.length,
    yeuCau: ktReqs.length, phieu: deadAsg.length, suKien: deadEv.length,
    the: deadCards.length, tin: deadMsgConvs.length, nhatKy: deadLogs.length,
    conCuaSanPham: deadChild, lienHe: deadContacts.length,
  };
}

module.exports = { dropLicenseRequest, dropConversation, dropProduct, dropDeal, sweep, RX_KT, oid };
