const express = require('express');
const { ObjectId } = require('mongodb');
const { getClient } = require('../db/mongo');
const { checkUserPermission } = require('../services/permission');
const {
    chatService,
    toApiMessage,
    toSocketMessage,
    emitToConversation,
    lastMessageSnapshot,
    buildSystemMessage,
    toId,
    hhmm,
    REACTIONS,
} = require('../services/chat');

/**
 * REST API cho hệ chat trên MongoDB. Logic dùng chung với socket nằm ở
 * `services/chat.js` — route chỉ còn kiểm tra quyền, dựng response và phát event.
 *
 * `userId` và `sender.id` là hex của `users._id` ở dạng CHUỖI — bảng gốc dùng
 * VARCHAR(100) nên giữ nguyên quy ước đó. Chỉ `_id` của conversation và message
 * mới là ObjectId. Đừng `new ObjectId()` lên userId.
 *
 * BẢNG QUYỀN (Task 1.4 trong kế hoạch):
 *
 *   Hành động                        | owner | admin | member
 *   ---------------------------------|-------|-------|-------
 *   Gửi / xóa tin nhắn CỦA MÌNH      |  x    |  x    |  x
 *   Chia sẻ file / media / vị trí    |  x    |  x    |  x
 *   Thêm thành viên mới              |  x    |  x    |   -
 *   Đổi tên nhóm / ảnh đại diện      |  x    |  x    |   -
 *   Bổ nhiệm / miễn nhiệm admin      |  x    |   -   |   -
 *   Nhường quyền owner               |  x    |   -   |   -
 *   Xóa thành viên khỏi nhóm         |  x    |   -   |   -
 *   Xóa cả nhóm                      |  x    |   -   |   -
 *
 * BẤT BIẾN: `conversation.lastMessage` luôn là tin **chưa xóa** mới nhất, hoặc
 * null nếu không còn tin nào. Danh sách cuộc trò chuyện dựa hoàn toàn vào nó thay
 * vì đi đếm collection messages như bản MySQL.
 */
