const { ObjectId } = require('mongodb');
const { encrypt, decrypt, maskKey } = require('./assetCrypto');
const { checkUserPermission, getUserEffectivePermissions } = require('./permission');
// AssetError mang theo mã HTTP nên route khỏi phải đoán 400 hay 500.
const { AssetError } = require('./assets');

/**
 * Tầng nghiệp vụ Kho Key / License (Pool Key) & Điều phối cấp phát tập trung.
 * Triển khai theo đặc tả Docs/assets.md và Docs/tham-khao/permission.md.
 */
function poolLicenseService(db, io) {
    const digitalAssets = db.collection('digitalAssets');
    const licenseRequests = db.collection('licenseRequests');
    const users = db.collection('users');
    const crmCustomers = db.collection('crmCustomers');
    const kanbanBoards = db.collection('kanbanBoards');
    const kanbanCards = db.collection('kanbanCards');
    const calendarEvents = db.collection('calendarEvents');
    const auditLogs = db.collection('assetAuditLogs');

    const toId = (v) => (v && ObjectId.isValid(String(v)) ? new ObjectId(String(v)) : null);

    /** Chuẩn hoá trạng thái về chuẩn Docs/assets.md */
    const normalizeStatus = (st) => {
        if (!st) return 'Available';
        const s = String(st).toLowerCase();
        if (s === 'available') return 'Available';
        if (s === 'allocated' || s === 'assigned') return 'Allocated';
        if (s === 'active') return 'Active';
        if (s === 'returned') return 'Returned';
        if (s === 'expired') return 'Expired';
        if (s === 'revoked' || s === 'burned') return 'Revoked';
        return st;
    };

    /**
     * Điều kiện khớp MỘT key còn rảnh trong pool, dùng làm FILTER của updateOne.
     *
     * Vì sao điều kiện trạng thái phải nằm trong chính lệnh ghi: trước đây mã
     * đọc pool bằng findOne, kiểm trạng thái bằng findIndex, rồi mới ghi với
     * filter chỉ có { _id, 'keyPool.keyId' }. Giữa lúc đọc và lúc ghi không có
     * gì chặn, nên nhiều lệnh xuất key chạy song song cùng đọc thấy
     * 'Available', cùng vượt qua kiểm tra, rồi cùng ghi — một key bản quyền
     * rơi vào tay nhiều khách hàng. Kiểm thử 07.4 bắt đúng tình huống này: 5
     * lệnh đồng thời trên cùng một key đều trả 200.
     *
     * Đưa điều kiện vào filter thì MongoDB bảo đảm chỉ lệnh ĐẦU TIÊN khớp;
     * những lệnh sau có matchedCount = 0 và bị chặn bằng AssetError 409. Đây
     * đúng là cách assignPhysical (services/assets.js) vẫn làm từ trước: nó lọc
     * status:'available' ngay trong filter nên 10 lệnh bàn giao đồng thời chỉ
     * một lệnh thành công.
     *
     * normalizeStatus() coi null / rỗng / thiếu trường là 'Available', nên
     * filter phải nhận cả ba dạng đó, không chỉ đúng chữ 'Available'.
     */
    const availableKeyFilter = (kId) => ({
        keyPool: {
            $elemMatch: {
                keyId: kId,
                $or: [
                    { status: { $in: ['Available', 'available', 'AVAILABLE', null, ''] } },
                    { status: { $exists: false } },
                ],
            },
        },
    });

    /** Lỗi khi key bị lệnh khác giữ trước. 409 = tranh chấp, không phải lỗi nhập. */
    const keyTakenError = () => new AssetError(
        'Key này vừa được cấp cho yêu cầu khác, vui lòng chọn key khác!', 409,
    );

    const ACTION_MAP = {
        LICENSE_ACTIVATED: 'ACTIVATE',
        POOL_KEY_ALLOCATED: 'ASSIGN',
        DIRECT_DISPATCH_COMPLETED: 'ASSIGN',
        KEY_RETURNED_TO_POOL: 'REVOKE',
        REASSIGN_COMPLETED: 'ASSIGN',
        POOL_KEYS_IMPORTED: 'CREATE',
        POOL_KEY_REVEALED: 'VIEW_SECRET',
    };

    /** Ghi log kiểm toán (chuẩn hóa schema assetAuditLogs) */
    async function audit(entry) {
        try {
            const assetOid = toId(entry.assetId) || new ObjectId();
            const rawAction = entry.action || 'UPDATE';
            const mappedAction = ACTION_MAP[rawAction] || rawAction;

            await auditLogs.insertOne({
                assetId: assetOid,
                assetKind: 'digital',
                action: mappedAction,
                actorId: toId(entry.actorId),
                actorName: entry.actorName || 'Hệ thống',
                details: entry.details || (entry.metadata ? JSON.stringify(entry.metadata) : null),
                snapshot: entry.metadata || null,
                createdAt: new Date(),
            });
        } catch (err) {
            console.warn('[PoolLicense] Ghi audit log bỏ qua lỗi:', err.message);
        }
    }

    /** Bắn thông báo Socket.io realtime tới user */
    function notifyUser(userId, eventName, payload) {
        if (!io || !userId) return;
        io.to(`user_${String(userId)}`).emit(eventName, {
            ...payload,
            timestamp: new Date(),
        });
    }

    /**
     * 1. Tổng quan kho Key trong Pool (Admin & IT Lead)
     * Thống kê số lượng theo từng sản phẩm và vòng đời trạng thái
     */
    async function getPoolSummary() {
        const assets = await digitalAssets.find({}).toArray();

        let totalKeys = 0;
        const byStatus = {
            Available: 0,
            Allocated: 0,
            Active: 0,
            Returned: 0,
            Expired: 0,
            Revoked: 0,
        };

        const products = [];

        for (const a of assets) {
            const pool = a.keyPool || [];
            const prodStats = {
                Available: 0,
                Allocated: 0,
                Active: 0,
                Returned: 0,
                Expired: 0,
                Revoked: 0,
            };

            for (const k of pool) {
                const norm = normalizeStatus(k.status);
                byStatus[norm] = (byStatus[norm] || 0) + 1;
                prodStats[norm] = (prodStats[norm] || 0) + 1;
                totalKeys++;
            }

            products.push({
                id: String(a._id),
                name: a.name,
                provider: a.provider,
                packagingType: a.packagingType,
                fulfillmentMethod: a.fulfillmentMethod,
                totalKeys: pool.length,
                stats: prodStats,
                hasSecret: !!a.encryptedSecret,
            });
        }

        return {
            totalKeys,
            byStatus,
            products,
        };
    }

    /**
     * 2. Danh sách chi tiết các Key trong Pool
     * - Admin: Xem toàn bộ
     * - IT Lead: Xem toàn bộ trạng thái & metadata (không lộ raw secret)
     * - IT Member: CHỈ xem các Key được cấp đích danh cho mình (gắn với khách hàng phụ trách)
     */
    async function getPoolKeys(filter = {}, actor) {
        const role = (actor.role || '').toUpperCase();
        const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(role);
        const isITLead = role === 'IT_LEAD';
        const isITMember = ['IT', 'IT_MEMBER'].includes(role);

        const assets = await digitalAssets.find({}).toArray();
        const result = [];

        for (const a of assets) {
            if (filter.digitalAssetId && String(a._id) !== String(filter.digitalAssetId)) {
                continue;
            }

            const pool = a.keyPool || [];
            for (const k of pool) {
                const norm = normalizeStatus(k.status);

                // Lọc theo trạng thái
                if (filter.status && filter.status !== 'ALL' && norm !== normalizeStatus(filter.status)) {
                    continue;
                }

                // IT Member CHỈ xem được key được cấp cho mình
                if (isITMember && !isAdmin && !isITLead) {
                    if (String(k.assignedToMemberId) !== String(actor.id)) {
                        continue;
                    }
                }

                // IT Lead có thể lọc theo khách hàng hoặc xem toàn bộ
                if (filter.customerId && String(k.customerId) !== String(filter.customerId)) {
                    continue;
                }

                result.push({
                    keyId: String(k.keyId),
                    digitalAssetId: String(a._id),
                    digitalAssetName: a.name,
                    provider: a.provider,
                    status: norm,
                    label: k.label || null,
                    assignedToMemberId: k.assignedToMemberId ? String(k.assignedToMemberId) : null,
                    assignedToMemberName: k.assignedToMemberName || null,
                    customerId: k.customerId ? String(k.customerId) : null,
                    customerName: k.customerName || null,
                    allocatedAt: k.allocatedAt || null,
                    activatedAt: k.activatedAt || null,
                    assignedBy: k.assignedBy ? String(k.assignedBy) : null,
                    assignedByName: k.assignedByName || null,
                    expiryDate: k.expiryDate || a.expiryDate || null,
                    note: k.note || null,
                });
            }
        }

        return result;
    }

    /**
     * 3. Nhập Key mới vào Pool (Độc quyền Admin)
     */
    async function importKeysToPool(digitalAssetId, rawKeys = [], actor, label = null) {
        const role = (actor.role || '').toUpperCase();
        const canManage = await checkUserPermission(db, actor.id, 'pool.manage');
        if (!canManage && !['SUPER_ADMIN', 'ADMIN'].includes(role)) {
            throw new Error('Bạn không có quyền quản lý kho Key (pool.manage)!');
        }

        const assetId = toId(digitalAssetId);
        if (!assetId) throw new Error('digitalAssetId không hợp lệ');

        const asset = await digitalAssets.findOne({ _id: assetId });
        if (!asset) throw new Error('Không tìm thấy tài sản bản quyền trong kho');

        const now = new Date();
        const newPoolEntries = [];

        for (const raw of rawKeys) {
            const clean = String(raw).trim();
            if (!clean) continue;

            const enc = encrypt(clean);
            if (!enc) continue;

            newPoolEntries.push({
                keyId: new ObjectId(),
                encryptedKey: enc,
                status: 'Available',
                label: label || `Key nhập ngày ${now.toLocaleDateString('vi-VN')}`,
                assignedToAssignmentId: null,
                assignedToMemberId: null,
                assignedToMemberName: null,
                customerId: null,
                customerName: null,
                allocatedAt: null,
                activatedAt: null,
                assignedBy: null,
                assignedByName: null,
                expiryDate: asset.expiryDate || null,
                note: null,
            });
        }

        if (newPoolEntries.length === 0) {
            throw new Error('Không có key hợp lệ để nhập');
        }

        await digitalAssets.updateOne(
            { _id: assetId },
            {
                $push: { keyPool: { $each: newPoolEntries } },
                $set: { updatedAt: now },
            }
        );

        await audit({
            assetId,
            action: 'POOL_KEYS_IMPORTED',
            actorId: actor.id,
            actorName: actor.name,
            metadata: { count: newPoolEntries.length, assetName: asset.name },
        });

        return {
            success: true,
            importedCount: newPoolEntries.length,
            assetName: asset.name,
        };
    }

    /**
     * 4. Tạo yêu cầu License (Khách hàng hoặc IT Lead / Sales khởi tạo)
     */
    async function createLicenseRequest(data, actor) {
        const { customerId, digitalAssetId, requestType = 'NEW', note } = data;

        // Dùng AssetError để route trả đúng 400 / 404: trước đây hai dòng này
        // ném Error thường nên một customerId sai định dạng bị trả thành 500
        // (kiểm thử 03.5).
        const cId = toId(customerId);
        if (!cId) throw new AssetError('Thiếu hoặc sai customerId', 400);

        const customer = await crmCustomers.findOne({ _id: cId });
        if (!customer) throw new AssetError('Không tìm thấy khách hàng trong CRM', 404);

        let assetName = 'License Bản Quyền';
        let dId = null;
        if (digitalAssetId) {
            dId = toId(digitalAssetId);
            const a = await digitalAssets.findOne({ _id: dId });
            if (a) assetName = a.name;
        }

        const now = new Date();
        const count = await licenseRequests.countDocuments();
        const code = `REQ-${now.getFullYear()}-${String(count + 1).padStart(4, '0')}`;

        const reqDoc = {
            _id: new ObjectId(),
            code,
            customerId: cId,
            customerName: customer.companyName || customer.contactName || 'Doanh Nghiệp',
            customerCode: customer.code || null,
            digitalAssetId: dId,
            licenseName: assetName,
            requestType: ['NEW', 'RENEW', 'REVOKE'].includes(requestType) ? requestType : 'NEW',
            status: 'PENDING_ASSIGNMENT',
            scenario: 'SCENARIO_A',
            assignedMemberId: null,
            assignedMemberName: null,
            assignedBy: null,
            assignedByName: null,
            assignedByRole: null,
            reassignHistory: [],
            allocatedKeyId: null,
            allocatedKeyMasked: null,
            expiryDate: null,
            activatedAt: null,
            kanbanCardId: null,
            calendarEventId: null,
            note: note || '',
            createdAt: now,
            updatedAt: now,
        };

        await licenseRequests.insertOne(reqDoc);

        // Báo cho các IT Lead và Admin
        const leads = await users.find({
            $or: [{ role: { $in: ['SUPER_ADMIN', 'ADMIN', 'IT_LEAD'] } }, { tags: { $in: ['IT', 'LEAD'] } }],
            status: 'ACTIVE',
        }).toArray();

        for (const l of leads) {
            notifyUser(l._id, 'license_request_created', {
                title: 'Yêu cầu cấp phát License mới',
                requestId: String(reqDoc._id),
                code: reqDoc.code,
                customerName: reqDoc.customerName,
                licenseName: reqDoc.licenseName,
            });
        }

        return reqDoc;
    }

    /**
     * 5. Kịch bản A — Phân công xử lý: IT Lead chỉ định IT Member phụ trách
     */
    async function assignMemberToRequest(requestId, memberId, actor, note = '') {
        const role = (actor.role || '').toUpperCase();
        const canAssign = await checkUserPermission(db, actor.id, 'license.assign_staff');
        if (!canAssign && !['SUPER_ADMIN', 'ADMIN', 'IT_LEAD'].includes(role)) {
            throw new Error('Bạn không có quyền điều phối nhân sự xử lý (license.assign_staff)!');
        }

        const rId = toId(requestId);
        const mId = toId(memberId);
        if (!rId || !mId) throw new Error('requestId hoặc memberId không hợp lệ');

        const reqDoc = await licenseRequests.findOne({ _id: rId });
        if (!reqDoc) throw new Error('Không tìm thấy yêu cầu License');

        const member = await users.findOne({ _id: mId });
        if (!member) throw new Error('Không tìm thấy nhân viên IT được chỉ định');

        const now = new Date();
        const roleLabel = ['SUPER_ADMIN', 'ADMIN'].includes(role) ? 'Admin' : 'IT Lead';

        await licenseRequests.updateOne(
            { _id: rId },
            {
                $set: {
                    assignedMemberId: mId,
                    assignedMemberName: member.fullName,
                    assignedBy: actor.id,
                    assignedByName: actor.name,
                    assignedByRole: roleLabel,
                    status: 'ASSIGNED_MEMBER',
                    note: note ? `${reqDoc.note || ''}\n[${roleLabel}]: ${note}`.trim() : reqDoc.note,
                    updatedAt: now,
                },
            }
        );

        // Gửi thông báo cho Admin (để Admin kiểm tra Pool Key và cấp key)
        const admins = await users.find({
            role: { $in: ['SUPER_ADMIN', 'ADMIN'] },
            status: 'ACTIVE',
        }).toArray();

        for (const adm of admins) {
            notifyUser(adm._id, 'license_member_assigned', {
                title: 'Yêu cầu chờ Admin cấp Key từ Pool',
                requestId: String(rId),
                code: reqDoc.code,
                customerName: reqDoc.customerName,
                assignedMemberName: member.fullName,
            });
        }

        // Báo cho IT Member biết đã được nhận việc
        notifyUser(mId, 'license_assigned_to_you', {
            title: 'Bạn được phân công phụ trách khách hàng',
            requestId: String(rId),
            code: reqDoc.code,
            customerName: reqDoc.customerName,
        });

        return {
            success: true,
            requestId: String(rId),
            assignedMemberName: member.fullName,
            status: 'ASSIGNED_MEMBER',
        };
    }

    /**
     * Tự động tạo thẻ Kanban và Lịch Calendar khi cấp Key thành công (Mục 1.5 Docs/assets.md)
     */
    async function createKanbanAndCalendar(customer, member, licenseName, expiryDate, actor, requestId) {
        const now = new Date();
        let kanbanCardId = null;
        let calendarEventId = null;

        try {
            // 1. Tìm hoặc tạo board Kanban cho khách hàng / triển khai
            let board = await kanbanBoards.findOne({
                $or: [{ ownerId: actor.id }, { title: /triển khai|dự án/i }],
            });

            if (!board) {
                board = await kanbanBoards.findOne({});
            }

            if (board && board.columns && board.columns.length > 0) {
                const colId = toId(board.columns[0]._id);
                const cardDoc = {
                    _id: new ObjectId(),
                    boardId: toId(board._id),
                    columnId: colId,
                    title: `[License] Kích hoạt ${licenseName} - ${customer.companyName || customer.contactName || ''}`,
                    description: `Cấp phát và kích hoạt license ${licenseName} cho khách hàng ${customer.companyName || ''}.\nNgười phụ trách: ${member.fullName || ''}.\nThời hạn: ${expiryDate ? expiryDate.toLocaleDateString('vi-VN') : 'Vĩnh viễn'}.`,
                    priority: 'HIGH',
                    startDate: now,
                    dueDate: new Date(now.getTime() + 7 * 86400000), // hạn chót 7 ngày
                    estimatedHours: 4,
                    actualHours: 0,
                    position: 0,
                    isCompleted: false,
                    completedAt: null,
                    assignees: [{ userId: toId(member._id) || new ObjectId(), name: member.fullName || '', avatar: member.avatar || '' }],
                    tagIds: [],
                    checklists: [
                        { _id: new ObjectId(), title: 'Đối soát yêu cầu khách hàng', isCompleted: false, position: 1 },
                        { _id: new ObjectId(), title: 'Cài đặt & kích hoạt Key', isCompleted: false, position: 2 },
                        { _id: new ObjectId(), title: 'Xác nhận hoàn tất trên hệ thống', isCompleted: false, position: 3 },
                    ],
                    comments: [],
                    attachments: [],
                    createdBy: toId(actor.id) || new ObjectId(),
                    createdAt: now,
                    updatedAt: now,
                };
                await kanbanCards.insertOne(cardDoc);
                kanbanCardId = cardDoc._id;
            }

            // 2. Tạo Calendar Event trên lịch của IT Member phụ trách
            const eventDoc = {
                _id: new ObjectId(),
                title: `Triển khai License ${licenseName} - ${customer.companyName || ''}`,
                description: `Hạn hoàn thành kích hoạt license cho ${customer.companyName || ''}. IT phụ trách: ${member.fullName || ''}.`,
                categoryId: null,
                category: { name: 'Triển Khai Bản Quyền', color: '#7367F0' },
                startTime: now,
                endTime: new Date(now.getTime() + 2 * 3600000),
                isAllDay: false,
                location: customer.address || 'Hỗ trợ từ xa / Online',
                meetingUrl: null,
                recurrenceRule: 'NONE',
                recurrenceEnd: null,
                relatedType: 'LICENSE',
                relatedId: toId(requestId),
                attendees: [
                    { userId: toId(member._id) || new ObjectId(), name: member.fullName || '', status: 'ACCEPTED', createdAt: now },
                ],
                reminders: [],
                createdBy: toId(actor.id) || new ObjectId(),
                createdAt: now,
                updatedAt: now,
            };
            await calendarEvents.insertOne(eventDoc);
            calendarEventId = eventDoc._id;
        } catch (e) {
            console.error('[PoolLicense] Error creating Kanban/Calendar integration:', e.message);
        }

        return { kanbanCardId, calendarEventId };
    }

    /**
     * 6. Kịch bản A — Admin xuất Key từ Pool cho IT Member (Chuyển Key thành 'Allocated')
     */
    async function allocateKeyToRequest(requestId, digitalAssetId, keyId, actor) {
        const role = (actor.role || '').toUpperCase();
        const canAllocate = await checkUserPermission(db, actor.id, 'license.allocate_key');
        if (!canAllocate && !['SUPER_ADMIN', 'ADMIN'].includes(role)) {
            throw new Error('Bạn không có quyền cấp Key từ Pool (license.allocate_key)!');
        }

        const rId = toId(requestId);
        const aId = toId(digitalAssetId);
        const kId = toId(keyId);
        if (!rId || !aId || !kId) throw new Error('Tham số không hợp lệ');

        const reqDoc = await licenseRequests.findOne({ _id: rId });
        if (!reqDoc) throw new Error('Không tìm thấy yêu cầu');
        if (!reqDoc.assignedMemberId) {
            throw new Error('Yêu cầu chưa được phân công IT Member!');
        }

        const asset = await digitalAssets.findOne({ _id: aId });
        if (!asset) throw new Error('Không tìm thấy tài sản trong kho');

        const keyIndex = (asset.keyPool || []).findIndex(
            (k) => String(k.keyId) === String(kId) && normalizeStatus(k.status) === 'Available'
        );
        if (keyIndex === -1) {
            throw new Error('Key này không khả dụng trong Pool (hoặc đã bị cấp cho người khác)!');
        }

        const targetKey = asset.keyPool[keyIndex];
        const rawDecrypted = decrypt(targetKey.encryptedKey);
        const masked = maskKey(rawDecrypted);

        const member = await users.findOne({ _id: reqDoc.assignedMemberId });
        const customer = await crmCustomers.findOne({ _id: reqDoc.customerId });
        const now = new Date();
        const expiryDate = asset.expiryDate || new Date(now.getTime() + 365 * 86400000);

        // Khóa Key sang 'Allocated'. Điều kiện "key còn rảnh" nằm TRONG filter
        // nên hai lệnh song song không thể cùng ghi một key — xem
        // availableKeyFilter ở đầu file. findIndex phía trên vẫn giữ để báo lỗi
        // sớm với thông điệp rõ hơn, nhưng nó KHÔNG phải chốt chặn.
        const allocRes = await digitalAssets.updateOne(
            { _id: aId, ...availableKeyFilter(kId) },
            {
                $set: {
                    'keyPool.$.status': 'Allocated',
                    'keyPool.$.assignedToMemberId': reqDoc.assignedMemberId,
                    'keyPool.$.assignedToMemberName': member?.fullName || reqDoc.assignedMemberName,
                    'keyPool.$.customerId': reqDoc.customerId,
                    'keyPool.$.customerName': reqDoc.customerName,
                    'keyPool.$.allocatedAt': now,
                    'keyPool.$.assignedBy': toId(actor.id),
                    'keyPool.$.assignedByName': actor.name,
                    'keyPool.$.expiryDate': expiryDate,
                    updatedAt: now,
                },
            }
        );

        // Không khớp = lệnh khác vừa giữ key này. Phải chặn TRƯỚC khi sinh thẻ
        // Kanban, sự kiện lịch và cập nhật CRM, nếu không sẽ để lại rác.
        if (allocRes.matchedCount === 0) throw keyTakenError();

        // Tích hợp CRM - Kanban - Calendar (Mục 1.5)
        const { kanbanCardId, calendarEventId } = await createKanbanAndCalendar(
            customer || { companyName: reqDoc.customerName },
            member || { _id: reqDoc.assignedMemberId, fullName: reqDoc.assignedMemberName },
            asset.name,
            expiryDate,
            actor,
            rId
        );

        // Cập nhật CRM Customer assignedTo sang IT Member
        if (customer) {
            await crmCustomers.updateOne(
                { _id: customer._id },
                { $set: { assignedTo: reqDoc.assignedMemberId, updatedAt: now } }
            );
        }

        await licenseRequests.updateOne(
            { _id: rId },
            {
                $set: {
                    digitalAssetId: aId,
                    licenseName: asset.name,
                    allocatedKeyId: kId,
                    allocatedKeyMasked: masked,
                    status: 'KEY_ALLOCATED',
                    expiryDate,
                    kanbanCardId,
                    calendarEventId,
                    updatedAt: now,
                },
            }
        );

        // Báo cho IT Member
        notifyUser(reqDoc.assignedMemberId, 'key_allocated_to_you', {
            title: 'Admin đã xuất Key từ Pool cho bạn!',
            requestId: String(rId),
            code: reqDoc.code,
            customerName: reqDoc.customerName,
            licenseName: asset.name,
            maskedKey: masked,
        });

        await audit({
            assetId: aId,
            action: 'POOL_KEY_ALLOCATED',
            actorId: actor.id,
            actorName: actor.name,
            targetUserId: reqDoc.assignedMemberId,
            targetUserName: member?.fullName,
            metadata: { requestId: String(rId), customerName: reqDoc.customerName, assetName: asset.name },
        });

        return {
            success: true,
            status: 'KEY_ALLOCATED',
            maskedKey: masked,
            assetName: asset.name,
        };
    }

    /**
     * 7. Kịch bản B — Luồng thay thế: Admin trực tiếp điều phối (Gộp thao tác)
     * Vừa chọn Khách hàng, vừa chọn IT Member, vừa xuất Key từ Pool trên cùng 1 màn hình.
     */
    async function directDispatch(data, actor) {
        const role = (actor.role || '').toUpperCase();
        const canAllocate = await checkUserPermission(db, actor.id, 'license.allocate_key');
        if (!canAllocate && !['SUPER_ADMIN', 'ADMIN'].includes(role)) {
            throw new Error('Bạn không có quyền thực hiện cấp Key điều phối trực tiếp (license.allocate_key)!');
        }

        const { customerId, memberId, digitalAssetId, keyId, note } = data;

        const cId = toId(customerId);
        const mId = toId(memberId);
        const aId = toId(digitalAssetId);
        const kId = toId(keyId);
        if (!cId || !mId || !aId || !kId) throw new Error('Thiếu thông tin điều phối bắt buộc');

        const customer = await crmCustomers.findOne({ _id: cId });
        if (!customer) throw new Error('Không tìm thấy khách hàng');

        const member = await users.findOne({ _id: mId });
        if (!member) throw new Error('Không tìm thấy nhân viên IT');

        const asset = await digitalAssets.findOne({ _id: aId });
        if (!asset) throw new Error('Không tìm thấy bản quyền trong kho');

        const keyIndex = (asset.keyPool || []).findIndex(
            (k) => String(k.keyId) === String(kId) && normalizeStatus(k.status) === 'Available'
        );
        if (keyIndex === -1) {
            throw new Error('Key đã chọn không khả dụng trong Pool!');
        }

        const targetKey = asset.keyPool[keyIndex];
        const rawDecrypted = decrypt(targetKey.encryptedKey);
        const masked = maskKey(rawDecrypted);

        const now = new Date();
        const expiryDate = asset.expiryDate || new Date(now.getTime() + 365 * 86400000);
        const count = await licenseRequests.countDocuments();
        const code = `REQ-${now.getFullYear()}-${String(count + 1).padStart(4, '0')}`;

        // 1. Khóa Key sang 'Allocated' — cùng chốt nguyên tử như Kịch bản A
        const dispatchRes = await digitalAssets.updateOne(
            { _id: aId, ...availableKeyFilter(kId) },
            {
                $set: {
                    'keyPool.$.status': 'Allocated',
                    'keyPool.$.assignedToMemberId': mId,
                    'keyPool.$.assignedToMemberName': member.fullName,
                    'keyPool.$.customerId': cId,
                    'keyPool.$.customerName': customer.companyName,
                    'keyPool.$.allocatedAt': now,
                    'keyPool.$.assignedBy': toId(actor.id),
                    'keyPool.$.assignedByName': actor.name,
                    'keyPool.$.expiryDate': expiryDate,
                    updatedAt: now,
                },
            }
        );

        if (dispatchRes.matchedCount === 0) throw keyTakenError();

        const rId = new ObjectId();

        // 2. Tự động tạo Kanban & Calendar
        const { kanbanCardId, calendarEventId } = await createKanbanAndCalendar(
            customer,
            member,
            asset.name,
            expiryDate,
            actor,
            rId
        );

        // 3. Cập nhật CRM Customer assignedTo
        await crmCustomers.updateOne(
            { _id: cId },
            { $set: { assignedTo: mId, updatedAt: now } }
        );

        // 4. Tạo bản ghi LicenseRequest trạng thái 'KEY_ALLOCATED' (Kịch bản B)
        const reqDoc = {
            _id: rId,
            code,
            customerId: cId,
            customerName: customer.companyName,
            customerCode: customer.code || null,
            digitalAssetId: aId,
            licenseName: asset.name,
            requestType: 'NEW',
            status: 'KEY_ALLOCATED',
            scenario: 'SCENARIO_B',
            assignedMemberId: mId,
            assignedMemberName: member.fullName,
            assignedBy: toId(actor.id),
            assignedByName: actor.name,
            assignedByRole: 'Admin',
            reassignHistory: [],
            allocatedKeyId: kId,
            allocatedKeyMasked: masked,
            expiryDate,
            activatedAt: null,
            kanbanCardId: toId(kanbanCardId),
            calendarEventId: toId(calendarEventId),
            note: note || '[Kịch bản B] Admin điều phối trực tiếp',
            createdAt: now,
            updatedAt: now,
        };

        await licenseRequests.insertOne(reqDoc);

        // Báo cho IT Member
        notifyUser(mId, 'key_allocated_to_you', {
            title: 'Admin đã xuất Key từ Pool cho bạn (Kịch bản B)!',
            requestId: String(rId),
            code: reqDoc.code,
            customerName: reqDoc.customerName,
            licenseName: asset.name,
            maskedKey: masked,
        });

        await audit({
            assetId: aId,
            action: 'DIRECT_DISPATCH_COMPLETED',
            actorId: actor.id,
            actorName: actor.name,
            targetUserId: mId,
            targetUserName: member.fullName,
            metadata: { code, customerName: customer.companyName, assetName: asset.name },
        });

        return {
            success: true,
            requestId: String(rId),
            code,
            status: 'KEY_ALLOCATED',
            maskedKey: masked,
        };
    }

    /**
     * 8. Chống xung đột khi Re-assign (Điều chuyển nhân sự - Mục 1.5 Docs/assets.md)
     * Chuyển quyền CRM/Kanban sang IT Member mới, gửi thông báo cho IT Lead và Member cũ.
     */
    async function reassignRequest(requestId, newMemberId, actor, reason = '') {
        const role = (actor.role || '').toUpperCase();
        if (!['SUPER_ADMIN', 'ADMIN', 'IT_LEAD'].includes(role)) {
            throw new Error('Chỉ Admin hoặc IT Lead mới có quyền điều chuyển nhân sự!');
        }

        const rId = toId(requestId);
        const newMId = toId(newMemberId);
        if (!rId || !newMId) throw new Error('requestId hoặc newMemberId không hợp lệ');

        const reqDoc = await licenseRequests.findOne({ _id: rId });
        if (!reqDoc) throw new Error('Không tìm thấy yêu cầu');

        const oldMemberId = reqDoc.assignedMemberId;
        const oldMemberName = reqDoc.assignedMemberName;

        if (String(oldMemberId) === String(newMId)) {
            throw new Error('Nhân sự mới trùng với nhân sự đang phụ trách hiện tại');
        }

        const newMember = await users.findOne({ _id: newMId });
        if (!newMember) throw new Error('Không tìm thấy nhân sự mới');

        const now = new Date();
        const historyEntry = {
            previousMemberId: oldMemberId,
            previousMemberName: oldMemberName,
            newMemberId: newMId,
            newMemberName: newMember.fullName,
            changedBy: actor.id,
            changedByName: actor.name,
            changedAt: now,
            reason: reason || 'Điều chuyển công việc',
        };

        // 1. Cập nhật License Request
        await licenseRequests.updateOne(
            { _id: rId },
            {
                $set: {
                    assignedMemberId: newMId,
                    assignedMemberName: newMember.fullName,
                    updatedAt: now,
                },
                $push: { reassignHistory: historyEntry },
            }
        );

        // 2. Chuyển quyền CRM Customer
        if (reqDoc.customerId) {
            await crmCustomers.updateOne(
                { _id: reqDoc.customerId },
                { $set: { assignedTo: newMId, updatedAt: now } }
            );
        }

        // 3. Chuyển Kanban Card assignees
        if (reqDoc.kanbanCardId) {
            await kanbanCards.updateOne(
                { _id: reqDoc.kanbanCardId },
                { $set: { assignees: [newMember.fullName], updatedAt: now } }
            );
        }

        // 4. Nếu key đã Allocated, cập nhật assignedTo trong keyPool
        if (reqDoc.digitalAssetId && reqDoc.allocatedKeyId) {
            await digitalAssets.updateOne(
                { _id: reqDoc.digitalAssetId, 'keyPool.keyId': reqDoc.allocatedKeyId },
                {
                    $set: {
                        'keyPool.$.assignedToMemberId': newMId,
                        'keyPool.$.assignedToMemberName': newMember.fullName,
                        updatedAt: now,
                    },
                }
            );
        }

        // 5. Gửi thông báo cho IT Member cũ
        if (oldMemberId) {
            notifyUser(oldMemberId, 'reassigned_removed', {
                title: 'Công việc đã được điều chuyển sang người khác',
                requestId: String(rId),
                code: reqDoc.code,
                customerName: reqDoc.customerName,
                newMemberName: newMember.fullName,
                reason,
            });
        }

        // 6. Gửi thông báo cho IT Member mới
        notifyUser(newMId, 'reassigned_assigned', {
            title: 'Bạn được tiếp nhận bàn giao khách hàng',
            requestId: String(rId),
            code: reqDoc.code,
            customerName: reqDoc.customerName,
            previousMemberName: oldMemberName,
        });

        // 7. Gửi thông báo cho IT Lead
        const itLeads = await users.find({
            role: 'IT_LEAD',
            status: 'ACTIVE',
        }).toArray();
        for (const lead of itLeads) {
            notifyUser(lead._id, 'reassigned_notice_to_lead', {
                title: `Admin đã điều chuyển nhân sự xử lý [${reqDoc.code}]`,
                requestId: String(rId),
                customerName: reqDoc.customerName,
                from: oldMemberName,
                to: newMember.fullName,
            });
        }

        await audit({
            assetId: reqDoc.digitalAssetId,
            action: 'REASSIGN_COMPLETED',
            actorId: actor.id,
            actorName: actor.name,
            targetUserId: newMId,
            targetUserName: newMember.fullName,
            metadata: { from: oldMemberName, to: newMember.fullName, reason },
        });

        return {
            success: true,
            previousMemberName: oldMemberName,
            newMemberName: newMember.fullName,
        };
    }

    /**
     * 9. Kích hoạt & Đối soát (IT Member thực hiện)
     * Cập nhật Key sang 'Active', cập nhật yêu cầu sang 'ACTIVE'/'COMPLETED'.
     */
    async function activateLicense(requestId, actor) {
        const rId = toId(requestId);
        if (!rId) throw new Error('requestId không hợp lệ');

        const reqDoc = await licenseRequests.findOne({ _id: rId });
        if (!reqDoc) throw new Error('Không tìm thấy yêu cầu');

        const role = (actor.role || '').toUpperCase();
        const isAdminOrLead = ['SUPER_ADMIN', 'ADMIN', 'IT_LEAD', 'DEPT_MANAGER'].includes(role);
        const canExecute = await checkUserPermission(db, actor.id, 'license.execute');
        if (!canExecute && !isAdminOrLead) {
            throw new Error('Bạn không có quyền kích hoạt / đăng ký Key cho khách (license.execute)!');
        }

        // IT Member chỉ được kích hoạt cho yêu cầu của mình; Admin/IT Lead kích hoạt được mọi yêu cầu
        if (!isAdminOrLead && reqDoc.assignedMemberId && String(reqDoc.assignedMemberId) !== String(actor.id)) {
            throw new Error('Bạn không phải nhân sự được giao phụ trách yêu cầu này!');
        }

        if (reqDoc.status !== 'KEY_ALLOCATED') {
            throw new Error(`Yêu cầu đang ở trạng thái ${reqDoc.status}, không thể kích hoạt!`);
        }

        const now = new Date();

        // Cập nhật Key trong Pool sang 'Active'
        if (reqDoc.digitalAssetId && reqDoc.allocatedKeyId) {
            const digId = toId(reqDoc.digitalAssetId);
            const keyOid = toId(reqDoc.allocatedKeyId);
            if (digId && keyOid) {
                await digitalAssets.updateOne(
                    { _id: digId, 'keyPool.keyId': keyOid },
                    {
                        $set: {
                            'keyPool.$.status': 'Active',
                            'keyPool.$.activatedAt': now,
                            updatedAt: now,
                        },
                    }
                );
            }
        }

        // Cập nhật Kanban Card hoàn thành
        if (reqDoc.kanbanCardId) {
            try {
                const kId = toId(reqDoc.kanbanCardId);
                if (kId) {
                    await kanbanCards.updateOne(
                        { _id: kId },
                        {
                            $set: {
                                isCompleted: true,
                                completedAt: now,
                                updatedAt: now,
                            },
                        }
                    );
                }
            } catch (kErr) {
                console.warn('[PoolLicense] Bỏ qua lỗi cập nhật kanban card khi kích hoạt:', kErr.message);
            }
        }

        // Cập nhật License Request
        await licenseRequests.updateOne(
            { _id: rId },
            {
                $set: {
                    status: 'ACTIVE',
                    activatedAt: now,
                    updatedAt: now,
                },
            }
        );

        await audit({
            assetId: reqDoc.digitalAssetId,
            action: 'LICENSE_ACTIVATED',
            actorId: actor.id,
            actorName: actor.name,
            targetUserId: reqDoc.customerId,
            targetUserName: reqDoc.customerName,
            metadata: { code: reqDoc.code, licenseName: reqDoc.licenseName },
        });

        return {
            success: true,
            status: 'ACTIVE',
            activatedAt: now,
        };
    }

    /**
     * 10. Thu hồi Key về Pool (Returned -> Available)
     * Độc quyền Admin: thu hồi Key đang ở trạng thái 'Allocated' từ tay IT Member để trả về lại kho.
     */
    async function returnKeyToPool(requestId, actor, reason = '') {
        const role = (actor.role || '').toUpperCase();
        const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(role);
        const canRevoke = await checkUserPermission(db, actor.id, 'license.renew_revoke');
        if (!canRevoke && !isAdmin) {
            throw new Error('Bạn không có quyền thu hồi / gia hạn License (license.renew_revoke)!');
        }

        const rId = toId(requestId);
        if (!rId) throw new Error('requestId không hợp lệ');

        const reqDoc = await licenseRequests.findOne({ _id: rId });
        if (!reqDoc) throw new Error('Không tìm thấy yêu cầu');

        if (!reqDoc.allocatedKeyId || !reqDoc.digitalAssetId) {
            throw new Error('Yêu cầu này chưa được cấp Key từ Pool!');
        }

        const now = new Date();

        // Trả Key trong Pool về 'Available'
        await digitalAssets.updateOne(
            { _id: reqDoc.digitalAssetId, 'keyPool.keyId': reqDoc.allocatedKeyId },
            {
                $set: {
                    'keyPool.$.status': 'Available',
                    'keyPool.$.assignedToMemberId': null,
                    'keyPool.$.assignedToMemberName': null,
                    'keyPool.$.customerId': null,
                    'keyPool.$.customerName': null,
                    'keyPool.$.allocatedAt': null,
                    'keyPool.$.note': `Đã thu hồi về Pool lúc ${now.toLocaleDateString('vi-VN')}. Lý do: ${reason}`,
                    updatedAt: now,
                },
            }
        );

        // Cập nhật Request sang 'RETURNED'
        await licenseRequests.updateOne(
            { _id: rId },
            {
                $set: {
                    status: 'RETURNED',
                    allocatedKeyId: null,
                    allocatedKeyMasked: null,
                    note: `${reqDoc.note || ''}\n[Admin thu hồi về Pool]: ${reason}`.trim(),
                    updatedAt: now,
                },
            }
        );

        // Báo cho IT Member biết
        if (reqDoc.assignedMemberId) {
            notifyUser(reqDoc.assignedMemberId, 'key_returned_notice', {
                title: 'Admin đã thu hồi Key đã cấp về kho Pool',
                requestId: String(rId),
                code: reqDoc.code,
                reason,
            });
        }

        await audit({
            assetId: reqDoc.digitalAssetId,
            action: 'KEY_RETURNED_TO_POOL',
            actorId: actor.id,
            actorName: actor.name,
            metadata: { requestId: String(rId), reason },
        });

        return {
            success: true,
            status: 'RETURNED',
        };
    }

    /**
     * 11. Giải mã xem Key thật (IT Member phụ trách hoặc Admin)
     */
    async function revealRequestKey(requestId, actor) {
        const rId = toId(requestId);
        if (!rId) throw new Error('requestId không hợp lệ');

        const reqDoc = await licenseRequests.findOne({ _id: rId });
        if (!reqDoc) throw new Error('Không tìm thấy yêu cầu');

        const role = (actor.role || '').toUpperCase();
        const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(role);

        // Dùng AssetError để route trả đúng mã: trước đây cả bốn trường hợp dưới
        // đây đều ném Error thường nên bị trả thành HTTP 500. Người dùng bị chặn
        // vì thiếu quyền, hay bấm xem key của yêu cầu chưa được cấp key, đều
        // nhận "lỗi máy chủ" và giao diện không hiện được lý do.
        if (!isAdmin && String(reqDoc.assignedMemberId) !== String(actor.id)) {
            throw new AssetError('Bạn không có quyền xem Key của yêu cầu này!', 403);
        }

        if (!reqDoc.digitalAssetId || !reqDoc.allocatedKeyId) {
            throw new AssetError('Yêu cầu này chưa được cấp Key từ kho Pool', 409);
        }

        const asset = await digitalAssets.findOne({ _id: reqDoc.digitalAssetId });
        if (!asset) throw new AssetError('Không tìm thấy tài sản trong kho', 404);

        const keyItem = (asset.keyPool || []).find(
            (k) => String(k.keyId) === String(reqDoc.allocatedKeyId)
        );
        // Dữ liệu lệch: yêu cầu ghi là có key nhưng kho của tài sản đó không có.
        // Nêu rõ cả hai id để người sửa dữ liệu biết tra ở đâu.
        if (!keyItem) {
            throw new AssetError(
                `Key của yêu cầu này không còn trong kho của "${asset.name}" `
                + '— dữ liệu kho key và yêu cầu không khớp, cần đối soát lại',
                409,
            );
        }

        const rawKey = decrypt(keyItem.encryptedKey);

        await audit({
            assetId: reqDoc.digitalAssetId,
            action: 'POOL_KEY_REVEALED',
            actorId: actor.id,
            actorName: actor.name,
            metadata: { requestId: String(rId), code: reqDoc.code },
        });

        return {
            key: rawKey,
            masked: maskKey(rawKey),
            licenseName: asset.name,
        };
    }

    /**
     * 12. Danh sách Yêu cầu License (Lọc theo Data Scope & Role)
     */
    async function getLicenseRequests(filter = {}, actor) {
        const role = (actor.role || '').toUpperCase();
        const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(role);
        const isCustomer = role === 'CUSTOMER' || actor.userType === 'CUSTOMER';

        const { dataScope, isSuperAdmin } = await getUserEffectivePermissions(db, actor.id);

        const q = {};

        if (filter.status && filter.status !== 'ALL') {
            q.status = filter.status;
        }

        if (filter.requestType && filter.requestType !== 'ALL') {
            q.requestType = filter.requestType;
        }

        if (isCustomer) {
            // Khách hàng chỉ xem của chính họ
            const cust = await crmCustomers.findOne({
                $or: [{ email: actor.email }, { 'contacts.email': actor.email }],
            });
            if (cust) q.customerId = cust._id;
            else q.customerId = toId(actor.id);
        } else if (!isSuperAdmin && !isAdmin && dataScope === 'ASSIGNED') {
            // Data Scope: ASSIGNED (WHERE assignedMemberId = current_user_id)
            q.$or = [
                { assignedMemberId: toId(actor.id) },
                { itLeadId: toId(actor.id) },
                { createdBy: toId(actor.id) },
            ];
        }
        // Admin và IT Lead (Data Scope DEPARTMENT/ALL) xem toàn bộ phòng ban / hệ thống

        const rows = await licenseRequests.find(q).sort({ createdAt: -1 }).toArray();

        return rows.map((r) => ({
            id: String(r._id),
            code: r.code,
            customerId: String(r.customerId),
            customerName: r.customerName,
            customerCode: r.customerCode,
            digitalAssetId: r.digitalAssetId ? String(r.digitalAssetId) : null,
            licenseName: r.licenseName,
            requestType: r.requestType,
            status: r.status,
            scenario: r.scenario,
            assignedMemberId: r.assignedMemberId ? String(r.assignedMemberId) : null,
            assignedMemberName: r.assignedMemberName,
            assignedBy: r.assignedBy ? String(r.assignedBy) : null,
            assignedByName: r.assignedByName,
            assignedByRole: r.assignedByRole,
            reassignHistory: r.reassignHistory || [],
            allocatedKeyId: r.allocatedKeyId ? String(r.allocatedKeyId) : null,
            allocatedKeyMasked: r.allocatedKeyMasked,
            expiryDate: r.expiryDate,
            activatedAt: r.activatedAt,
            kanbanCardId: r.kanbanCardId ? String(r.kanbanCardId) : null,
            calendarEventId: r.calendarEventId ? String(r.calendarEventId) : null,
            note: r.note,
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
        }));
    }

    return {
        getPoolSummary,
        getPoolKeys,
        importKeysToPool,
        createLicenseRequest,
        assignMemberToRequest,
        allocateKeyToRequest,
        directDispatch,
        reassignRequest,
        activateLicense,
        returnKeyToPool,
        revealRequestKey,
        getLicenseRequests,
    };
}

module.exports = { poolLicenseService };
