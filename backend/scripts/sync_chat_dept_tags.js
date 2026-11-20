const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { MongoClient, ObjectId } = require('mongodb');
const { syncSchema } = require('../db/schema');

async function main() {
    const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/datvietso?replicaSet=rs0&directConnection=true';
    const client = new MongoClient(uri);
    await client.connect();
    console.log('Connected to MongoDB');
    const db = client.db();

    // 0. Update schema validators in MongoDB
    console.log('Syncing MongoDB schema...');
    await syncSchema(db, { verbose: false });
    console.log('MongoDB schema synced!');

    // 1. Sync departmentTags (Có cả IT và TECH)
    const deptTagsColl = db.collection('departmentTags');
    const tagsToEnsure = [
        { code: 'IT', name: 'Bộ Phận Kỹ Thuật (IT)', color: '#28C76F', description: 'Kỹ Thuật, CNTT, Phần Mềm & License' },
        { code: 'BGD', name: 'Ban Giám Đốc', color: '#7367F0', description: 'Ban Lãnh Đạo & Điều Hành' },
        { code: 'TECH', name: 'Khối Kỹ Thuật', color: '#28C76F', description: 'Kỹ Thuật, CNTT & Phần Mềm' },
        { code: 'SALES', name: 'Khối Kinh Doanh', color: '#FF9F43', description: 'Kinh Doanh & Chăm Sóc Khách Hàng' },
        { code: 'HR', name: 'Khối Nhân Sự', color: '#EA5455', description: 'Hành Chính & Nhân Sự' },
        { code: 'LEAD', name: 'Ban Quản Lý', color: '#00CFE8', description: 'Cấp Quản Lý & Trưởng Bộ Phận' },
    ];

    const now = new Date();
    for (const t of tagsToEnsure) {
        await deptTagsColl.updateOne(
            { code: t.code },
            { $set: { ...t, updatedAt: now }, $setOnInsert: { createdAt: now } },
            { upsert: true }
        );
    }
    console.log('Ensured departmentTags (including IT)');

    // 2. Sync internal users (tuan.dev có role IT / IT_LEAD và tag IT)
    const usersColl = db.collection('users');
    await usersColl.updateOne(
        { username: 'admin' },
        { $set: { role: 'SUPER_ADMIN', userType: 'INTERNAL', tags: ['BGD', 'LEAD'] } }
    );
    await usersColl.updateOne(
        { username: 'tuan.dev' },
        { $set: { role: 'IT_LEAD', userType: 'INTERNAL', tags: ['IT'] } }
    );
    await usersColl.updateOne(
        { username: 'hoa.sales' },
        { $set: { role: 'EMPLOYEE', userType: 'INTERNAL', tags: ['SALES'] } }
    );
    await usersColl.updateOne(
        { username: 'lan.hr' },
        { $set: { role: 'HR_MANAGER', userType: 'INTERNAL', tags: ['HR', 'LEAD'] } }
    );
    console.log('Updated tags and role for tuan.dev (IT_LEAD, tag IT) and other users');

    // 3. Ensure Customer User exists
    let customerUser = await usersColl.findOne({ username: 'kh.saomai' });
    if (!customerUser) {
        const ins = await usersColl.insertOne({
            username: 'kh.saomai',
            email: 'contact@saomai.vn',
            passwordHash: '$2a$10$abcdefghijklmnopqrstuv',
            fullName: 'Nguyễn Văn Nam (Sao Mai)',
            phone: '0988776655',
            avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=CustomerSaoMai',
            role: 'CUSTOMER',
            userType: 'CUSTOMER',
            tags: [],
            status: 'ACTIVE',
            lastLoginAt: null,
            employee: null,
            createdAt: now,
            updatedAt: now,
        });
        customerUser = await usersColl.findOne({ _id: ins.insertedId });
        console.log('Created customer user kh.saomai');
    }

    const admin = await usersColl.findOne({ username: 'admin' });
    const tuan = await usersColl.findOne({ username: 'tuan.dev' });
    const hoa = await usersColl.findOne({ username: 'hoa.sales' });
    const lan = await usersColl.findOne({ username: 'lan.hr' });

    // 4. Update / Sync Conversations
    const convColl = db.collection('conversations');
    const msgColl = db.collection('messages');

    // 4.1 Update General Company Channel
    const companyConv = await convColl.findOne({
        $or: [{ name: /Đất Việt Số/i }, { type: 'group', channelType: 'general' }]
    });
    if (companyConv) {
        // Exclude customer from general channel
        const internalMembers = [
            { userId: String(admin._id), userName: admin.fullName, avatar: admin.avatar, role: 'owner', joinedAt: companyConv.createdAt, lastReadAt: now },
            { userId: String(tuan._id), userName: tuan.fullName, avatar: tuan.avatar, role: 'admin', joinedAt: companyConv.createdAt, lastReadAt: now },
            { userId: String(hoa._id), userName: hoa.fullName, avatar: hoa.avatar, role: 'member', joinedAt: companyConv.createdAt, lastReadAt: now },
            { userId: String(lan._id), userName: lan.fullName, avatar: lan.avatar, role: 'member', joinedAt: companyConv.createdAt, lastReadAt: now },
        ];
        await convColl.updateOne(
            { _id: companyConv._id },
            {
                $set: {
                    name: 'Đất Việt Số - Toàn Công Ty',
                    channelType: 'general',
                    departmentTag: null,
                    historyPolicy: 'ALL',
                    members: internalMembers,
                }
            }
        );
        console.log('Updated general channel Đất Việt Số - Toàn Công Ty');
    }

    // 4.2 Ensure Department Channels exist
    await convColl.updateMany(
        { channelType: 'department', departmentTag: 'TECH' },
        { $set: { departmentTag: 'IT', name: 'Kênh Kỹ Thuật (IT)' } }
    );

    const deptChannelDefs = [
        {
            tag: 'IT',
            name: 'Kênh Kỹ Thuật (IT)',
            members: [tuan],
            avatar: 'https://api.dicebear.com/7.x/identicon/svg?seed=IT',
        },
        {
            tag: 'SALES',
            name: 'Kênh Kinh Doanh & CRM',
            members: [hoa],
            avatar: 'https://api.dicebear.com/7.x/identicon/svg?seed=SALES',
        },
        {
            tag: 'HR',
            name: 'Kênh Hành Chính & Nhân Sự',
            members: [lan],
            avatar: 'https://api.dicebear.com/7.x/identicon/svg?seed=HR',
        },
        {
            tag: 'LEAD',
            name: 'Kênh Ban Quản Lý & Điều Hành',
            members: [lan],
            avatar: 'https://api.dicebear.com/7.x/identicon/svg?seed=LEAD',
        },
    ];

    for (const def of deptChannelDefs) {
        let channel = await convColl.findOne({ channelType: 'department', departmentTag: def.tag });
        
        // Admin luôn có toàn quyền và có mặt trong mọi kênh phòng ban
        const allMembers = [...def.members];
        if (!allMembers.some(u => String(u._id) === String(admin._id))) {
            allMembers.push(admin);
        }

        const memberDocs = allMembers.map((u) => ({
            userId: String(u._id),
            userName: u.fullName,
            avatar: u.avatar || null,
            role: String(u._id) === String(admin._id) ? 'admin' : (String(u._id) === String(def.members[0]._id) ? 'owner' : 'member'),
            joinedAt: now,
            lastReadAt: now,
        }));

        if (!channel) {
            const cid = new ObjectId();
            const sysMsg = {
                _id: new ObjectId(),
                conversationId: cid,
                sender: { id: 'system', name: 'Hệ thống', avatar: null },
                type: 'system',
                content: `Kênh phòng ban [${def.tag}] đã được khởi tạo. Nhân sự có nhãn tương ứng sẽ tự động tham gia.`,
                reactions: [],
                mentions: [],
                deletedAt: null,
                createdAt: now,
            };
            await msgColl.insertOne(sysMsg);

            await convColl.insertOne({
                _id: cid,
                type: 'group',
                channelType: 'department',
                departmentTag: def.tag,
                historyPolicy: 'ALL',
                customerId: null,
                name: def.name,
                avatar: def.avatar,
                pinnedBy: [],
                createdBy: String(def.members[0]._id),
                members: memberDocs,
                lastMessage: {
                    id: String(sysMsg._id),
                    content: sysMsg.content,
                    type: 'system',
                    senderId: 'system',
                    senderName: 'Hệ thống',
                    time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    createdAt: now,
                },
                createdAt: now,
                updatedAt: now,
            });
            console.log(`Created department channel: ${def.name}`);
        } else {
            await convColl.updateOne(
                { _id: channel._id },
                {
                    $set: {
                        name: def.name,
                        channelType: 'department',
                        departmentTag: def.tag,
                        historyPolicy: channel.historyPolicy || 'ALL',
                        members: memberDocs,
                    }
                }
            );
            console.log(`Updated department channel: ${def.name}`);
        }
    }

    // 4.3 Ensure Customer Support Channel exists
    const customerRecord = await db.collection('crmCustomers').findOne({ code: 'KH-001' });
    const cId = customerRecord ? customerRecord._id : new ObjectId();
    const supportMembers = [
        { userId: String(admin._id), userName: admin.fullName, avatar: admin.avatar, role: 'owner', joinedAt: now, lastReadAt: now },
        { userId: String(hoa._id), userName: hoa.fullName, avatar: hoa.avatar, role: 'admin', joinedAt: now, lastReadAt: now },
        { userId: String(customerUser._id), userName: customerUser.fullName, avatar: customerUser.avatar, role: 'member', joinedAt: now, lastReadAt: now },
    ];
    let supportChannel = await convColl.findOne({ channelType: 'customer_support' });
    if (!supportChannel) {
        const cid = new ObjectId();
        const sysMsg = {
            _id: new ObjectId(),
            conversationId: cid,
            sender: { id: 'system', name: 'Hệ thống', avatar: null },
            type: 'system',
            content: 'Kênh hỗ trợ kỹ thuật khách hàng Sao Mai Corp đã được thiết lập.',
            reactions: [],
            mentions: [],
            deletedAt: null,
            createdAt: now,
        };
        await msgColl.insertOne(sysMsg);

        await convColl.insertOne({
            _id: cid,
            type: 'group',
            channelType: 'customer_support',
            customerId: cId,
            departmentTag: null,
            historyPolicy: 'ALL',
            name: 'Hỗ Trợ KH - Sao Mai Corp',
            avatar: 'https://api.dicebear.com/7.x/identicon/svg?seed=CustomerSupportSaoMai',
            pinnedBy: [],
            createdBy: String(admin._id),
            members: supportMembers,
            lastMessage: {
                id: String(sysMsg._id),
                content: sysMsg.content,
                type: 'system',
                senderId: 'system',
                senderName: 'Hệ thống',
                time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                createdAt: now,
            },
            createdAt: now,
            updatedAt: now,
        });
        console.log('Created customer support channel: Hỗ Trợ KH - Sao Mai Corp');
    } else {
        await convColl.updateOne(
            { _id: supportChannel._id },
            { $set: { members: supportMembers } }
        );
        console.log('Updated customer support channel members: Hỗ Trợ KH - Sao Mai Corp');
    }

    // 4.4 Set default channelType for existing direct/group chats
    await convColl.updateMany(
        { type: 'direct', channelType: { $exists: false } },
        { $set: { channelType: 'direct', historyPolicy: 'ALL' } }
    );
    await convColl.updateMany(
        { type: 'group', channelType: { $exists: false } },
        { $set: { channelType: 'group', historyPolicy: 'ALL' } }
    );

    console.log('Sync completed successfully!');
    await client.close();
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