module.exports = function (db, io) {
    const router = express.Router();
    const chat = chatService(db);
    const { conversations, messages } = chat;
    const users = db.collection('users');

    const badId = (res) => res.status(400).json({ error: 'conversationId không hợp lệ' });
    const notFound = (res) => res.status(404).json({ error: 'Không tìm thấy cuộc trò chuyện' });

    /** Số tin tối đa trả về mỗi lần tải lịch sử. Chặn client xin cả chục nghìn tin. */
    const PAGE_SIZE = 50;
    const MAX_PAGE_SIZE = 200;

    /**
     * Kiểm tra quyền cho một hành động trong phòng.
     * Trả về `{ conv, me }` nếu đạt, hoặc đã tự `res.status(...)` và trả null.
     *
     * @param {string[]} allowedRoles vai trò được phép; [] = chỉ cần là thành viên
     */
    async function requireRole(res, conversationId, requesterUserId, allowedRoles, actionLabel) {
        if (!requesterUserId) {
            res.status(400).json({ error: 'Thiếu requesterUserId' });
            return null;
        }

        const { conv, me } = await chat.getMembership(conversationId, requesterUserId);
        if (!conv) {
            notFound(res);
            return null;
        }

        // Admin có toàn quyền quản trị trên mọi phòng ban / nhóm
        let isSysAdmin = false;
        if (ObjectId.isValid(requesterUserId)) {
            const u = await users.findOne({ _id: new ObjectId(requesterUserId) });
            if (u && ['SUPER_ADMIN', 'ADMIN'].includes(u.role)) {
                isSysAdmin = true;
            }
        }
        if (isSysAdmin) {
            return { conv, me: me || { userId: String(requesterUserId), userName: 'Quản trị viên', role: 'admin' } };
        }

        if (!me) {
            res.status(403).json({ error: 'Bạn không phải thành viên của cuộc trò chuyện này!' });
            return null;
        }
        if (allowedRoles.length > 0 && !allowedRoles.includes(me.role)) {
            res.status(403).json({ error: actionLabel });
            return null;
        }

        return { conv, me };
    }

    /**
     * Ghi tin hệ thống rồi phát realtime. Mọi thay đổi cấu trúc nhóm đều đi qua
     * đây, nên nhóm luôn có vết trong lịch sử chat.
     *
     * Bản cũ để FRONTEND gọi sendMessage() sau mỗi hành động quản trị, nên dòng
     * "A đã thêm B vào nhóm" hiện ra như tin nhắn thường của chính A (bong bóng
     * tím, có nút xóa), và ai tắt tab trước khi API xong thì không có dòng nào.
     */
    async function systemEvent(conversationId, members, content) {
        const doc = await chat.appendSystemMessage(conversationId, content);
        emitToConversation(io, conversationId, members, 'receive_message', toSocketMessage(doc));

        return doc;
    }

    // -----------------------------------------------------------------------
    // 1. GET /api/chat/conversations?userId=... — danh sách cuộc trò chuyện
    //
    // Bản MySQL cần 1 + 2N query (1 câu JOIN, rồi mỗi conversation thêm 1 câu lấy
    // tin cuối + 1 câu lấy thành viên). Ở đây members đã embed và lastMessage là
    // snapshot, nên còn HAI query: một lấy phòng, một đếm chưa đọc cho tất cả phòng.
    // -----------------------------------------------------------------------
    /**
     * Tập phòng mà người này được xem, theo đúng quy tắc phân loại kênh.
     *
     * Tách khỏi GET /conversations vì nút "Đọc hết" cũng phải dựa trên CÙNG
     * tập phòng đó. Trước đây read-all chỉ dời mốc trong members[], nên quản
     * trị viên — người xem được kênh hỗ trợ khách hàng mà không nằm trong
     * members — bấm đọc hết mà badge vẫn giữ nguyên số cũ.
     */
    async function resolveVisibility(uid) {
        // Kiểm tra phân loại người dùng và vai trò (Docs/chat.md, permission.md)
        let isCustomer = false;
        let isAdmin = false;
        let isIT = false;
        let userTags = [];

        let uDoc = null;
        if (ObjectId.isValid(uid)) {
            uDoc = await users.findOne({ _id: new ObjectId(uid) });
            if (uDoc) {
                const role = (uDoc.role || '').toUpperCase();
                const userType = uDoc.userType || (role === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL');
                isCustomer = userType === 'CUSTOMER' || role === 'CUSTOMER';
                isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(role);
                userTags = (uDoc.tags || []).map((t) => t.toUpperCase());
                isIT = ['IT', 'IT_LEAD', 'IT_MEMBER'].includes(role) || userTags.includes('IT') || userTags.includes('TECH');
            }
        }

        // Quy tắc lọc kênh:
        // 1. Admin: TOÀN QUYỀN xem tất cả phòng ban và kênh chung (yêu cầu của người dùng)
        // 2. User có role IT: CHỈ XEM ĐƯỢC nhóm chat có tag là IT (hoặc TECH)
        // 3. Khách hàng (CUSTOMER): Cách ly hoàn toàn khỏi kênh nội bộ
        // 4. Nhân sự khác: Xem các kênh phòng ban có tag thuộc danh sách tags của họ
        let filterQuery;
        if (isAdmin) {
            // Tự động đảm bảo Admin luôn có mặt trong members của mọi kênh phòng ban
            await conversations.updateMany(
                {
                    channelType: { $in: ['department', 'general'] },
                    'members.userId': { $ne: uid },
                },
                {
                    $push: {
                        members: {
                            userId: uid,
                            userName: uDoc?.fullName || 'Quản trị viên',
                            avatar: uDoc?.avatar || null,
                            role: 'admin',
                            joinedAt: new Date(),
                            lastReadAt: new Date(),
                        },
                    },
                }
            );

            filterQuery = {
                $or: [
                    { channelType: 'department' },
                    { channelType: 'general' },
                    { channelType: 'customer_support' },
                    {
                        'members.userId': uid,
                        $or: [
                            { type: 'group' },
                            { createdBy: uid },
                            { lastMessage: { $ne: null } },
                        ],
                    },
                ],
            };
        } else if (isCustomer) {
            filterQuery = {
                'members.userId': uid,
                channelType: { $in: ['customer_support', 'direct'] },
                $or: [
                    { channelType: 'customer_support' },
                    { createdBy: uid },
                    { lastMessage: { $ne: null } },
                ],
            };
        } else if (isIT) {
            // User có role IT xem được các kênh phòng ban có tag thuộc tags của họ (hoặc IT/TECH) hoặc kênh họ là thành viên
            const itTags = [...new Set([...userTags, 'IT', 'TECH', 'it', 'tech'])];
            filterQuery = {
                'members.userId': uid,
                $or: [
                    { channelType: 'general' },
                    {
                        channelType: 'department',
                        $or: [
                            { departmentTag: { $in: itTags } },
                            { 'members.userId': uid },
                        ],
                    },
                    { channelType: 'group' },
                    {
                        type: 'direct',
                        $or: [
                            { createdBy: uid },
                            { lastMessage: { $ne: null } },
                        ],
                    },
                ],
            };
        } else {
            filterQuery = {
                'members.userId': uid,
                $or: [
                    { channelType: 'general' },
                    {
                        channelType: 'department',
                        $or: [
                            { departmentTag: { $in: userTags } },
                            { 'members.userId': uid },
                        ],
                    },
                    { channelType: 'customer_support' },
                    { channelType: 'group' },
                    {
                        type: 'direct',
                        $or: [
                            { createdBy: uid },
                            { lastMessage: { $ne: null } },
                        ],
                    },
                ],
            };
        }

        return { filterQuery, uDoc, isAdmin, isCustomer, isIT, userTags };
    }

    /**
     * Đánh dấu đã đọc một phòng mà người này XEM ĐƯỢC nhưng không có bản ghi
     * trong members[] — quản trị viên với kênh hỗ trợ khách hàng là trường hợp
     * điển hình. Ở đó không có members[].lastReadAt nào để dời, nên trước đây
     * mở phòng xong badge vẫn quay lại số cũ sau khi tải lại trang.
     *
     * Mốc ghi vào users.chatReadMarks[<convId>] thay vì tự thêm mình vào
     * members[], để không âm thầm sửa thành phần nhóm.
     *
     * @returns {Promise<boolean>} true nếu đã ghi được mốc
     */
    async function markReadOutsideMembers(uid, cid, readAt) {
        if (!ObjectId.isValid(String(uid))) return false;

        const { filterQuery } = await resolveVisibility(String(uid));
        const seen = await conversations.countDocuments({ $and: [{ _id: cid }, filterQuery] }, { limit: 1 });
        if (!seen) return false;

        await users.updateOne(
            { _id: new ObjectId(String(uid)) },
            { $set: { [`chatReadMarks.${String(cid)}`]: readAt } },
        );

        return true;
    }

    router.get('/conversations', async (req, res) => {
        try {
            const { userId } = req.query;
            if (!userId) return res.status(400).json({ error: 'Missing userId parameter' });

            const uid = String(userId);

            const { filterQuery, isAdmin, uDoc } = await resolveVisibility(uid);

            // Mốc đã đọc có thể đến từ ba nguồn, lấy cái MUỘN NHẤT:
            //   members[].lastReadAt   phòng mình là thành viên
            //   users.chatReadAllAt    nút "Đọc hết"
            //   users.chatReadMarks[]  phòng mình xem được mà không là thành viên
            // Hai nguồn sau cần có vì tập phòng xem được rộng hơn tập phòng có
            // bản ghi thành viên (quản trị viên với kênh hỗ trợ khách hàng).
            const readAllAt = (uDoc && uDoc.chatReadAllAt) || null;
            const readMarks = (uDoc && uDoc.chatReadMarks) || {};
            const effectiveMark = (me, convId) => {
                const xs = [me && me.lastReadAt, readAllAt, readMarks[String(convId)]]
                    .filter(Boolean)
                    .map((d) => new Date(d).getTime())
                    .filter((t) => Number.isFinite(t));

                return xs.length ? new Date(Math.max(...xs)) : null;
            };
            const docs = await conversations
                .find(filterQuery)
                .sort({ updatedAt: -1 })
                .toArray();

            // Populate tags cho members
            const allMemberUids = new Set();
            for (const doc of docs) {
                for (const m of doc.members || []) {
                    if (m.userId) allMemberUids.add(m.userId);
                }
            }
            const memberOids = [...allMemberUids].filter(id => ObjectId.isValid(id)).map(id => new ObjectId(id));
            const memberUsers = await users.find({ _id: { $in: memberOids } }, { projection: { tags: 1 } }).toArray();
            const userTagMap = {};
            for (const u of memberUsers) {
                userTagMap[String(u._id)] = u.tags || [];
            }

            // Badge chưa đọc / có người nhắc tên (Task 1.2 + 4.1): một aggregate cho
            // toàn bộ phòng, thay vì N câu đếm.
            const marks = docs.map((c) => {
                const me = c.members.find((m) => m.userId === uid);

                return { _id: c._id, lastReadAt: effectiveMark(me, c._id) };
            });
            const counts = await chat.countUnread(marks, uid);

            const result = docs.map((conv) => {
                const me = conv.members.find((m) => m.userId === uid);
                const count = counts.get(String(conv._id)) || { unread: 0, mentions: 0 };

                let name = conv.name;
                let avatar = conv.avatar;
                let partnerId = null;
                if (conv.type === 'direct') {
                    // Chat 1-1: hiển thị tên và avatar của người đối diện
                    const partner = conv.members.find((m) => m.userId !== uid);
                    if (partner) {
                        name = partner.userName || name;
                        avatar = partner.avatar || avatar;
                        partnerId = partner.userId;
                    }
                }

                const lm = conv.lastMessage;

                return {
                    id: String(conv._id),
                    type: conv.type,
                    channelType: conv.channelType || (conv.type === 'direct' ? 'direct' : 'group'),
                    departmentTag: conv.departmentTag || null,
                    historyPolicy: conv.historyPolicy || 'ALL',
                    customerId: conv.customerId ? String(conv.customerId) : null,
                    name,
                    avatar,
                    isGroup: conv.type === 'group',
                    isPinned: (conv.pinnedBy || []).includes(uid),
                    myRole: me ? me.role : (isAdmin ? 'admin' : null),
                    partnerId,
                    createdBy: conv.createdBy || null,
                    unreadCount: count.unread,
                    mentionCount: count.mentions,
                    lastReadAt: effectiveMark(me, conv._id),
                    members: conv.members.map((m) => ({
                        userId: m.userId,
                        name: m.userName,
                        avatar: m.avatar,
                        role: m.role,
                        tags: userTagMap[m.userId] || [],
                        joinedAt: m.joinedAt || null,
                    })),
                    lastMessage: lm
                        ? {
                            id: String(lm.id),
                            content: lm.content,
                            type: lm.type,
                            senderId: lm.senderId,
                            senderName: lm.senderName,
                            time: hhmm(lm.createdAt),
                            createdAt: lm.createdAt,
                        }
                        : null,
                    updatedAt: lm ? lm.createdAt : conv.updatedAt,
                };
            });

            res.json(result);
        } catch (err) {
            console.error('Error fetching conversations:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 2. GET /api/chat/messages/:conversationId?limit=50&before=<messageId>&userId=<userId>
    //
    // Hỗ trợ chính sách xem lịch sử (historyPolicy: 'ALL' | 'FROM_JOINED' - Docs/chat.md 3.3).
    // Nếu chính sách là 'FROM_JOINED', nhân sự mới chỉ xem được tin nhắn từ khi họ tham gia.
    // -----------------------------------------------------------------------
    router.get('/messages/:conversationId', async (req, res) => {
        try {
            const cid = toId(req.params.conversationId);
            if (!cid) return badId(res);

            const conv = await conversations.findOne({ _id: cid });
            if (!conv) return notFound(res);

            const uid = req.query.userId ? String(req.query.userId) : null;
            const me = uid ? (conv.members || []).find((m) => m.userId === uid) : null;

            // Kiểm tra phân quyền truy cập
            let isSysAdmin = false;
            let isUserIT = false;
            if (uid && ObjectId.isValid(uid)) {
                const u = await users.findOne({ _id: new ObjectId(uid) }, { projection: { role: 1, tags: 1 } });
                if (u) {
                    const role = (u.role || '').toUpperCase();
                    const tags = (u.tags || []).map((t) => t.toUpperCase());
                    isSysAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(role);
                    isUserIT = ['IT', 'IT_LEAD', 'IT_MEMBER'].includes(role) || tags.includes('IT') || tags.includes('TECH');
                }
            }

            // IT không được xem kênh chăm sóc khách hàng
            if (conv.channelType === 'customer_support' && isUserIT && !isSysAdmin) {
                return res.status(403).json({ error: 'Nhân sự IT không có quyền truy cập kênh Chăm sóc khách hàng!' });
            }

            if (!me && !isSysAdmin && conv.channelType !== 'general') {
                return res.status(403).json({ error: 'Bạn không phải thành viên của cuộc trò chuyện này!' });
            }

            const limit = Math.min(
                Math.max(parseInt(req.query.limit, 10) || PAGE_SIZE, 1),
                MAX_PAGE_SIZE,
            );
            const before = toId(req.query.before);

            const filter = { conversationId: cid };

            // Áp dụng chính sách lịch sử tin nhắn FROM_JOINED (Docs/chat.md mục 3.3)
            if (conv.historyPolicy === 'FROM_JOINED' && me && me.joinedAt) {
                filter.createdAt = { $gte: new Date(me.joinedAt) };
            }

            if (before) filter._id = { $lt: before };

            // Lấy thừa 1 tin để biết còn tin cũ hơn hay không, khỏi cần countDocuments
            const batch = await messages
                .find(filter)
                .sort({ createdAt: -1, _id: -1 })
                .limit(limit + 1)
                .toArray();

            const hasMore = batch.length > limit;
            const page = hasMore ? batch.slice(0, limit) : batch;
            page.reverse(); // trả về cũ -> mới để ChatLog render trực tiếp

            res.json({
                messages: page.map(toApiMessage),
                hasMore,
                // Con trỏ cho lần tải tiếp: _id của tin cũ nhất vừa trả
                oldestId: page.length > 0 ? String(page[0]._id) : null,
            });
        } catch (err) {
            console.error('Error fetching messages:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 3. POST /api/chat/groups — khởi tạo nhóm chat (tối thiểu 3 thành viên)
    // -----------------------------------------------------------------------
    router.post('/groups', async (req, res) => {
        const { name, avatar, members, createdBy, channelType, departmentTag } = req.body;

        // Ràng buộc tối thiểu 3 thành viên theo Task 1.3
        if (!members || members.length < 3) {
            return res.status(400).json({ error: 'Nhóm chat phải có tối thiểu 3 thành viên!' });
        }
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Tên nhóm không được để trống!' });
        }
        if (!createdBy || !createdBy.userId) {
            return res.status(400).json({ error: 'Thiếu thông tin người tạo nhóm!' });
        }

        // Tên thành viên là bắt buộc.
        //
        // Bên dưới map `userName: m.name` rồi ghi thẳng. $jsonSchema của
        // collection conversations đòi userName là chuỗi, nên một phần tử thiếu
        // `name` bị validator chặn ở tầng database và nổi lên thành HTTP 500
        // {"error":"Document failed validation"} — lỗi nhập liệu mà giao diện
        // không biết phần tử nào sai (kiểm thử 05.3).
        const namelessAt = members.findIndex((m) => !m || !String(m.name || '').trim());
        if (namelessAt !== -1) {
            return res.status(400).json({
                error: `Thành viên thứ ${namelessAt + 1} thiếu tên (members[].name là bắt buộc)`,
                field: `members[${namelessAt}].name`,
            });
        }
        if (!String(createdBy.name || '').trim()) {
            return res.status(400).json({
                error: 'Thiếu tên người tạo nhóm (createdBy.name là bắt buộc)',
                field: 'createdBy.name',
            });
        }

        // Loại trùng userId trước khi ghi: unique index không ép được bên trong
        // array embed (MONGODB.md mục 5), và 3 thành viên trùng nhau không phải nhóm.
        const seen = new Set();
        const uniqueMembers = members.filter((m) => {
            const key = String(m.userId);
            if (!m.userId || seen.has(key)) return false;
            seen.add(key);

            return true;
        });
        if (uniqueMembers.length < 3) {
            return res.status(400).json({ error: 'Nhóm chat phải có tối thiểu 3 thành viên khác nhau!' });
        }

        const session = getClient().startSession();
        try {
            const now = new Date();
            const conversationId = new ObjectId();
            const ownerId = String(createdBy.userId);

            const systemContent =
                `${createdBy.name} đã tạo nhóm "${name.trim()}" với ${uniqueMembers.length} thành viên.`;
            const systemMessage = buildSystemMessage(conversationId, systemContent, now);

            const memberDocs = uniqueMembers.map((m) => ({
                userId: String(m.userId),
                userName: m.name,
                avatar: m.avatar || null,
                role: String(m.userId) === ownerId ? 'owner' : (m.role === 'admin' ? 'admin' : 'member'),
                joinedAt: now,
                // Người tạo coi như đã đọc tin hệ thống của chính mình
                lastReadAt: String(m.userId) === ownerId ? now : null,
            }));

            const finalChannelType = ['general', 'department', 'group'].includes(channelType)
                ? channelType
                : 'group';
            const finalDeptTag = finalChannelType === 'department' && departmentTag
                ? String(departmentTag).trim().toUpperCase()
                : null;

            // Nếu tạo kênh phòng ban có tag, đảm bảo người tạo có tag đó trong profile
            if (finalDeptTag && ownerId && ObjectId.isValid(ownerId)) {
                await users.updateOne(
                    { _id: new ObjectId(ownerId) },
                    { $addToSet: { tags: finalDeptTag } }
                );
            }

            // Tự động thêm toàn bộ nhân viên có nhãn tương ứng vào kênh phòng ban
            if (finalDeptTag) {
                const taggedUsers = await users.find({ tags: finalDeptTag }).toArray();
                for (const tu of taggedUsers) {
                    const tuId = String(tu._id);
                    if (!memberDocs.some((m) => m.userId === tuId)) {
                        memberDocs.push({
                            userId: tuId,
                            userName: tu.fullName,
                            avatar: tu.avatar || null,
                            role: 'member',
                            joinedAt: now,
                            lastReadAt: null,
                        });
                    }
                }
            }

            // Nếu là kênh toàn công ty, tự động thêm toàn bộ nhân viên nội bộ
            if (finalChannelType === 'general') {
                const allInternal = await users.find({
                    userType: { $ne: 'CUSTOMER' },
                    role: { $ne: 'CUSTOMER' },
                }).toArray();
                for (const iu of allInternal) {
                    const iuId = String(iu._id);
                    if (!memberDocs.some((m) => m.userId === iuId)) {
                        memberDocs.push({
                            userId: iuId,
                            userName: iu.fullName,
                            avatar: iu.avatar || null,
                            role: 'member',
                            joinedAt: now,
                            lastReadAt: null,
                        });
                    }
                }
            }

            // Hai collection nên dùng transaction cho nguyên tử (cần replica set)
            await session.withTransaction(async () => {
                await conversations.insertOne(
                    {
                        _id: conversationId,
                        type: 'group',
                        channelType: finalChannelType,
                        departmentTag: finalDeptTag,
                        historyPolicy: 'ALL',
                        name: name.trim(),
                        avatar: avatar || 'https://cdn.vuetifyjs.com/images/logos/vuetify-logo-300.png',
                        pinnedBy: [],
                        createdBy: ownerId,
                        members: memberDocs,
                        lastMessage: lastMessageSnapshot(systemMessage),
                        createdAt: now,
                        updatedAt: now,
                    },
                    { session },
                );
                await messages.insertOne(systemMessage, { session });
            });

            // Chỉ báo cho người trong nhóm, không `io.emit` ra toàn hệ thống như bản cũ
            for (const m of memberDocs) {
                io.to(`user_${m.userId}`).emit('group_created', {
                    conversationId: String(conversationId),
                    name: name.trim(),
                });
            }

            res.status(201).json({
                conversationId: String(conversationId),
                message: 'Tạo nhóm thành công',
            });
        } catch (err) {
            console.error('Error creating group:', err);
            res.status(500).json({ error: err.message });
        } finally {
            await session.endSession();
        }
    });

    // -----------------------------------------------------------------------
    // 4. PUT /api/chat/groups/:id — đổi tên nhóm / ảnh đại diện (owner + admin)
    //    Task 1.4 có dòng "Đổi tên nhóm / Ảnh đại diện" nhưng bản cũ không có
    //    endpoint nào cho việc này.
    // -----------------------------------------------------------------------
    router.put('/groups/:id', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const { name, avatar, requesterUserId } = req.body;
            const ok = await requireRole(res, cid, requesterUserId, ['owner', 'admin'],
                'Chỉ Trưởng nhóm hoặc Phó nhóm mới được đổi tên và ảnh nhóm!');
            if (!ok) return;

            const { conv, me } = ok;
            if (conv.type !== 'group') {
                return res.status(400).json({ error: 'Chỉ nhóm chat mới đổi được tên và ảnh đại diện' });
            }

            const nextName = typeof name === 'string' ? name.trim() : null;
            if (nextName !== null && nextName.length === 0) {
                return res.status(400).json({ error: 'Tên nhóm không được để trống!' });
            }

            const $set = { updatedAt: new Date() };
            const changes = [];
            if (nextName && nextName !== conv.name) {
                $set.name = nextName;
                changes.push(`đổi tên nhóm thành "${nextName}"`);
            }
            if (typeof avatar === 'string' && avatar && avatar !== conv.avatar) {
                $set.avatar = avatar;
                changes.push('đổi ảnh đại diện nhóm');
            }

            if (changes.length === 0) {
                return res.json({ message: 'Không có thay đổi nào', changed: false });
            }

            await conversations.updateOne({ _id: cid }, { $set });
            await systemEvent(cid, conv.members, `${me.userName} đã ${changes.join(' và ')}.`);

            emitToConversation(io, cid, conv.members, 'conversation_updated', {
                conversationId: String(cid),
                name: $set.name || conv.name,
                avatar: $set.avatar || conv.avatar,
            });

            res.json({
                message: 'Cập nhật thông tin nhóm thành công',
                changed: true,
                name: $set.name || conv.name,
                avatar: $set.avatar || conv.avatar,
            });
        } catch (err) {
            console.error('Error updating group:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 5. POST /api/chat/groups/:id/members — thêm thành viên (owner + admin)
    //    Bản cũ KHÔNG kiểm tra quyền: member thường cũng thêm được người vào nhóm,
    //    trái bảng quyền Task 1.4.
    // -----------------------------------------------------------------------
    router.post('/groups/:id/members', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const { members, requesterUserId } = req.body;
            if (!members || members.length === 0) {
                return res.status(400).json({ error: 'Danh sách thành viên cần thêm trống!' });
            }

            const ok = await requireRole(res, cid, requesterUserId, ['owner', 'admin'],
                'Chỉ Trưởng nhóm hoặc Phó nhóm mới được thêm thành viên!');
            if (!ok) return;

            const { conv, me } = ok;
            if (conv.type !== 'group') {
                return res.status(400).json({ error: 'Chỉ nhóm chat mới thêm được thành viên' });
            }

            const now = new Date();
            const addedNames = [];

            // Thay cho INSERT IGNORE của bản MySQL: điều kiện $ne đảm bảo không thêm
            // trùng userId. Unique index không ép được bên trong array embed.
            for (const m of members) {
                if (!m.userId) continue;

                const r = await conversations.updateOne(
                    { _id: cid, 'members.userId': { $ne: String(m.userId) } },
                    {
                        $push: {
                            members: {
                                userId: String(m.userId),
                                userName: m.name,
                                avatar: m.avatar || null,
                                role: 'member',
                                joinedAt: now,
                                lastReadAt: null,
                            },
                        },
                        $set: { updatedAt: now },
                    },
                );
                if (r.modifiedCount > 0) addedNames.push(m.name);
            }

            if (addedNames.length === 0) {
                return res.json({ message: 'Những người này đã ở trong nhóm', added: 0 });
            }

            // Người mới cũng cần nhận event -> lấy lại danh sách members sau khi thêm
            const after = await conversations.findOne({ _id: cid }, { projection: { members: 1 } });
            await systemEvent(cid, after.members,
                `${me.userName} đã thêm ${addedNames.join(', ')} vào nhóm.`);

            emitToConversation(io, cid, after.members, 'members_updated', {
                conversationId: String(cid),
            });

            res.json({ message: 'Thêm thành viên thành công', added: addedNames.length });
        } catch (err) {
            console.error('Error adding members:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 6. PUT /api/chat/groups/:id/role — phân quyền / nhường quyền (chỉ owner)
    // -----------------------------------------------------------------------
    router.put('/groups/:id/role', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const { targetUserId, newRole, requesterUserId } = req.body;
            if (!['owner', 'admin', 'member'].includes(newRole)) {
                return res.status(400).json({ error: 'Vai trò không hợp lệ!' });
            }

            const ok = await requireRole(res, cid, requesterUserId, ['owner'],
                'Chỉ Trưởng nhóm (Owner) mới có quyền đổi vai trò hoặc nhường quyền!');
            if (!ok) return;

            const { conv, me } = ok;
            const target = conv.members.find((m) => m.userId === String(targetUserId));
            if (!target) {
                return res.status(404).json({ error: 'Người được chỉ định không có trong nhóm' });
            }
            if (target.userId === me.userId) {
                return res.status(400).json({ error: 'Không thể tự đổi vai trò của chính mình' });
            }

            if (newRole === 'owner') {
                // Nhường quyền: owner cũ thành admin, người mới thành owner.
                // arrayFilters cho phép sửa hai phần tử trong MỘT lệnh update, nên
                // nguyên tử sẵn — không cần transaction như bản MySQL.
                await conversations.updateOne(
                    { _id: cid },
                    {
                        $set: {
                            'members.$[prev].role': 'admin',
                            'members.$[next].role': 'owner',
                            updatedAt: new Date(),
                        },
                    },
                    {
                        arrayFilters: [
                            { 'prev.userId': me.userId },
                            { 'next.userId': target.userId },
                        ],
                    },
                );
                await systemEvent(cid, conv.members,
                    `${me.userName} đã nhường quyền Trưởng nhóm cho ${target.userName}.`);
            } else {
                await conversations.updateOne(
                    { _id: cid },
                    { $set: { 'members.$[t].role': newRole, updatedAt: new Date() } },
                    { arrayFilters: [{ 't.userId': target.userId }] },
                );
                const roleText = newRole === 'admin' ? 'Phó nhóm (Admin)' : 'Thành viên';
                const verb = newRole === 'admin' ? 'bổ nhiệm' : 'miễn nhiệm';
                await systemEvent(cid, conv.members,
                    `${me.userName} đã ${verb} ${target.userName} làm ${roleText}.`);
            }

            emitToConversation(io, cid, conv.members, 'role_changed', {
                conversationId: String(cid),
                targetUserId: target.userId,
                newRole,
            });

            res.json({ message: 'Cập nhật phân quyền thành công' });
        } catch (err) {
            console.error('Error changing role:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 7. DELETE /api/chat/groups/:id/members/:userId — xóa thành viên (chỉ owner)
    // -----------------------------------------------------------------------
    router.delete('/groups/:id/members/:userId', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const { userId } = req.params;
            const { requesterUserId } = req.query;

            const ok = await requireRole(res, cid, requesterUserId, ['owner'],
                'Chỉ Trưởng nhóm (Owner) mới được xóa thành viên khỏi nhóm!');
            if (!ok) return;

            const { conv, me } = ok;
            const target = conv.members.find((m) => m.userId === String(userId));
            if (!target) {
                return res.status(404).json({ error: 'Người này không có trong nhóm' });
            }
            if (target.userId === me.userId) {
                return res.status(400).json({
                    error: 'Trưởng nhóm không tự xóa mình — hãy nhường quyền rồi rời nhóm.',
                });
            }

            await conversations.updateOne(
                { _id: cid },
                { $pull: { members: { userId: target.userId } }, $set: { updatedAt: new Date() } },
            );

            // Phát khi người bị xóa VẪN còn trong danh sách cũ, để client của họ
            // cũng nhận được và tự bỏ phòng khỏi sidebar
            await systemEvent(cid, conv.members,
                `${me.userName} đã xóa ${target.userName} khỏi nhóm.`);
            emitToConversation(io, cid, conv.members, 'member_removed', {
                conversationId: String(cid),
                userId: target.userId,
            });

            res.json({ message: 'Xóa thành viên khỏi nhóm thành công' });
        } catch (err) {
            console.error('Error removing member:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 8. POST /api/chat/groups/:id/leave — tự rời nhóm
    //
    // Owner rời nhóm thì phải có người thay, nếu không nhóm còn lại không ai đổi
    // được tên hay thêm người: ưu tiên admin lâu nhất, không có thì member lâu nhất.
    // Người cuối cùng rời đi -> xóa luôn nhóm kèm toàn bộ tin nhắn (cascade).
    // -----------------------------------------------------------------------
    router.post('/groups/:id/leave', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const { userId } = req.body;
            const ok = await requireRole(res, cid, userId, [], '');
            if (!ok) return;

            const { conv, me } = ok;
            if (conv.type !== 'group') {
                return res.status(400).json({ error: 'Chat 1-1 không rời được, hãy xóa cuộc trò chuyện' });
            }

            const others = conv.members.filter((m) => m.userId !== me.userId);

            // Người cuối cùng -> xóa nhóm kèm tin nhắn
            if (others.length === 0) {
                const del = await chat.cascadeDeleteConversation(cid, getClient());
                io.to(`user_${me.userId}`).emit('conversation_deleted', {
                    conversationId: String(cid),
                });

                return res.json({
                    message: 'Bạn là người cuối cùng, nhóm đã được xóa',
                    deleted: true,
                    deletedMessages: del.messages,
                });
            }

            const byJoined = (a, b) => new Date(a.joinedAt || 0) - new Date(b.joinedAt || 0);
            let successor = null;
            if (me.role === 'owner') {
                const admins = others.filter((m) => m.role === 'admin').sort(byJoined);
                successor = admins[0] || others.slice().sort(byJoined)[0];
            }

            await conversations.updateOne(
                { _id: cid },
                { $pull: { members: { userId: me.userId } }, $set: { updatedAt: new Date() } },
            );
            if (successor) {
                await conversations.updateOne(
                    { _id: cid },
                    { $set: { 'members.$[s].role': 'owner' } },
                    { arrayFilters: [{ 's.userId': successor.userId }] },
                );
            }

            const note = successor
                ? `${me.userName} đã rời nhóm. ${successor.userName} trở thành Trưởng nhóm.`
                : `${me.userName} đã rời nhóm.`;
            await systemEvent(cid, conv.members, note);

            emitToConversation(io, cid, conv.members, 'member_removed', {
                conversationId: String(cid),
                userId: me.userId,
                newOwnerId: successor ? successor.userId : null,
            });

            res.json({
                message: 'Đã rời nhóm',
                deleted: false,
                newOwnerId: successor ? successor.userId : null,
            });
        } catch (err) {
            console.error('Error leaving group:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 9. DELETE /api/chat/conversations/:id — xóa phòng kèm toàn bộ tin nhắn
    //
    // MONGODB.md mục 5 ghi đây là nợ kỹ thuật: không có endpoint xóa phòng nên
    // cascade `messages` chưa ai viết. Giờ cả hai cùng có.
    // Nhóm: chỉ owner. Chat 1-1: thành viên nào cũng được.
    // -----------------------------------------------------------------------
    router.delete('/conversations/:id', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const requesterUserId = req.query.requesterUserId || req.body?.requesterUserId;
            const { conv, me } = await chat.getMembership(cid, requesterUserId);
            if (!conv) return notFound(res);
            if (!me) {
                return res.status(403).json({ error: 'Bạn không phải thành viên của cuộc trò chuyện này!' });
            }
            if (conv.type === 'group' && me.role !== 'owner') {
                return res.status(403).json({ error: 'Chỉ Trưởng nhóm (Owner) mới được xóa nhóm!' });
            }

            const del = await chat.cascadeDeleteConversation(cid, getClient());

            emitToConversation(io, cid, conv.members, 'conversation_deleted', {
                conversationId: String(cid),
            });

            res.json({
                message: 'Đã xóa cuộc trò chuyện',
                deletedMessages: del.messages,
            });
        } catch (err) {
            console.error('Error deleting conversation:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 10. POST /api/chat/conversations/:id/pin — ghim / bỏ ghim (theo từng user)
    // -----------------------------------------------------------------------
    router.post('/conversations/:id/pin', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const { userId, isPinned } = req.body;
            if (!userId) return res.status(400).json({ error: 'Missing userId' });

            // $addToSet / $pull thay cho đọc JSON -> sửa mảng -> ghi lại của bản MySQL.
            // Một lệnh, không bị mất cập nhật khi hai request chạy song song.
            const r = await conversations.updateOne(
                { _id: cid, 'members.userId': String(userId) },
                isPinned
                    ? { $addToSet: { pinnedBy: String(userId) } }
                    : { $pull: { pinnedBy: String(userId) } },
            );
            if (r.matchedCount === 0) {
                return res.status(404).json({
                    error: 'Không tìm thấy cuộc trò chuyện, hoặc bạn không phải thành viên',
                });
            }

            res.json({ isPinned, message: isPinned ? 'Đã ghim cuộc trò chuyện' : 'Đã bỏ ghim' });
        } catch (err) {
            console.error('Error pinning conversation:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 11. POST /api/chat/conversations/:id/read — đánh dấu đã đọc
    //
    // Badge chưa đọc của bản cũ chỉ nằm trong state Pinia: F5 là mất sạch, và mở
    // trên máy khác thì không thấy gì. Mốc `lastReadAt` nằm trong members[] nên
    // trạng thái đọc theo người, bền và đồng bộ giữa các thiết bị.
    // -----------------------------------------------------------------------
    router.post('/conversations/:id/read', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const { userId } = req.body;
            if (!userId) return res.status(400).json({ error: 'Missing userId' });

            const readAt = new Date();
            const r = await conversations.updateOne(
                { _id: cid, 'members.userId': String(userId) },
                { $set: { 'members.$[m].lastReadAt': readAt } },
                { arrayFilters: [{ 'm.userId': String(userId) }] },
            );
            if (r.matchedCount === 0) {
                const ok = await markReadOutsideMembers(userId, cid, readAt);
                if (!ok) {
                    return res.status(404).json({
                        error: 'Không tìm thấy cuộc trò chuyện, hoặc bạn không được xem phòng này',
                    });
                }
            }

            // Để tab khác của cùng người dùng cũng tắt badge
            io.to(`user_${String(userId)}`).emit('conversation_read', {
                conversationId: String(cid),
                userId: String(userId),
                lastReadAt: readAt,
            });

            res.json({ message: 'Đã đánh dấu đã đọc', lastReadAt: readAt });
        } catch (err) {
            console.error('Error marking conversation read:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 11b. POST /api/chat/conversations/read-all — đánh dấu đã đọc MỌI phòng
    //
    // Nút "Đọc hết" ở khay thông báo trên header. Đặt lastReadAt = bây giờ cho
    // mọi bản ghi thành viên của người này, nên badge tắt và sống qua F5 y như
    // khi đọc từng phòng.
    //
    // arrayFilters chỉ sửa phần tử của CHÍNH người gọi trong members[], không
    // chạm mốc đã đọc của người khác trong cùng phòng.
    //
    // Ghi thêm mốc chung users.chatReadAllAt, vì tập phòng xem được rộng hơn tập
    // phòng có bản ghi thành viên: quản trị viên xem được kênh hỗ trợ khách hàng
    // mà không nằm trong members[], ở đó không có lastReadAt nào để dời nên badge
    // sẽ giữ nguyên số cũ. Không tự thêm mình vào members[] vì như vậy là sửa
    // thành phần nhóm, việc người dùng không yêu cầu.
    // -----------------------------------------------------------------------
    router.post('/conversations/read-all', async (req, res) => {
        try {
            const userId = String((req.body && req.body.userId) || req.query.userId || '');
            if (!userId) return res.status(400).json({ error: 'Thiếu userId' });

            const readAt = new Date();
            const [r] = await Promise.all([
                conversations.updateMany(
                    { 'members.userId': userId },
                    { $set: { 'members.$[m].lastReadAt': readAt } },
                    { arrayFilters: [{ 'm.userId': userId }] },
                ),
                ObjectId.isValid(userId)
                    ? users.updateOne({ _id: new ObjectId(userId) }, { $set: { chatReadAllAt: readAt } })
                    : Promise.resolve(null),
            ]);

            // Tab / thiết bị khác của cùng người dùng cũng tắt badge
            io.to(`user_${userId}`).emit('all_conversations_read', { userId, lastReadAt: readAt });

            res.json({
                message: `Đã đánh dấu đã đọc ${r.modifiedCount} cuộc trò chuyện`,
                updated: r.modifiedCount,
                lastReadAt: readAt,
            });
        } catch (err) {
            console.error('Error marking all conversations read:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 12. GET /api/chat/conversations/:id/attachments?kind=media|file|link|all
    //
    // Task 3.2 — panel "Bộ sưu tập" (ảnh / video / tệp / liên kết).
    // Bản cũ lọc từ mảng tin nhắn ĐANG LOAD trên client, nên sau khi có phân trang
    // thì chỉ thấy đính kèm trong vài chục tin gần nhất. Ở đây đọc thẳng DB qua
    // `attachmentKind` đã tính sẵn lúc ghi, dùng index ix_msg_conv_attachment.
    // -----------------------------------------------------------------------
    router.get('/conversations/:id/attachments', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const kind = String(req.query.kind || 'all');
            const limit = Math.min(
                Math.max(parseInt(req.query.limit, 10) || 100, 1),
                MAX_PAGE_SIZE,
            );

            const kindMap = {
                media: ['image', 'video'],
                image: ['image'],
                video: ['video'],
                file: ['file'],
                link: ['link'],
                all: ['image', 'video', 'file', 'link'],
            };
            const kinds = kindMap[kind];
            if (!kinds) {
                return res.status(400).json({
                    error: `kind không hợp lệ. Dùng: ${Object.keys(kindMap).join(' | ')}`,
                });
            }

            const docs = await messages
                .find({ conversationId: cid, attachmentKind: { $in: kinds }, deletedAt: null })
                .sort({ createdAt: -1 })
                .limit(limit)
                .toArray();

            const items = docs.map((m) => ({
                id: String(m._id),
                kind: m.attachmentKind,
                type: m.type,
                content: m.content,
                metadata: m.metadata || {},
                senderId: m.sender.id,
                senderName: m.sender.name,
                createdAt: m.createdAt,
                time: hhmm(m.createdAt),
            }));

            // Đếm từng loại trong một aggregate để panel hiện số trên mỗi tab
            const counts = await messages
                .aggregate([
                    {
                        $match: {
                            conversationId: cid,
                            attachmentKind: { $in: ['image', 'video', 'file', 'link'] },
                            deletedAt: null,
                        },
                    },
                    { $group: { _id: '$attachmentKind', n: { $sum: 1 } } },
                ])
                .toArray();

            const summary = { image: 0, video: 0, file: 0, link: 0 };
            for (const c of counts) summary[c._id] = c.n;

            res.json({ items, counts: summary, media: summary.image + summary.video });
        } catch (err) {
            console.error('Error fetching attachments:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 13. POST /api/chat/messages/:id/reactions — thả / bỏ cảm xúc
    //
    // Collection `messages` đã gộp bảng MessageReactions ngay từ đầu (schema có
    // `reactions[]`) nhưng chưa có endpoint nào ghi vào đó.
    //
    // UNIQUE cũ là (message_id, user_id, reaction): một người được thả nhiều loại
    // khác nhau trên cùng tin, chỉ không trùng cùng loại. $pull/$push có điều kiện
    // thay cho ràng buộc đó, vì unique index không ép được trong array embed.
    // -----------------------------------------------------------------------
    router.post('/messages/:id/reactions', async (req, res) => {
        try {
            const mid = toId(req.params.id);
            if (!mid) return res.status(400).json({ error: 'messageId không hợp lệ' });

            const { userId, reaction } = req.body;
            if (!userId) return res.status(400).json({ error: 'Missing userId' });
            if (!REACTIONS.includes(reaction)) {
                return res.status(400).json({
                    error: `Cảm xúc không hợp lệ. Dùng: ${REACTIONS.join(' | ')}`,
                });
            }

            const msg = await messages.findOne(
                { _id: mid },
                { projection: { conversationId: 1, reactions: 1, deletedAt: 1 } },
            );
            if (!msg) return res.status(404).json({ error: 'Không tìm thấy tin nhắn' });
            if (msg.deletedAt) {
                return res.status(400).json({ error: 'Không thả cảm xúc lên tin đã xóa' });
            }

            // Chỉ thành viên của phòng mới thả được cảm xúc
            const { conv, me } = await chat.getMembership(msg.conversationId, userId);
            if (!conv || !me) {
                return res.status(403).json({ error: 'Bạn không phải thành viên của cuộc trò chuyện này!' });
            }

            const uid = String(userId);
            const had = (msg.reactions || []).some(
                (r) => r.userId === uid && r.reaction === reaction,
            );

            // Bấm lại cùng một loại = bỏ (toggle)
            await messages.updateOne(
                { _id: mid },
                had
                    ? { $pull: { reactions: { userId: uid, reaction } } }
                    : { $push: { reactions: { userId: uid, reaction, createdAt: new Date() } } },
            );

            const after = await messages.findOne({ _id: mid }, { projection: { reactions: 1 } });
            const payload = {
                messageId: String(mid),
                conversationId: String(msg.conversationId),
                reactions: after.reactions || [],
            };
            emitToConversation(io, msg.conversationId, conv.members, 'message_reaction', payload);

            res.json({ ...payload, removed: had });
        } catch (err) {
            console.error('Error toggling reaction:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 14. GET /api/chat/contacts — danh bạ nhân sự
    //     Cách ly hoàn toàn giữa Tài khoản Khách hàng và Nhân sự nội bộ (Docs/chat.md mục 3.3).
    // -----------------------------------------------------------------------
    router.get('/contacts', async (req, res) => {
        try {
            const { userId } = req.query;
            let requester = null;
            if (userId && ObjectId.isValid(String(userId))) {
                requester = await users.findOne({ _id: new ObjectId(String(userId)) });
            }

            const isCustomer = requester && (requester.userType === 'CUSTOMER' || requester.role === 'CUSTOMER');

            let query = { status: 'ACTIVE' };
            if (isCustomer) {
                // Khách hàng: chỉ được thấy nhân sự trong kênh hỗ trợ hoặc ban quản trị
                const customerConvs = await conversations.find({
                    'members.userId': String(userId),
                    channelType: 'customer_support',
                }).toArray();

                const allowedUserIds = new Set();
                for (const c of customerConvs) {
                    for (const m of c.members) {
                        if (m.userId !== String(userId)) allowedUserIds.add(m.userId);
                    }
                }
                const admins = await users.find({ role: { $in: ['SUPER_ADMIN', 'ADMIN'] } }).toArray();
                for (const a of admins) allowedUserIds.add(String(a._id));

                const oids = [...allowedUserIds].filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
                query._id = { $in: oids };
            } else {
                // Nhân sự nội bộ: mặc định chỉ thấy nhân sự nội bộ trong danh bạ tìm kiếm chung
                query.role = { $ne: 'CUSTOMER' };
                query.userType = { $ne: 'CUSTOMER' };
            }

            const rows = await users.find(query).sort({ _id: 1 }).toArray();

            res.json(rows.map((r) => ({
                userId: r._id.toString(),
                name: r.fullName,
                email: r.email,
                avatar: r.avatar
                    || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(r.fullName)}`,
                role: r.role,
                userType: r.userType || (r.role === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL'),
                tags: r.tags || [],
                employeeCode: r.employee ? r.employee.employeeCode : null,
                department: (r.employee && r.employee.department && r.employee.department.name)
                    || (r.userType === 'CUSTOMER' || r.role === 'CUSTOMER' ? 'Khách hàng' : 'Phòng Kỹ Thuật'),
                position: (r.employee && r.employee.position && r.employee.position.title)
                    || (r.userType === 'CUSTOMER' || r.role === 'CUSTOMER' ? 'Đại diện Khách hàng' : 'Nhân sự'),
            })));
        } catch (err) {
            console.error('Error fetching chat contacts:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 15. POST /api/chat/direct — khởi tạo hoặc lấy cuộc trò chuyện 1-1
    // -----------------------------------------------------------------------
    router.post('/direct', async (req, res) => {
        try {
            const { currentUserId, targetUserId } = req.body;
            if (!currentUserId || !targetUserId) {
                return res.status(400).json({ error: 'Missing currentUserId or targetUserId' });
            }

            const me = String(currentUserId);
            const other = String(targetUserId);
            if (me === other) {
                return res.status(400).json({ error: 'Không thể tự mở cuộc trò chuyện với chính mình' });
            }

            // Đã có phòng direct giữa đúng hai người này chưa?
            // $all khớp phòng chứa CẢ HAI; thêm $size: 2 để không khớp phòng direct
            // ba người (dữ liệu lỗi) và không khớp nhóm có cả hai.
            const existing = await conversations.findOne({
                type: 'direct',
                'members.userId': { $all: [me, other] },
                members: { $size: 2 },
            });
            if (existing) {
                return res.json({ conversationId: String(existing._id), isNew: false });
            }

            // Tên và avatar lấy từ collection users.
            if (!ObjectId.isValid(me) || !ObjectId.isValid(other)) {
                return res.status(400).json({ error: 'userId không hợp lệ' });
            }
            const found = await users
                .find({ _id: { $in: [new ObjectId(me), new ObjectId(other)] } })
                .toArray();
            const targetUser = found.find((u) => u._id.toString() === other)
                || { fullName: 'Đồng nghiệp', avatar: null };
            const currentUser = found.find((u) => u._id.toString() === me)
                || { fullName: 'Tôi', avatar: null };

            const now = new Date();
            const doc = {
                _id: new ObjectId(),
                type: 'direct',
                channelType: 'direct',
                departmentTag: null,
                historyPolicy: 'ALL',
                customerId: null,
                name: targetUser.fullName,
                avatar: targetUser.avatar || null,
                pinnedBy: [],
                createdBy: me,
                members: [
                    { userId: me, userName: currentUser.fullName, avatar: currentUser.avatar || null, role: 'member', joinedAt: now, lastReadAt: now },
                    { userId: other, userName: targetUser.fullName, avatar: targetUser.avatar || null, role: 'member', joinedAt: now, lastReadAt: null },
                ],
                lastMessage: null,
                createdAt: now,
                updatedAt: now,
            };
            await conversations.insertOne(doc);

            res.status(201).json({ conversationId: String(doc._id), isNew: true });
        } catch (err) {
            console.error('Error creating direct chat:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 16. GET /api/chat/tags — danh sách nhãn phòng ban (Docs/chat.md mục 3.2)
    // -----------------------------------------------------------------------
    router.get('/tags', async (req, res) => {
        try {
            const deptTags = db.collection('departmentTags');
            const tags = await deptTags.find({}).sort({ code: 1 }).toArray();
            res.json(tags.map((t) => ({
                id: String(t._id),
                code: t.code,
                name: t.name,
                color: t.color,
                description: t.description || null,
            })));
        } catch (err) {
            console.error('Error fetching department tags:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 17. POST /api/chat/tags — tạo nhãn phòng ban mới
    // -----------------------------------------------------------------------
    router.post('/tags', async (req, res) => {
        try {
            const { code, name, color, description, requesterUserId } = req.body;
            if (!code || !name) {
                return res.status(400).json({ error: 'Mã và tên nhãn không được để trống' });
            }

            if (requesterUserId && ObjectId.isValid(requesterUserId)) {
                const reqUser = await users.findOne({ _id: new ObjectId(requesterUserId) });
                const canManageTag = await checkUserPermission(db, requesterUserId, 'chat.manage_tag');
                if (!canManageTag && reqUser && !['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'IT_LEAD', 'LEAD', 'MANAGER'].includes(reqUser.role)) {
                    return res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền tạo nhãn phòng ban!' });
                }
            }

            const deptTags = db.collection('departmentTags');
            const cleanCode = String(code).trim().toUpperCase();
            const existing = await deptTags.findOne({ code: cleanCode });
            if (existing) {
                return res.status(400).json({ error: `Nhãn [${cleanCode}] đã tồn tại!` });
            }

            const now = new Date();
            const doc = {
                code: cleanCode,
                name: String(name).trim(),
                color: color || '#7367F0',
                description: description ? String(description).trim() : null,
                createdAt: now,
                updatedAt: now,
            };
            const ins = await deptTags.insertOne(doc);

            res.status(201).json({ id: String(ins.insertedId), ...doc });
        } catch (err) {
            console.error('Error creating department tag:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 18. PUT /api/chat/users/:userId/tags — đồng bộ nhãn phòng ban cho nhân sự
    //     Tự động thêm vào / gỡ khỏi các kênh phòng ban tương ứng theo Real-time (Docs/chat.md mục 3.3).
    // -----------------------------------------------------------------------
    router.put('/users/:userId/tags', async (req, res) => {
        try {
            const { userId } = req.params;
            const { tags, requesterUserId } = req.body;
            if (!ObjectId.isValid(userId)) {
                return res.status(400).json({ error: 'userId không hợp lệ' });
            }
            if (!Array.isArray(tags)) {
                return res.status(400).json({ error: 'tags phải là danh sách chuỗi mã nhãn' });
            }

            if (requesterUserId && ObjectId.isValid(requesterUserId)) {
                const reqUser = await users.findOne({ _id: new ObjectId(requesterUserId) });
                const canManageTag = await checkUserPermission(db, requesterUserId, 'chat.manage_tag');
                if (!canManageTag && reqUser && !['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'IT_LEAD', 'LEAD', 'MANAGER'].includes(reqUser.role)) {
                    return res.status(403).json({ error: 'Bạn không có quyền quản lý Tag phòng ban (chat.manage_tag)!' });
                }
            }

            const targetUser = await users.findOne({ _id: new ObjectId(userId) });
            if (!targetUser) return res.status(404).json({ error: 'Không tìm thấy người dùng' });

            const oldTags = targetUser.tags || [];
            const cleanTags = tags.map((t) => String(t).trim().toUpperCase()).filter(Boolean);

            await users.updateOne(
                { _id: new ObjectId(userId) },
                { $set: { tags: cleanTags, updatedAt: new Date() } },
            );

            const uid = String(userId);
            const now = new Date();
            const addedChannels = [];
            const removedChannels = [];

            // Tìm tất cả kênh phòng ban
            const deptChannels = await conversations.find({ channelType: 'department' }).toArray();

            for (const channel of deptChannels) {
                const tag = channel.departmentTag ? String(channel.departmentTag).trim().toUpperCase() : null;
                if (!tag) continue;

                const hasTag = cleanTags.includes(tag);
                const isMember = (channel.members || []).some((m) => m.userId === uid);

                if (hasTag && !isMember) {
                    // Thêm nhân sự vào kênh phòng ban
                    const newMember = {
                        userId: uid,
                        userName: targetUser.fullName,
                        avatar: targetUser.avatar || null,
                        role: 'member',
                        joinedAt: now,
                        lastReadAt: null,
                    };
                    await conversations.updateOne(
                        { _id: channel._id },
                        { $push: { members: newMember } },
                    );

                    const sysMsg = await chat.appendSystemMessage(
                        channel._id,
                        `${targetUser.fullName} đã được thêm vào kênh do được cấp quyền nhãn [${tag}].`,
                    );
                    emitToConversation(io, channel._id, [...channel.members, newMember], 'receive_message', toSocketMessage(sysMsg));

                    if (io.in) {
                        io.in(`user_${uid}`).socketsJoin(String(channel._id));
                    }
                    addedChannels.push({ id: String(channel._id), name: channel.name, tag });
                } else if (!hasTag && isMember) {
                    // Gỡ quyền truy cập kênh phòng ban
                    await conversations.updateOne(
                        { _id: channel._id },
                        { $pull: { members: { userId: uid } } },
                    );

                    const sysMsg = await chat.appendSystemMessage(
                        channel._id,
                        `${targetUser.fullName} đã rời khỏi kênh do bị thu hồi quyền nhãn [${tag}].`,
                    );
                    emitToConversation(io, channel._id, channel.members, 'receive_message', toSocketMessage(sysMsg));

                    if (io.in) {
                        io.in(`user_${uid}`).socketsLeave(String(channel._id));
                    }
                    removedChannels.push({ id: String(channel._id), name: channel.name, tag });

                    io.to(`user_${uid}`).emit('channel_access_revoked', {
                        conversationId: String(channel._id),
                        channelName: channel.name,
                        tag,
                    });
                }
            }

            // Bắn tín hiệu realtime cho nhân sự mục tiêu cập nhật state
            io.to(`user_${uid}`).emit('user_tags_updated', {
                userId: uid,
                tags: cleanTags,
                addedChannels,
                removedChannels,
            });

            res.json({
                success: true,
                userId: uid,
                tags: cleanTags,
                addedChannels,
                removedChannels,
            });
        } catch (err) {
            console.error('Error updating user tags:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 19. PUT /api/chat/conversations/:id/settings — cài đặt chính sách lịch sử tin nhắn
    // -----------------------------------------------------------------------
    router.put('/conversations/:id/settings', async (req, res) => {
        try {
            const cid = toId(req.params.id);
            if (!cid) return badId(res);

            const { historyPolicy, requesterUserId } = req.body;
            if (!['ALL', 'FROM_JOINED'].includes(historyPolicy)) {
                return res.status(400).json({ error: 'historyPolicy phải là ALL hoặc FROM_JOINED' });
            }

            const ok = await requireRole(res, cid, requesterUserId, ['owner', 'admin'],
                'Chỉ Trưởng nhóm hoặc Phó nhóm mới có quyền đổi cài đặt cuộc trò chuyện!');
            if (!ok) return;

            const { conv, me } = ok;
            await conversations.updateOne(
                { _id: cid },
                { $set: { historyPolicy, updatedAt: new Date() } },
            );

            const policyLabel = historyPolicy === 'ALL'
                ? 'Xem toàn bộ lịch sử (ALL)'
                : 'Chỉ xem từ thời điểm tham gia (FROM_JOINED)';
            const sysContent = `${me.userName} đã cập nhật chính sách xem lịch sử tin nhắn: ${policyLabel}.`;
            await systemEvent(cid, conv.members, sysContent);

            io.to(String(cid)).emit('history_policy_changed', {
                conversationId: String(cid),
                historyPolicy,
            });

            res.json({ success: true, conversationId: String(cid), historyPolicy });
        } catch (err) {
            console.error('Error updating conversation settings:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // -----------------------------------------------------------------------
    // 20. POST /api/chat/customer-support — kênh hỗ trợ khách hàng (Docs/chat.md mục 3.3)
    // -----------------------------------------------------------------------
    router.post('/customer-support', async (req, res) => {
        try {
            const { customerId, customerName, requesterUserId } = req.body;
            if (!customerId) return res.status(400).json({ error: 'Thiếu customerId' });

            const cOid = toId(customerId);
            const existingConv = await conversations.findOne({
                channelType: 'customer_support',
                customerId: cOid,
            });
            if (existingConv) {
                return res.json({ conversationId: String(existingConv._id), isNew: false });
            }

            // Thành viên mặc định: Admin + Nhân sự CSKH/Sales (không tự động thêm IT)
            const staffUsers = await users.find({
                $or: [
                    { role: { $in: ['SUPER_ADMIN', 'ADMIN'] } },
                    { tags: { $in: ['SALES', 'CS'] } },
                ],
                status: 'ACTIVE',
            }).toArray();

            const now = new Date();
            const members = staffUsers.map((u) => ({
                userId: String(u._id),
                userName: u.fullName,
                avatar: u.avatar || null,
                role: ['SUPER_ADMIN', 'ADMIN'].includes(u.role) ? 'owner' : 'admin',
                joinedAt: now,
                lastReadAt: null,
            }));

            // Thêm khách hàng vào phòng
            if (requesterUserId && !members.some((m) => m.userId === String(requesterUserId))) {
                const reqU = await users.findOne({ _id: new ObjectId(requesterUserId) });
                if (reqU) {
                    members.push({
                        userId: String(reqU._id),
                        userName: reqU.fullName,
                        avatar: reqU.avatar || null,
                        role: 'member',
                        joinedAt: now,
                        lastReadAt: now,
                    });
                }
            }

            const convId = new ObjectId();
            const doc = {
                _id: convId,
                type: 'group',
                channelType: 'customer_support',
                customerId: cOid,
                departmentTag: null,
                historyPolicy: 'ALL',
                name: `Hỗ Trợ KH - ${customerName || 'Doanh Nghiệp'}`,
                avatar: 'https://api.dicebear.com/7.x/identicon/svg?seed=CustomerSupport',
                pinnedBy: [],
                createdBy: requesterUserId ? String(requesterUserId) : String(staffUsers[0]?._id || ''),
                members,
                lastMessage: null,
                createdAt: now,
                updatedAt: now,
            };
            await conversations.insertOne(doc);

            const sysMsg = await chat.appendSystemMessage(convId, `Kênh hỗ trợ kỹ thuật và chăm sóc khách hàng ${customerName || ''} đã được thiết lập.`);
            emitToConversation(io, convId, members, 'receive_message', toSocketMessage(sysMsg));

            for (const m of members) {
                io.to(`user_${m.userId}`).emit('group_created', {
                    conversationId: String(convId),
                    name: doc.name,
                });
            }

            res.status(201).json({ conversationId: String(convId), isNew: true });
        } catch (err) {
            console.error('Error creating customer support channel:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // Socket handler trong server.js dùng lại tầng nghiệp vụ này
    router.chat = chat;
    router.recomputeLastMessage = chat.recomputeLastMessage;

    return router;
};
