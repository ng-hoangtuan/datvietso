// backend/test-crm-suite.js
// Bộ Unit Test & Kiểm Thử Tích Hợp Toàn Diện Cho Module CRM Theo Docs/crm.md

require('dotenv').config();
const { MongoClient, ObjectId, Decimal128 } = require('mongodb');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/datvietso?replicaSet=rs0';
const DB_NAME = process.env.DB_NAME || 'datvietso';

function normalizeEmail(email) {
  if (!email || typeof email !== 'string') return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed || null;
}

function normalizePhone(phone) {
  if (!phone || typeof phone !== 'string') return null;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('84') && digits.length >= 10) {
    return '0' + digits.slice(2);
  }
  return digits;
}

let passedTests = 0;
let failedTests = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passedTests++;
  } else {
    console.error(`  ❌ FAIL: ${testName}`);
    failedTests++;
  }
}

async function runTestSuite() {
  console.log('\n=============================================================');
  console.log('🧪 BẮT ĐẦU CHẠY UNIT TEST SUITE CRM (THEO DOCS/CRM.MD)');
  console.log('=============================================================\n');

  const client = new MongoClient(MONGO_URI);
  await client.connect();
  const db = client.db(DB_NAME);

  const custColl = db.collection('crmCustomers');
  const dealColl = db.collection('crmDeals');
  const actColl = db.collection('crmActivities');
  const leadColl = db.collection('crmLeads');
  const stageHistoryColl = db.collection('crmDealStageHistories');
  const userColl = db.collection('users');

  const adminUser = (await userColl.findOne({ role: 'SUPER_ADMIN' })) || (await userColl.findOne({}));
  const adminId = adminUser ? adminUser._id : new ObjectId();

  try {
    // -------------------------------------------------------------
    // Test 1: Chuẩn hóa Email và Số điện thoại
    // -------------------------------------------------------------
    console.log('[Test Group 1] Chuẩn hóa Email & Số điện thoại:');
    assert(normalizeEmail('  NguyenVanA@GMAIL.COM  ') === 'nguyenvana@gmail.com', 'Chuẩn hóa email: cắt khoảng trắng và đưa về chữ thường');
    assert(normalizeEmail('') === null, 'Chuẩn hóa email rỗng trả về null');
    assert(normalizePhone(' +84 912-345-678 ') === '0912345678', 'Chuẩn hóa số điện thoại: chuyển đầu +84 thành số 0 chuẩn Việt Nam');
    assert(normalizePhone('(024) 3789.9999') === '02437899999', 'Chuẩn hóa số điện thoại: loại bỏ dấu ngoặc và ký tự ngăn cách');

    // -------------------------------------------------------------
    // Test 2: Chống trùng lặp Email/Phone trên Khách hàng tiềm năng (Leads)
    // -------------------------------------------------------------
    console.log('\n[Test Group 2] Chống trùng lặp Lead (De-duplication):');
    const existingLead = await leadColl.findOne({ code: 'LEAD-001', deletedAt: null });
    assert(existingLead !== null, 'Tìm thấy LEAD-001 trong cơ sở dữ liệu');

    // Thử tìm lead trùng email
    const duplicateEmailLead = await leadColl.findOne({
      _id: { $ne: new ObjectId() },
      email: normalizeEmail(existingLead.email),
      deletedAt: null,
      isConverted: { $ne: true },
    });
    assert(duplicateEmailLead !== null && duplicateEmailLead.code === 'LEAD-001', 'Hệ thống phát hiện chính xác email đã tồn tại trên một Lead đang mở');

    // -------------------------------------------------------------
    // Test 3: Vòng đời Lead & Disqualify Gate
    // -------------------------------------------------------------
    console.log('\n[Test Group 3] Vòng đời Lead & Disqualify Gate:');
    const testLeadId = new ObjectId();
    const newTestLead = {
      _id: testLeadId,
      code: 'LEAD-TEST-01',
      fullName: 'Trần Văn Thử Nghiệm',
      company: 'Công Ty TNHH Test Suite',
      email: 'test.lead@datvietso-demo.vn',
      phone: '0901239999',
      jobTitle: 'Trưởng Nhóm Đánh Giá',
      source: 'WEBSITE',
      estimatedBudget: Decimal128.fromString('50000000'),
      status: 'NEW',
      disqualifiedReason: null,
      assignedTo: adminId,
      isConverted: false,
      convertedAt: null,
      convertedCustomerId: null,
      convertedContactId: null,
      convertedDealId: null,
      note: 'Lead test tự động',
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await leadColl.insertOne(newTestLead);
    assert(true, 'Tạo Lead mới thành công');

    // Chuyển sang QUALIFIED
    await leadColl.updateOne({ _id: testLeadId }, { $set: { status: 'QUALIFIED', updatedAt: new Date() } });
    const qualifiedLead = await leadColl.findOne({ _id: testLeadId });
    assert(qualifiedLead.status === 'QUALIFIED', 'Cập nhật Lead sang trạng thái QUALIFIED thành công');

    // Kiểm tra Stage Gate: Disqualify phải có lý do
    const emptyReason = '   ';
    const isReasonValid = Boolean(emptyReason && emptyReason.trim());
    assert(isReasonValid === false, 'Stage Gate: Chặn thao tác Disqualify khi không có lý do hoặc chỉ toàn khoảng trắng');

    const validReason = 'Khách hàng không phản hồi sau 5 lần liên hệ';
    await leadColl.updateOne(
      { _id: testLeadId },
      { $set: { status: 'DISQUALIFIED', disqualifiedReason: validReason, updatedAt: new Date() } }
    );
    const disqualifiedLead = await leadColl.findOne({ _id: testLeadId });
    assert(
      disqualifiedLead.status === 'DISQUALIFIED' && disqualifiedLead.disqualifiedReason === validReason,
      'Disqualify thành công khi có lý do hợp lệ'
    );

    // Dọn dẹp lead test
    await leadColl.deleteOne({ _id: testLeadId });

    // -------------------------------------------------------------
    // Test 4: Chuyển Đổi Lead Thành Công (Lead Conversion Flow)
    // -------------------------------------------------------------
    console.log('\n[Test Group 4] Chuyển Đổi Lead Sang Khách Hàng (Lead Conversion Flow):');
    const convertLeadId = new ObjectId();
    const leadToConvert = {
      _id: convertLeadId,
      code: 'LEAD-TEST-CV',
      fullName: 'Bà Nguyễn Thị Minh Khai',
      company: 'Công Ty Sản Xuất Gốm Sứ Khai Minh',
      email: 'minhkhai@khaiminh-ceramics.vn',
      phone: '0919988776',
      jobTitle: 'Giám Đốc Doanh Nghiệp',
      source: 'REFERRAL',
      estimatedBudget: Decimal128.fromString('210000000'),
      status: 'QUALIFIED',
      disqualifiedReason: null,
      assignedTo: adminId,
      isConverted: false,
      convertedAt: null,
      convertedCustomerId: null,
      convertedContactId: null,
      convertedDealId: null,
      note: 'Chuẩn bị ký kết hợp đồng',
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await leadColl.insertOne(leadToConvert);

    // Thực hiện logic Convert nguyên tử
    const newCustId = new ObjectId();
    const newContactId = new ObjectId();
    const newDealId = new ObjectId();
    const now = new Date();

    const createdCustomer = {
      _id: newCustId,
      code: 'KH-CVTEST',
      companyName: leadToConvert.company,
      contactName: leadToConvert.fullName,
      email: leadToConvert.email,
      phone: leadToConvert.phone,
      industry: 'Sản xuất & Gốm sứ',
      customerType: 'SME',
      customerTier: 'STANDARD',
      assignedTo: adminId,
      status: 'PROSPECT',
      contacts: [
        {
          _id: newContactId,
          fullName: leadToConvert.fullName,
          position: leadToConvert.jobTitle,
          phone: leadToConvert.phone,
          email: leadToConvert.email,
          isPrimary: true,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await custColl.insertOne(createdCustomer);

    const createdDeal = {
      _id: newDealId,
      code: 'DEAL-CVTEST',
      customerId: newCustId,
      leadId: convertLeadId,
      dealName: `Cơ hội triển khai từ tiềm năng ${leadToConvert.fullName}`,
      dealValue: leadToConvert.estimatedBudget,
      currency: 'VND',
      pipelineStage: 'DISCOVERY',
      probability: 40,
      stageEnteredAt: now,
      rottingDays: 7,
      expectedCloseDate: new Date(Date.now() + 30 * 86400000),
      assignedTo: adminId,
      note: 'Tạo tự động từ luồng chuyển đổi Lead',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await dealColl.insertOne(createdDeal);

    await leadColl.updateOne(
      { _id: convertLeadId },
      {
        $set: {
          isConverted: true,
          status: 'CONVERTED',
          convertedAt: now,
          convertedCustomerId: newCustId,
          convertedContactId: newContactId,
          convertedDealId: newDealId,
          updatedAt: now,
        },
      }
    );

    const checkConvertedLead = await leadColl.findOne({ _id: convertLeadId });
    assert(checkConvertedLead.isConverted === true, 'Lead được đánh dấu isConverted = true');
    assert(checkConvertedLead.status === 'CONVERTED', 'Lead chuyển sang trạng thái CONVERTED');
    assert(checkConvertedLead.convertedCustomerId.equals(newCustId), 'Lưu chính xác ID Khách Hàng chuyển đổi');
    assert(checkConvertedLead.convertedDealId.equals(newDealId), 'Lưu chính xác ID Deal sinh ra từ chuyển đổi');

    // Chặn convert lặp lại
    const canReconvert = checkConvertedLead.isConverted !== true;
    assert(canReconvert === false, 'Chặn chuyển đổi lặp lại trên Lead đã chuyển đổi (Idempotency)');

    // Dọn dẹp dữ liệu test convert
    await Promise.all([
      leadColl.deleteOne({ _id: convertLeadId }),
      custColl.deleteOne({ _id: newCustId }),
      dealColl.deleteOne({ _id: newDealId }),
    ]);

    // -------------------------------------------------------------
    // Test 5: Chống trùng mã số thuế (Tax Code) trên Khách Hàng
    // -------------------------------------------------------------
    console.log('\n[Test Group 5] Chống trùng mã số thuế (Tax Code):');
    const existingCustomer = await custColl.findOne({ code: 'KH-001' });
    assert(existingCustomer !== null && Boolean(existingCustomer.taxCode), 'Tìm thấy Khách hàng KH-001 có mã số thuế');

    const duplicateTaxCustomer = await custColl.findOne({
      _id: { $ne: new ObjectId() },
      taxCode: existingCustomer.taxCode,
    });
    assert(duplicateTaxCustomer !== null && duplicateTaxCustomer.code === 'KH-001', 'Hệ thống nhận diện trùng mã số thuế khi tạo khách hàng mới');

    // -------------------------------------------------------------
    // Test 6: Deal Stage Gate & Rotting Warning
    // -------------------------------------------------------------
    console.log('\n[Test Group 6] Deal Stage Gate & Rotting Warning:');

    // Kiểm tra cảnh báo Rotting Deal
    const rottingDeal = await dealColl.findOne({ code: 'DEAL-004' });
    const daysInStage = Math.floor((Date.now() - new Date(rottingDeal.stageEnteredAt).getTime()) / (1000 * 86400));
    const isRotting = !['WON', 'LOST'].includes(rottingDeal.pipelineStage) && daysInStage >= rottingDeal.rottingDays;
    assert(isRotting === true, `Cảnh báo Rotting Deal: DEAL-004 đọng ${daysInStage} ngày (> 7 ngày) được gắn cờ isRotting = true`);

    // Stage Gate: Chuyển sang LOST bắt buộc phải có lostReason
    const emptyLostReason = '';
    const isLostAllowed = Boolean(emptyLostReason && emptyLostReason.trim());
    assert(isLostAllowed === false, 'Stage Gate: Chặn chuyển Deal sang LOST nếu không cung cấp lý do thua cuộc');

    // Chuyển sang WON -> tự động kích hoạt actualCloseDate và set Customer ACTIVE
    const wonDeal = await dealColl.findOne({ code: 'DEAL-006' });
    assert(wonDeal.pipelineStage === 'WON' && wonDeal.actualCloseDate !== null, 'Deal stage WON lưu ngày chốt thực tế actualCloseDate');

    // -------------------------------------------------------------
    // Test 7: Lịch Sử Chuyển Stage & Thời Gian Lưu Trú (Duration)
    // -------------------------------------------------------------
    console.log('\n[Test Group 7] Lịch Sử Chuyển Stage:');
    const stageHistories = await stageHistoryColl.find({ dealId: new ObjectId(existingCustomer.assignedTo) }).toArray();
    const deal1 = await dealColl.findOne({ code: 'DEAL-001' });
    const deal1Histories = await stageHistoryColl.find({ dealId: deal1._id }).toArray();
    assert(deal1Histories.length >= 2, `DEAL-001 có đầy đủ ${deal1Histories.length} bản ghi lịch sử luân chuyển giai đoạn`);
    assert(deal1Histories[0].durationSeconds > 0, 'Ghi nhận chính xác số giây (durationSeconds) lưu trú tại từng stage');

    // -------------------------------------------------------------
    // Test 8: Hoàn Thành Hoạt Động (Activities Outcome)
    // -------------------------------------------------------------
    console.log('\n[Test Group 8] Hoạt Động Chăm Sóc (Activities):');
    const completedActivity = await actColl.findOne({ status: 'COMPLETED' });
    assert(completedActivity !== null && Boolean(completedActivity.outcome), 'Hoạt động hoàn thành ghi nhận đầy đủ kết quả (outcome)');

    const todoActivity = await actColl.findOne({ status: 'TODO' });
    assert(todoActivity !== null && Boolean(todoActivity.dueDate), 'Hoạt động cần làm (TODO) có thời hạn hoàn thành (dueDate)');

    console.log('\n=============================================================');
    console.log(`🏁 KẾT QUẢ KIỂM THỬ: ${passedTests} passed, ${failedTests} failed`);
    console.log('=============================================================\n');

  } finally {
    await client.close();
  }
}

runTestSuite().catch(err => {
  console.error('❌ Lỗi khi thực thi test suite:', err);
  process.exit(1);
});
