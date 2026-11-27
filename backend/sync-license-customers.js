// backend/sync-license-customers.js
require('dotenv').config();
const { MongoClient } = require('mongodb');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/datvietso?replicaSet=rs0';
const DB_NAME = process.env.DB_NAME || 'datvietso';

async function syncLicenseCustomers() {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  const db = client.db(DB_NAME);

  const customers = await db.collection('crmCustomers').find({}).toArray();
  console.log(`Đã tìm thấy ${customers.length} khách hàng trong crmCustomers`);

  // Tạo map tên công ty chuẩn hóa -> Document
  const custMap = {};
  for (const c of customers) {
    custMap[c.companyName.toLowerCase().trim()] = c;
  }

  // 1. Cập nhật digitalAssets.keyPool
  const assets = await db.collection('digitalAssets').find({}).toArray();
  let updatedKeysCount = 0;
  for (const a of assets) {
    if (a.keyPool && a.keyPool.length > 0) {
      let changed = false;
      for (const k of a.keyPool) {
        if (k.customerName) {
          const kName = k.customerName.toLowerCase().trim();
          const matchedKey = Object.keys(custMap).find(name => 
            kName.includes(name) || name.includes(kName) ||
            name.replace(/công ty|cp|tnhh|tập đoàn/g, '').trim().includes(kName.replace(/công ty|cp|tnhh|tập đoàn/g, '').trim())
          );
          if (matchedKey) {
            const cust = custMap[matchedKey];
            console.log(`  🔗 Key ${k.keyId} (${k.customerName}) -> map tới KH: ${cust.code} - ${cust.companyName} (${cust._id})`);
            k.customerId = cust._id;
            k.customerName = cust.companyName;
            changed = true;
            updatedKeysCount++;
          }
        }
      }
      if (changed) {
        await db.collection('digitalAssets').updateOne(
          { _id: a._id },
          { $set: { keyPool: a.keyPool, updatedAt: new Date() } }
        );
      }
    }
  }

  // 2. Cập nhật licenseRequests
  const reqs = await db.collection('licenseRequests').find({}).toArray();
  let updatedReqsCount = 0;
  for (const r of reqs) {
    if (r.customerName) {
      const rName = r.customerName.toLowerCase().trim();
      const matchedKey = Object.keys(custMap).find(name => 
        rName.includes(name) || name.includes(rName) ||
        name.replace(/công ty|cp|tnhh|tập đoàn/g, '').trim().includes(rName.replace(/công ty|cp|tnhh|tập đoàn/g, '').trim())
      );
      if (matchedKey) {
        const cust = custMap[matchedKey];
        console.log(`  🔗 Request ${r._id} (${r.customerName}) -> map tới KH: ${cust.code} - ${cust.companyName} (${cust._id})`);
        await db.collection('licenseRequests').updateOne(
          { _id: r._id },
          { $set: { customerId: cust._id, customerName: cust.companyName, updatedAt: new Date() } }
        );
        updatedReqsCount++;
      }
    }
  }

  console.log(`\n✅ HOÀN TẤT: Đã đồng bộ ${updatedKeysCount} Keys và ${updatedReqsCount} License Requests sang đúng ID khách hàng CRM!`);
  await client.close();
}

syncLicenseCustomers().catch(err => {
  console.error('❌ Lỗi:', err);
  process.exit(1);
});
