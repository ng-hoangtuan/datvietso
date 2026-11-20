const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { MongoClient, ObjectId } = require('mongodb');
const { encryptKey } = require('../services/poolLicense');

async function main() {
    const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/datvietso?replicaSet=rs0&directConnection=true';
    const client = new MongoClient(uri);
    await client.connect();
    const db = client.db();

    console.log('--- Kiểm tra dữ liệu Pool Key & License Requests ---');

    const digitalAssetsColl = db.collection('digitalAssets');
    const licenseRequestsColl = db.collection('licenseRequests');
    const usersColl = db.collection('users');
    const crmCustomersColl = db.collection('crm_customers');

    // Tìm admin và IT
    const adminUser = await usersColl.findOne({ role: { $in: ['SUPER_ADMIN', 'ADMIN'] } });
    const itLead = await usersColl.findOne({ role: 'IT_LEAD' }) || adminUser;
    const itMember = await usersColl.findOne({ role: 'IT_MEMBER' }) || await usersColl.findOne({ department: 'IT' }) || adminUser;
    
    // Tìm hoặc tạo khách hàng CRM mẫu nếu chưa có
    let customer1 = await crmCustomersColl.findOne({ code: 'KH-001' });
    if (!customer1) {
        const ins = await crmCustomersColl.insertOne({
            code: 'KH-001',
            name: 'Tập Đoàn Công Nghệ Số Sao Mai',
            contactName: 'Nguyễn Văn Nam',
            email: 'nam.nv@saomaicorp.vn',
            phone: '0901234567',
            status: 'active',
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        customer1 = await crmCustomersColl.findOne({ _id: ins.insertedId });
    }

    let customer2 = await crmCustomersColl.findOne({ code: 'KH-002' });
    if (!customer2) {
        const ins = await crmCustomersColl.insertOne({
            code: 'KH-002',
            name: 'Công Ty CP Bất Động Sản An Gia Phát',
            contactName: 'Lê Hoàng Long',
            email: 'long.lh@angiaphat.com.vn',
            phone: '0912345678',
            status: 'active',
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        customer2 = await crmCustomersColl.findOne({ _id: ins.insertedId });
    }

    // Đảm bảo có ít nhất 2 sản phẩm phần mềm mẫu có Pool Key
    let win11 = await digitalAssetsColl.findOne({ name: /Windows 11/i });
    if (!win11) {
        const ins = await digitalAssetsColl.insertOne({
            name: 'Windows 11 Pro FPP (Bản quyền trọn đời)',
            provider: 'Microsoft',
            category: 'os',
            packagingType: 'physical_box_fpp',
            bindingTarget: 'device_hardware',
            requiresLicenseKey: true,
            totalSeats: 20,
            usedSeats: 0,
            cost: 3890000,
            currency: 'VND',
            status: 'available',
            keyPool: [],
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        win11 = await digitalAssetsColl.findOne({ _id: ins.insertedId });
    }

    let m365 = await digitalAssetsColl.findOne({ name: /Microsoft 365/i });
    if (!m365) {
        const ins = await digitalAssetsColl.insertOne({
            name: 'Microsoft 365 Business Standard (Gói 1 năm)',
            provider: 'Microsoft',
            category: 'office_suite',
            packagingType: 'cloud_subscription',
            bindingTarget: 'named_user',
            requiresLicenseKey: true,
            totalSeats: 50,
            usedSeats: 0,
            cost: 3250000,
            currency: 'VND',
            status: 'available',
            keyPool: [],
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        m365 = await digitalAssetsColl.findOne({ _id: ins.insertedId });
    }

    // Bổ sung keys nếu keyPool trống
    const masterKey = process.env.ASSET_SECRET_KEY || 'ca4553c61a4f13727b81bc62b284686012b3ca36f7fb9309ae475d322275a07e';

    if (!win11.keyPool || win11.keyPool.length === 0) {
        const rawKeys = [
            'W269N-WFGWX-YVC9B-4J6C9-T83GX',
            'VK7JG-NPHTM-C97JM-9MPGT-3V66T',
            'YNMGQ-8RYV3-4PGQ3-C8XTP-7CFBY',
            'MH37W-N47XK-V7XM9-C7227-GCQG9',
            'TR4PL-89WQZ-KL872-MMX21-2F507',
        ];
        const newPool = rawKeys.map((k, idx) => {
            const enc = encryptKey(k, masterKey);
            return {
                keyId: new ObjectId().toString(),
                label: `Lô Windows 11 Pro - Key #${idx + 1}`,
                status: idx === 0 ? 'Active' : idx === 1 ? 'Allocated' : 'Available',
                encryptedKey: enc.encryptedKey,
                iv: enc.iv,
                tag: enc.tag,
                maskedKey: enc.maskedKey,
                allocatedToMemberId: idx <= 1 ? (itMember ? itMember._id.toString() : null) : null,
                allocatedToMemberName: idx <= 1 ? (itMember ? itMember.name : null) : null,
                customerId: idx === 0 ? customer1._id.toString() : idx === 1 ? customer2._id.toString() : null,
                customerName: idx === 0 ? customer1.name : idx === 1 ? customer2.name : null,
                assignedAt: idx <= 1 ? new Date() : null,
                activatedAt: idx === 0 ? new Date() : null,
                note: `Seed data #${idx + 1}`,
            };
        });

        await digitalAssetsColl.updateOne(
            { _id: win11._id },
            { $set: { keyPool: newPool, updatedAt: new Date() } }
        );
        console.log(`Đã nạp ${newPool.length} keys vào sản phẩm ${win11.name}`);
    }

    // Đảm bảo có requests mẫu cho workflow
    const reqCount = await licenseRequestsColl.countDocuments();
    if (reqCount === 0) {
        const now = new Date();
        const demoRequests = [
            {
                code: 'REQ-2026-0001',
                requestType: 'NEW',
                scenario: 'SCENARIO_A',
                customerId: customer1._id.toString(),
                customerName: customer1.name,
                customerCode: customer1.code,
                contactPerson: customer1.contactName,
                contactPhone: customer1.phone,
                digitalAssetId: win11._id.toString(),
                licenseName: win11.name,
                packageType: win11.packagingType,
                quantity: 1,
                itLeadId: itLead ? itLead._id.toString() : null,
                itLeadName: itLead ? itLead.name : 'IT Lead',
                itMemberId: itMember ? itMember._id.toString() : null,
                itMemberName: itMember ? itMember.name : 'IT Member',
                adminId: adminUser ? adminUser._id.toString() : null,
                adminName: adminUser ? adminUser.name : 'Quản Trị Viên',
                allocatedKeyId: win11.keyPool?.[0]?.keyId || new ObjectId().toString(),
                maskedKey: win11.keyPool?.[0]?.maskedKey || 'W269N-****-T83GX',
                status: 'ACTIVE',
                statusHistory: [
                    { status: 'PENDING_ASSIGNMENT', byId: itLead?._id?.toString(), byName: itLead?.name, at: new Date(Date.now() - 3600000 * 5), note: 'Tạo yêu cầu cấp license' },
                    { status: 'ASSIGNED_MEMBER', byId: itLead?._id?.toString(), byName: itLead?.name, at: new Date(Date.now() - 3600000 * 4), note: 'Phân công cho IT Member' },
                    { status: 'KEY_ALLOCATED', byId: adminUser?._id?.toString(), byName: adminUser?.name, at: new Date(Date.now() - 3600000 * 3), note: 'Admin duyệt và cấp key từ kho' },
                    { status: 'ACTIVE', byId: itMember?._id?.toString(), byName: itMember?.name, at: new Date(Date.now() - 3600000 * 1), note: 'Đã kích hoạt thành công cho khách hàng' },
                ],
                reassignHistory: [],
                activatedAt: new Date(Date.now() - 3600000 * 1),
                createdAt: new Date(Date.now() - 3600000 * 5),
                updatedAt: new Date(Date.now() - 3600000 * 1),
            },
            {
                code: 'REQ-2026-0002',
                requestType: 'NEW',
                scenario: 'SCENARIO_B',
                customerId: customer2._id.toString(),
                customerName: customer2.name,
                customerCode: customer2.code,
                contactPerson: customer2.contactName,
                contactPhone: customer2.phone,
                digitalAssetId: win11._id.toString(),
                licenseName: win11.name,
                packageType: win11.packagingType,
                quantity: 1,
                itLeadId: null,
                itLeadName: null,
                itMemberId: itMember ? itMember._id.toString() : null,
                itMemberName: itMember ? itMember.name : 'IT Member',
                adminId: adminUser ? adminUser._id.toString() : null,
                adminName: adminUser ? adminUser.name : 'Quản Trị Viên',
                allocatedKeyId: win11.keyPool?.[1]?.keyId || new ObjectId().toString(),
                maskedKey: win11.keyPool?.[1]?.maskedKey || 'VK7JG-****-3V66T',
                status: 'KEY_ALLOCATED',
                statusHistory: [
                    { status: 'KEY_ALLOCATED', byId: adminUser?._id?.toString(), byName: adminUser?.name, at: new Date(Date.now() - 3600000 * 2), note: 'Admin cấp phát trực tiếp (Kịch bản B)' },
                ],
                reassignHistory: [],
                createdAt: new Date(Date.now() - 3600000 * 2),
                updatedAt: new Date(Date.now() - 3600000 * 2),
            },
            {
                code: 'REQ-2026-0003',
                requestType: 'NEW',
                scenario: 'SCENARIO_A',
                customerId: customer1._id.toString(),
                customerName: customer1.name,
                customerCode: customer1.code,
                contactPerson: customer1.contactName,
                contactPhone: customer1.phone,
                digitalAssetId: m365._id.toString(),
                licenseName: m365.name,
                packageType: m365.packagingType,
                quantity: 1,
                itLeadId: itLead ? itLead._id.toString() : null,
                itLeadName: itLead ? itLead.name : 'IT Lead',
                itMemberId: itMember ? itMember._id.toString() : null,
                itMemberName: itMember ? itMember.name : 'IT Member',
                status: 'ASSIGNED_MEMBER',
                statusHistory: [
                    { status: 'PENDING_ASSIGNMENT', byId: itLead?._id?.toString(), byName: itLead?.name, at: new Date(Date.now() - 3600000 * 1), note: 'Khách yêu cầu thêm gói M365' },
                    { status: 'ASSIGNED_MEMBER', byId: itLead?._id?.toString(), byName: itLead?.name, at: new Date(), note: 'IT Lead đã phân công, chờ Admin xuất key' },
                ],
                reassignHistory: [],
                createdAt: new Date(Date.now() - 3600000 * 1),
                updatedAt: new Date(),
            },
            {
                code: 'REQ-2026-0004',
                requestType: 'NEW',
                scenario: 'SCENARIO_A',
                customerId: customer2._id.toString(),
                customerName: customer2.name,
                customerCode: customer2.code,
                contactPerson: customer2.contactName,
                contactPhone: customer2.phone,
                digitalAssetId: m365._id.toString(),
                licenseName: m365.name,
                packageType: m365.packagingType,
                quantity: 1,
                status: 'PENDING_ASSIGNMENT',
                statusHistory: [
                    { status: 'PENDING_ASSIGNMENT', at: new Date(), note: 'Yêu cầu mới tạo, chờ IT Lead phân công' },
                ],
                reassignHistory: [],
                createdAt: new Date(),
                updatedAt: new Date(),
            }
        ];

        await licenseRequestsColl.insertMany(demoRequests);
        console.log(`Đã tạo ${demoRequests.length} license requests mẫu`);
    }

    console.log('Seed dữ liệu hoàn tất!');
    await client.close();
}

main().catch(console.error);
