const express = require('express');
const { getClient } = require('../db/mongo');
const { assetService, AssetError, toId } = require('../services/assets');
const { poolLicenseService } = require('../services/poolLicense');
const { decrypt, maskKey, isConfigured } = require('../services/assetCrypto');
const { blockInDemo, isDemoMode, userIdFromRequest } = require('../middleware/auth');

/**
 * Kho tài sản: thiết bị vật lý, tài sản số và Kho Key / License (Pool Key).
 *
 * Nghiệp vụ nằm ở `services/assets.js` và `services/poolLicense.js`; file này lo kiểm tra quyền,
 * dựng response và xử lý các luồng cấp phát tập trung (Push model) theo Docs/assets.md.
 */
module.exports = function (db, io) {
    const router = express.Router();
    const svc = assetService(db);
    const poolSvc = poolLicenseService(db, io);
    const users = db.collection('users');
    const crmCustomers = db.collection('crmCustomers');
    const hardwareAssets = db.collection('hardwareAssets');

    function canModifyHardware(item, actor) {
        if (['SUPER_ADMIN', 'ADMIN'].includes(actor?.role)) return true;
        if (!item?.createdAt) return true;
        const diffMs = Date.now() - new Date(item.createdAt).getTime();
        return diffMs <= 3 * 24 * 60 * 60 * 1000;
    }

    /** Bọc handler async: lỗi nghiệp vụ ra đúng status, lỗi lạ thì 500 + log. */
    const handle = (fn) => async (req, res) => {
        try {
            await fn(req, res);
        } catch (err) {
            if (err instanceof AssetError) {
                return res.status(err.status).json({ error: err.message });
            }
            // Trùng khóa: assetCode / serialNumber đã tồn tại
            if (err.code === 11000) {
                const field = Object.keys(err.keyPattern || {})[0] || 'giá trị';

                return res.status(409).json({ error: `Trùng ${field}, đã có tài sản khác dùng giá trị này` });
            }
            console.error('[assets]', err);
            res.status(500).json({ error: err.message });
        }
    };

    /**
     * Người thao tác, lấy từ `actorId` client gửi lên.
     *
     * CẢNH BÁO: đây KHÔNG phải xác thực thật. Token của hệ thống chưa được ký
     * (MONGODB.md mục 7) nên client khai gì thì tin nấy. Hàm này chặn được thao
     * tác sai vai trò do nhầm lẫn, không chặn được người cố tình giả mạo.
     * Xem Docs/danh-gia-dac-ta-tai-san-so.md mục 2.1.
     */
    async function requireActor(req, roles = null) {
        const tokenUserId = userIdFromRequest(req);
        const actorId = toId(tokenUserId || req.body?.actorId || req.query?.actorId || req.headers?.['x-user-id'] || req.user?._id || req.user?.id);
        const actorEmail = String(req.headers?.['x-user-email'] || '').trim();

        let u = null;
        if (actorId) {
            u = await users.findOne(
                { _id: actorId },
                { projection: { fullName: 1, role: 1, status: 1, email: 1, userType: 1, tags: 1 } },
            );
        }
        // Fallback theo email nếu DB vừa được nạp lại (ObjectId mới) mà trình duyệt vẫn giữ session cũ
        if (!u && actorEmail) {
            u = await users.findOne(
                { email: new RegExp(`^${actorEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
                { projection: { fullName: 1, role: 1, status: 1, email: 1, userType: 1, tags: 1 } },
            );
        }
        if (!u) {
            throw new AssetError('Phiên đăng nhập đã hết hạn hoặc tài khoản không tồn tại, vui lòng đăng xuất và đăng nhập lại', 401);
        }
        if (u.status !== 'ACTIVE') throw new AssetError('Tài khoản đang bị khóa', 403);

        if (roles && !roles.includes(u.role)) {
            throw new AssetError(
                `Chỉ ${roles.join(' / ')} mới được thực hiện thao tác này (bạn đang là ${u.role})`,
                403,
            );
        }

        return {
            id: u._id,
            name: u.fullName,
            role: u.role,
            email: u.email,
            userType: u.userType || (u.role === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL'),
            tags: u.tags || [],
        };
    }

    const IT_ROLES = ['SUPER_ADMIN', 'ADMIN'];

    const escapeRx = (s) => String(s).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // -----------------------------------------------------------------------
    // Hình dạng dữ liệu trả về
    // -----------------------------------------------------------------------

    const mapPhysical = (p) => ({
        id: String(p._id),
        assetCode: p.assetCode,
        serialNumber: p.serialNumber,
        name: p.name,
        category: p.category,
        specs: p.specs,
        // Chỉ báo CÓ key OEM hay không — không bao giờ kèm bản mã trong danh sách
        bundledOemLicense: {
            hasOem: !!(p.bundledOemLicense && p.bundledOemLicense.hasOem),
            osName: (p.bundledOemLicense && p.bundledOemLicense.osName) || null,
            hasStoredKey: !!(p.bundledOemLicense && p.bundledOemLicense.encryptedKey),
        },
        condition: p.condition,
        status: p.status,
        currentHolderId: p.currentHolderId ? String(p.currentHolderId) : null,
        currentHolderName: p.currentHolderName || null,
        assignedAt: p.assignedAt,
        purchaseDate: p.purchaseDate,
        warrantyExpiry: p.warrantyExpiry,
        cost: p.cost ? Number(p.cost.toString()) : 0,
        note: p.note,
        updatedAt: p.updatedAt,
    });

    /**
     * Tài sản số. KHÔNG trả `encryptedSecret` và `encryptedKey` ra ngoài — kể cả
     * dạng bản mã. Muốn xem thì gọi reveal-secret và chịu ghi log.
     */
    const mapDigital = (d) => ({
        id: String(d._id),
        parentAssetId: d.parentAssetId ? String(d.parentAssetId) : null,
        isContainerOnly: !!d.isContainerOnly,
        name: d.name,
        provider: d.provider,
        packagingType: d.packagingType,
        fulfillmentMethod: d.fulfillmentMethod,
        bindingTarget: d.bindingTarget,
        isKeyReusable: d.isKeyReusable !== false,
        totalSeats: d.totalSeats === null || d.totalSeats === undefined ? null : d.totalSeats,
        usedSeats: d.usedSeats || 0,
        availableSeats: d.totalSeats === null || d.totalSeats === undefined
            ? null
            : Math.max(d.totalSeats - (d.usedSeats || 0), 0),
        loginIdentifier: d.loginIdentifier || null,
        hasSecret: !!d.encryptedSecret,
        keyPool: (d.keyPool || []).map((k) => ({
            keyId: String(k.keyId),
            status: k.status,
            label: k.label || null,
            assignedToAssignmentId: k.assignedToAssignmentId ? String(k.assignedToAssignmentId) : null,
        })),
        keyStats: (d.keyPool || []).reduce(
            (acc, k) => ({ ...acc, [k.status]: (acc[k.status] || 0) + 1 }),
            { available: 0, assigned: 0, burned: 0 },
        ),
        physicalStorageLocation: d.physicalStorageLocation || null,
        recoveryEmail: d.recoveryEmail || null,
        has2FA: !!d.has2FA,
        twoFactorNote: d.twoFactorNote || null,
        requiresPasswordRotation: !!d.requiresPasswordRotation,
        cost: d.cost ? Number(d.cost.toString()) : 0,
        currency: d.currency || 'VND',
        billingCycle: d.billingCycle,
        expiryDate: d.expiryDate,
        autoRenew: !!d.autoRenew,
        daysToExpiry: d.expiryDate
            ? Math.ceil((new Date(d.expiryDate) - new Date()) / 86400000)
            : null,
        status: d.status,
        ownerId: String(d.ownerId),
        note: d.note,
        updatedAt: d.updatedAt,
    });

    // =======================================================================
    // THIẾT BỊ VẬT LÝ
    // =======================================================================

    // GET /api/assets/physical
    router.get('/physical', handle(async (req, res) => {
        const { status, category, holderId, search, page = 1, limit = 50 } = req.query;
        const pageNum = Math.max(parseInt(page, 10) || 1, 1);
        const limitNum = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

        const filter = {};
        if (status && status !== 'ALL') filter.status = status;
        if (category && category !== 'ALL') filter.category = category;
        if (holderId) filter.currentHolderId = toId(holderId);
        if (search && search.trim()) {
            const rx = new RegExp(escapeRx(search), 'i');
            filter.$or = [{ assetCode: rx }, { name: rx }, { serialNumber: rx }, { currentHolderName: rx }];
        }

        const [rows, total] = await Promise.all([
            svc.physicalAssets.find(filter).sort({ updatedAt: -1 })
                .skip((pageNum - 1) * limitNum).limit(limitNum).toArray(),
            svc.physicalAssets.countDocuments(filter),
        ]);

        res.json({
            data: rows.map(mapPhysical),
            pagination: { total, page: pageNum, limit: limitNum },
        });
    }));

    // POST /api/assets/physical — Luồng 1
    router.post('/physical', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const doc = await svc.createPhysicalAsset(req.body, actor);
        res.status(201).json(mapPhysical(doc));
    }));

    // GET /api/assets/physical/:id — chi tiết + lịch sử luân chuyển
    router.get('/physical/:id', handle(async (req, res) => {
        const id = toId(req.params.id);
        if (!id) throw new AssetError('id không hợp lệ');

        const p = await svc.physicalAssets.findOne({ _id: id });
        if (!p) throw new AssetError('Không tìm thấy thiết bị', 404);

        // Toàn bộ phiếu từng gắn với máy này, kể cả đã thu hồi (Quy tắc 6)
        const history = await svc.assignments.find({ physicalAssetId: id })
            .sort({ assignedAt: -1 }).toArray();

        const digIds = [...new Set(history.filter((h) => h.digitalAssetId)
            .map((h) => String(h.digitalAssetId)))].map(toId);
        const digs = digIds.length
            ? await svc.digitalAssets.find({ _id: { $in: digIds } },
                { projection: { name: 1, provider: 1 } }).toArray()
            : [];
        const digName = new Map(digs.map((d) => [String(d._id), d.name]));

        res.json({
            ...mapPhysical(p),
            history: history.map((h) => ({
                id: String(h._id),
                assignmentType: h.assignmentType,
                employeeId: String(h.employeeId),
                employeeName: h.employeeName,
                digitalAssetName: h.digitalAssetId ? digName.get(String(h.digitalAssetId)) || null : null,
                status: h.status,
                assignedAt: h.assignedAt,
                revokedAt: h.revokedAt,
                revokeReason: h.revokeReason,
                handoverConditionNote: h.handoverConditionNote,
                returnConditionNote: h.returnConditionNote,
            })),
        });
    }));

    // PUT /api/assets/physical/:id
    router.put('/physical/:id', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const id = toId(req.params.id);
        if (!id) throw new AssetError('id không hợp lệ');

        // Không cho sửa tay những field do nghiệp vụ cấp phát quản lý
        const FORBIDDEN = ['status', 'currentHolderId', 'currentHolderName', 'assignedAt'];
        const touched = FORBIDDEN.filter((f) => f in req.body);
        if (touched.length > 0) {
            throw new AssetError(
                `Không sửa trực tiếp ${touched.join(', ')} — dùng API bàn giao / thu hồi`,
            );
        }

        const $set = { updatedAt: new Date() };
        for (const f of ['name', 'category', 'specs', 'condition', 'note', 'assetCode', 'serialNumber']) {
            if (f in req.body) $set[f] = req.body[f];
        }
        for (const f of ['purchaseDate', 'warrantyExpiry']) {
            if (f in req.body) $set[f] = req.body[f] ? new Date(req.body[f]) : null;
        }
        if ('cost' in req.body) {
            const { money } = require('../services/assets');
            $set.cost = money(req.body.cost);
        }

        const r = await svc.physicalAssets.findOneAndUpdate(
            { _id: id }, { $set }, { returnDocument: 'after' },
        );
        if (!r) throw new AssetError('Không tìm thấy thiết bị', 404);

        await svc.audit({
            assetId: id,
            assetKind: 'physical',
            action: 'UPDATE',
            actorId: actor.id,
            actorName: actor.name,
            details: `Cập nhật ${Object.keys($set).filter((k) => k !== 'updatedAt').join(', ')}`,
        });

        res.json(mapPhysical(r));
    }));

    // DELETE /api/assets/physical/:id
    router.delete('/physical/:id', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const id = toId(req.params.id);
        if (!id) throw new AssetError('id không hợp lệ');

        // Chặn xóa khi còn phiếu sống: xóa đi thì phiếu trỏ vào hư không, đúng
        // kiểu rác mà MONGODB.md mục 5 cảnh báo khi mất khóa ngoại.
        const open = await svc.assignments.countDocuments({
            physicalAssetId: id,
            status: { $in: svc.HOLDING_STATUSES },
        });
        if (open > 0) {
            throw new AssetError(
                `Thiết bị còn ${open} phiếu cấp phát chưa thu hồi. Thu hồi hết rồi mới xóa được.`,
                409,
            );
        }

        const p = await svc.physicalAssets.findOne({ _id: id });
        if (!p) throw new AssetError('Không tìm thấy thiết bị', 404);

        await svc.physicalAssets.deleteOne({ _id: id });
        await svc.audit({
            assetId: id,
            assetKind: 'physical',
            action: 'DELETE',
            actorId: actor.id,
            actorName: actor.name,
            details: `Xóa thiết bị ${p.assetCode} — ${p.name}`,
            snapshot: { assetCode: p.assetCode, serialNumber: p.serialNumber, name: p.name },
        });

        // Phiếu lịch sử GIỮ NGUYÊN, không cascade: sổ cái không được xóa (Quy tắc 6)
        res.json({ message: 'Đã xóa thiết bị', historyKept: true });
    }));

    // =======================================================================
    // TÀI SẢN SỐ
    // =======================================================================

    // GET /api/assets/digital
    router.get('/digital', handle(async (req, res) => {
        const { status, provider, bindingTarget, packagingType, expiringInDays, search } = req.query;

        const filter = {};
        if (status && status !== 'ALL') filter.status = status;
        if (provider && provider !== 'ALL') filter.provider = provider;
        if (bindingTarget && bindingTarget !== 'ALL') filter.bindingTarget = bindingTarget;
        if (packagingType && packagingType !== 'ALL') filter.packagingType = packagingType;
        if (expiringInDays) {
            const limit = new Date(Date.now() + Number(expiringInDays) * 86400000);
            filter.expiryDate = { $ne: null, $lte: limit };
        }
        if (search && search.trim()) {
            const rx = new RegExp(escapeRx(search), 'i');
            filter.$or = [{ name: rx }, { provider: rx }, { loginIdentifier: rx }];
        }

        const rows = await svc.digitalAssets.find(filter).sort({ provider: 1, name: 1 }).toArray();
        const mapped = rows.map(mapDigital);

        // Gom theo cây cha-con cho bảng phân cấp ở Tab 2
        const byId = new Map(mapped.map((d) => [d.id, { ...d, children: [] }]));
        const roots = [];
        for (const d of byId.values()) {
            const parent = d.parentAssetId ? byId.get(d.parentAssetId) : null;
            if (parent) parent.children.push(d);
            else roots.push(d);
        }

        res.json({ data: mapped, tree: roots, total: mapped.length });
    }));

    // POST /api/assets/digital — Luồng 1
    router.post('/digital', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const doc = await svc.createDigitalAsset(req.body, actor);
        res.status(201).json(mapDigital(doc));
    }));

    // GET /api/assets/digital/:id
    router.get('/digital/:id', handle(async (req, res) => {
        const id = toId(req.params.id);
        if (!id) throw new AssetError('id không hợp lệ');

        const d = await svc.digitalAssets.findOne({ _id: id });
        if (!d) throw new AssetError('Không tìm thấy tài sản số', 404);

        const open = await svc.assignments
            .find({ digitalAssetId: id })
            .sort({ assignedAt: -1 })
            .limit(200)
            .toArray();

        res.json({
            ...mapDigital(d),
            assignments: open.map((a) => ({
                id: String(a._id),
                employeeId: String(a.employeeId),
                employeeName: a.employeeName,
                assignmentType: a.assignmentType,
                physicalAssetId: a.physicalAssetId ? String(a.physicalAssetId) : null,
                allocatedKeyId: a.allocatedKeyId ? String(a.allocatedKeyId) : null,
                assignedIdentifier: a.assignedIdentifier,
                status: a.status,
                holderReleased: !!a.holderReleased,
                assignedAt: a.assignedAt,
                revokedAt: a.revokedAt,
            })),
        });
    }));

    // PUT /api/assets/digital/:id
    router.put('/digital/:id', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const id = toId(req.params.id);
        if (!id) throw new AssetError('id không hợp lệ');

        const FORBIDDEN = ['usedSeats', 'keyPool', 'status'];
        const touched = FORBIDDEN.filter((f) => f in req.body);
        if (touched.length > 0) {
            throw new AssetError(`Không sửa trực tiếp ${touched.join(', ')} — dùng API cấp phát / thu hồi`);
        }

        const $set = { updatedAt: new Date() };
        for (const f of ['name', 'provider', 'loginIdentifier', 'physicalStorageLocation',
            'recoveryEmail', 'twoFactorNote', 'note', 'billingCycle', 'currency']) {
            if (f in req.body) $set[f] = req.body[f];
        }
        for (const f of ['has2FA', 'autoRenew', 'isKeyReusable']) {
            if (f in req.body) $set[f] = !!req.body[f];
        }
        if ('expiryDate' in req.body) {
            const exp = req.body.expiryDate ? new Date(req.body.expiryDate) : null;
            $set.expiryDate = exp;
            if (exp && exp.getTime() > Date.now()) {
                const cur = await svc.digitalAssets.findOne({ _id: id }, { projection: { status: 1 } });
                if (cur && cur.status === 'expired') {
                    $set.status = 'available';
                }
            }
        }
        if ('cost' in req.body) {
            const { money } = require('../services/assets');
            $set.cost = money(req.body.cost);
        }
        // Đổi mật khẩu gốc xong -> hạ cờ đỏ (Quy tắc 4)
        if (req.body.secret) {
            const { encrypt } = require('../services/assetCrypto');
            $set.encryptedSecret = encrypt(req.body.secret);
            $set.requiresPasswordRotation = false;
        }
        if (req.body.clearPasswordRotationFlag === true) $set.requiresPasswordRotation = false;

        // totalSeats không được nhỏ hơn số chỗ đang dùng
        if ('totalSeats' in req.body) {
            const cur = await svc.digitalAssets.findOne({ _id: id }, { projection: { usedSeats: 1, fulfillmentMethod: 1 } });
            if (!cur) throw new AssetError('Không tìm thấy tài sản số', 404);
            if (cur.fulfillmentMethod === 'discrete_key_pool') {
                throw new AssetError('Kho key rời: số chỗ bằng số key, thêm key để tăng (POST /digital/:id/keys)');
            }
            const next = req.body.totalSeats === null ? null : Number(req.body.totalSeats);
            if (next !== null && next < (cur.usedSeats || 0)) {
                throw new AssetError(`Đang dùng ${cur.usedSeats} chỗ, không hạ tổng số chỗ xuống ${next}`);
            }
            $set.totalSeats = next;
        }

        const r = await svc.digitalAssets.findOneAndUpdate({ _id: id }, { $set }, { returnDocument: 'after' });
        if (!r) throw new AssetError('Không tìm thấy tài sản số', 404);

        await svc.syncDigitalStatus(id);
        await svc.audit({
            assetId: id,
            assetKind: 'digital',
            action: 'UPDATE',
            actorId: actor.id,
            actorName: actor.name,
            details: `Cập nhật ${Object.keys($set).filter((k) => k !== 'updatedAt').join(', ')}`,
        });

        const after = await svc.digitalAssets.findOne({ _id: id });
        res.json(mapDigital(after));
    }));

    // POST /api/assets/digital/:id/keys — nhập thêm key rời vào kho
    router.post('/digital/:id/keys', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const id = toId(req.params.id);
        if (!id) throw new AssetError('id không hợp lệ');

        const keys = (req.body.keys || []).filter((k) => k && String(k).trim());
        if (keys.length === 0) throw new AssetError('Danh sách key trống');

        const d = await svc.digitalAssets.findOne({ _id: id }, { projection: { fulfillmentMethod: 1, totalSeats: 1 } });
        if (!d) throw new AssetError('Không tìm thấy tài sản số', 404);
        if (d.fulfillmentMethod !== 'discrete_key_pool') {
            throw new AssetError('Chỉ kho key rời (FPP / ESD) mới nhập thêm key được');
        }

        const { ObjectId } = require('mongodb');
        const { encrypt } = require('../services/assetCrypto');
        const items = keys.map((k, i) => ({
            keyId: new ObjectId(),
            encryptedKey: encrypt(String(k).trim()),
            status: 'available',
            assignedToAssignmentId: null,
            label: (req.body.labels && req.body.labels[i]) || null,
        }));

        await svc.digitalAssets.updateOne(
            { _id: id },
            {
                $push: { keyPool: { $each: items } },
                // Số chỗ của kho key rời luôn bằng số key
                $inc: { totalSeats: items.length },
                $set: { updatedAt: new Date() },
            },
        );
        await svc.syncDigitalStatus(id);
        await svc.audit({
            assetId: id,
            assetKind: 'digital',
            action: 'UPDATE',
            actorId: actor.id,
            actorName: actor.name,
            details: `Nhập thêm ${items.length} key vào kho`,
        });

        const after = await svc.digitalAssets.findOne({ _id: id });
        res.status(201).json({ added: items.length, ...mapDigital(after) });
    }));

    // DELETE /api/assets/digital/:id
    router.delete('/digital/:id', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const id = toId(req.params.id);
        if (!id) throw new AssetError('id không hợp lệ');

        const open = await svc.assignments.countDocuments({
            digitalAssetId: id,
            status: { $in: svc.HOLDING_STATUSES },
        });
        if (open > 0) {
            throw new AssetError(`Còn ${open} phiếu chưa thu hồi, không xóa được`, 409);
        }
        const children = await svc.digitalAssets.countDocuments({ parentAssetId: id });
        if (children > 0) {
            throw new AssetError(`Còn ${children} gói con trực thuộc, xóa hoặc chuyển chúng trước`, 409);
        }

        const d = await svc.digitalAssets.findOne({ _id: id });
        if (!d) throw new AssetError('Không tìm thấy tài sản số', 404);

        await svc.digitalAssets.deleteOne({ _id: id });
        await svc.audit({
            assetId: id,
            assetKind: 'digital',
            action: 'DELETE',
            actorId: actor.id,
            actorName: actor.name,
            details: `Xóa ${d.name} (${d.provider})`,
            snapshot: { name: d.name, provider: d.provider, totalSeats: d.totalSeats },
        });

        res.json({ message: 'Đã xóa tài sản số', historyKept: true });
    }));

    // -----------------------------------------------------------------------
    // GET /api/assets/digital/:id/reveal-secret — giải mã key / mật khẩu
    //
    // ĐÂY LÀ ENDPOINT NHẠY CẢM NHẤT CỦA PHÂN HỆ. Nó trả về bản rõ của key bản
    // quyền hoặc mật khẩu tài khoản dùng chung.
    //
    // Mã hoá AES-256-GCM chỉ chặn người đọc thẳng file database — KHÔNG chặn
    // người gọi API. Tầng xác thực hiện tại chưa ký token (MONGODB.md mục 7),
    // nên trên thực tế ai chạm được cổng 5000 cũng gọi được endpoint này.
    // Phải ký token trước khi mở cho người dùng thật.
    // Xem Docs/danh-gia-dac-ta-tai-san-so.md mục 2.1.
    //
    // Mọi lần gọi đều ghi VIEW_SECRET kèm ai xem, xem gì, lúc nào.
    // -----------------------------------------------------------------------
    router.get(
        '/digital/:id/reveal-secret',
        // Token chưa ký nên ai cũng tự xưng được là SUPER_ADMIN. Trong LAN kín
        // thì rủi ro còn chịu được; mở ra Internet thì endpoint này giao nộp
        // toàn bộ kho key. Tắt hẳn ở bản demo.
        blockInDemo('Xem key bị tắt trong bản dùng thử. Các chức năng khác vẫn dùng bình thường.'),
        handle(async (req, res) => {
            const actor = await requireActor(req, IT_ROLES);
            const id = toId(req.params.id);
            if (!id) throw new AssetError('id không hợp lệ');

            const d = await svc.digitalAssets.findOne({ _id: id });
            if (!d) throw new AssetError('Không tìm thấy tài sản số', 404);

            const keyId = toId(req.query.keyId);
            let value = null;
            let what = null;

            if (keyId) {
                const item = (d.keyPool || []).find((k) => String(k.keyId) === String(keyId));
                if (!item) throw new AssetError('Không tìm thấy key trong kho', 404);
                value = decrypt(item.encryptedKey);
                what = `key ${item.label || String(keyId).slice(-6)}`;
            } else {
                if (!d.encryptedSecret) throw new AssetError('Tài sản này không lưu mật khẩu / key dùng chung', 404);
                value = decrypt(d.encryptedSecret);
                what = d.fulfillmentMethod === 'mak_volume_key' ? 'MAK key' : 'mật khẩu dùng chung';
            }

            await svc.audit({
                assetId: id,
                assetKind: 'digital',
                action: 'VIEW_SECRET',
                actorId: actor.id,
                actorName: actor.name,
                details: `${actor.name} đã xem ${what} của "${d.name}"`,
                snapshot: { keyId: keyId ? String(keyId) : null, ip: req.ip || null },
            });

            res.json({
                value,
                masked: maskKey(value),
                loginIdentifier: d.loginIdentifier || null,
                what,
                // UI tự ẩn sau 30 giây (đặc tả mục 5.2)
                hideAfterSeconds: 30,
                warning: 'Lượt xem này đã được ghi vào nhật ký kiểm toán.',
            });
        }),
    );

    // -----------------------------------------------------------------------
    // Thống kê + tra cứu
    // -----------------------------------------------------------------------

    // GET /api/assets/stats
    router.get('/stats', handle(async (req, res) => {
        const soon = new Date(Date.now() + 30 * 86400000);

        const [physByStatus, digByStatus, expiring, rotation, pending] = await Promise.all([
            svc.physicalAssets.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]).toArray(),
            svc.digitalAssets.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]).toArray(),
            svc.digitalAssets.countDocuments({
                expiryDate: { $ne: null, $lte: soon },
                status: { $nin: ['archived', 'expired'] },
            }),
            svc.digitalAssets.countDocuments({ requiresPasswordRotation: true }),
            svc.assignments.countDocuments({ status: 'pending_activation' }),
        ]);

        const toMap = (rows) => rows.reduce((a, r) => ({ ...a, [r._id]: r.n }), {});

        // Chi phí bản quyền quy về hằng tháng
        const costRows = await svc.digitalAssets.aggregate([
            { $match: { status: { $in: ['available', 'fully_assigned'] } } },
            {
                $group: {
                    _id: '$billingCycle',
                    total: { $sum: { $toDouble: { $ifNull: ['$cost', 0] } } },
                },
            },
        ]).toArray();
        const monthlyCost = costRows.reduce((sum, r) => {
            if (r._id === 'monthly') return sum + r.total;
            if (r._id === 'yearly') return sum + r.total / 12;

            return sum; // one_time không tính vào chi phí định kỳ
        }, 0);

        res.json({
            physical: { byStatus: toMap(physByStatus), total: physByStatus.reduce((n, r) => n + r.n, 0) },
            digital: { byStatus: toMap(digByStatus), total: digByStatus.reduce((n, r) => n + r.n, 0) },
            expiringIn30Days: expiring,
            needPasswordRotation: rotation,
            pendingActivation: pending,
            monthlyLicenseCost: Math.round(monthlyCost),
        });
    }));

    // GET /api/assets/by-employee/:employeeId — Tab 3 "Tra cứu theo nhân sự"
    router.get('/by-employee/:employeeId', handle(async (req, res) => {
        const employee = await svc.getEmployee(req.params.employeeId);

        const open = await svc.assignments
            .find({ employeeId: employee._id, status: { $in: svc.HOLDING_STATUSES } })
            .sort({ assignedAt: -1 })
            .toArray();

        const physIds = open.map((a) => a.physicalAssetId).filter(Boolean);
        const digIds = open.map((a) => a.digitalAssetId).filter(Boolean);

        const [phys, digs] = await Promise.all([
            physIds.length ? svc.physicalAssets.find({ _id: { $in: physIds } }).toArray() : [],
            digIds.length ? svc.digitalAssets.find({ _id: { $in: digIds } }).toArray() : [],
        ]);
        const physById = new Map(phys.map((p) => [String(p._id), p]));
        const digById = new Map(digs.map((d) => [String(d._id), d]));

        let monthlyCost = 0;
        const devices = [];
        const licenses = [];

        for (const a of open) {
            if (a.assignmentType === 'physical_handover') {
                const p = physById.get(String(a.physicalAssetId));
                if (p) {
                    devices.push({
                        assignmentId: String(a._id),
                        ...mapPhysical(p),
                        assignedAt: a.assignedAt,
                        handoverConditionNote: a.handoverConditionNote,
                    });
                }
                continue;
            }

            const d = digById.get(String(a.digitalAssetId));
            if (!d) continue;

            // Chi phí mỗi chỗ, quy về tháng
            const cost = d.cost ? Number(d.cost.toString()) : 0;
            const seats = d.totalSeats || 1;
            const perSeat = cost / seats;
            if (d.billingCycle === 'monthly') monthlyCost += perSeat;
            else if (d.billingCycle === 'yearly') monthlyCost += perSeat / 12;

            licenses.push({
                assignmentId: String(a._id),
                digitalAssetId: String(d._id),
                name: d.name,
                provider: d.provider,
                packagingType: d.packagingType,
                bindingTarget: d.bindingTarget,
                assignmentType: a.assignmentType,
                onMachine: a.physicalAssetId
                    ? (physById.get(String(a.physicalAssetId))?.assetCode || String(a.physicalAssetId))
                    : null,
                assignedIdentifier: a.assignedIdentifier,
                accessScope: a.accessScope,
                status: a.status,
                holderReleased: !!a.holderReleased,
                assignedAt: a.assignedAt,
                expiryDate: d.expiryDate,
                currency: d.currency || 'VND',
            });
        }

        res.json({
            employee: {
                id: String(employee._id),
                name: employee.fullName,
                email: employee.email || null,
                employeeCode: employee.employee ? employee.employee.employeeCode : null,
                department: employee.employee && employee.employee.department
                    ? employee.employee.department.name
                    : null,
            },
            devices,
            licenses,
            monthlyLicenseCost: Math.round(monthlyCost),
            total: devices.length + licenses.length,
        });
    }));

    // GET /api/assets/audit-logs?assetId=&action=
    router.get('/audit-logs', handle(async (req, res) => {
        const filter = {};
        if (req.query.assetId) filter.assetId = toId(req.query.assetId);
        if (req.query.action && req.query.action !== 'ALL') filter.action = req.query.action;

        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
        const rows = await svc.auditLogs.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();

        res.json(rows.map((l) => ({
            id: String(l._id),
            assetId: String(l.assetId),
            assetKind: l.assetKind,
            action: l.action,
            actorName: l.actorName,
            details: l.details,
            createdAt: l.createdAt,
        })));
    }));

    // =======================================================================
    // PHÂN HỆ KHO KEY & ĐIỀU PHỐI LICENSE (POOL KEY) — Docs/assets.md
    // =======================================================================

    // 1. GET /api/assets/pool-summary — Tổng quan tồn kho Pool Key theo vòng đời
    router.get('/pool-summary', handle(async (req, res) => {
        const actor = await requireActor(req);
        const data = await poolSvc.getPoolSummary();
        res.json(data);
    }));

    // 2. GET /api/assets/pool-keys — Danh sách chi tiết các Key trong Pool (phân quyền xem)
    router.get('/pool-keys', handle(async (req, res) => {
        const actor = await requireActor(req);
        const data = await poolSvc.getPoolKeys(req.query, actor);
        res.json(data);
    }));

    // 3. POST /api/assets/pool-keys/import — Nhập Key mới vào Pool (Độc quyền Admin)
    router.post('/pool-keys/import', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const { digitalAssetId, keys, label } = req.body;
        const result = await poolSvc.importKeysToPool(digitalAssetId, keys, actor, label);
        res.status(201).json(result);
    }));

    // 4. GET /api/assets/license-requests — Danh sách Yêu cầu & Cấp phát License
    router.get('/license-requests', handle(async (req, res) => {
        const actor = await requireActor(req);
        const data = await poolSvc.getLicenseRequests(req.query, actor);
        res.json(data);
    }));

    // 5. POST /api/assets/license-requests — Tạo yêu cầu License
    router.post('/license-requests', handle(async (req, res) => {
        const actor = await requireActor(req);
        const doc = await poolSvc.createLicenseRequest(req.body, actor);
        res.status(201).json(doc);
    }));

    // 6. POST /api/assets/license-requests/:id/assign-member — Kịch bản A: IT Lead phân công IT Member
    router.post('/license-requests/:id/assign-member', handle(async (req, res) => {
        const actor = await requireActor(req);
        const { memberId, note } = req.body;
        const result = await poolSvc.assignMemberToRequest(req.params.id, memberId, actor, note);
        res.json(result);
    }));

    // 7. POST /api/assets/license-requests/:id/allocate-key — Kịch bản A: Admin xuất Key từ Pool cho IT Member
    router.post('/license-requests/:id/allocate-key', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const { digitalAssetId, keyId } = req.body;
        const result = await poolSvc.allocateKeyToRequest(req.params.id, digitalAssetId, keyId, actor);
        res.json(result);
    }));

    // 8. POST /api/assets/license-requests/direct-dispatch — Kịch bản B: Admin trực tiếp điều phối gộp
    router.post('/license-requests/direct-dispatch', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const result = await poolSvc.directDispatch(req.body, actor);
        res.status(201).json(result);
    }));

    // 9. POST /api/assets/license-requests/:id/reassign — Điều chuyển nhân sự (chống xung đột)
    router.post('/license-requests/:id/reassign', handle(async (req, res) => {
        const actor = await requireActor(req);
        const { newMemberId, reason } = req.body;
        const result = await poolSvc.reassignRequest(req.params.id, newMemberId, actor, reason);
        res.json(result);
    }));

    // 10. POST /api/assets/license-requests/:id/activate — Kích hoạt & đối soát (IT Member)
    router.post('/license-requests/:id/activate', handle(async (req, res) => {
        const actor = await requireActor(req);
        const result = await poolSvc.activateLicense(req.params.id, actor);
        res.json(result);
    }));

    // 11. POST /api/assets/license-requests/:id/return-key — Thu hồi Key về Pool (Admin)
    router.post('/license-requests/:id/return-key', handle(async (req, res) => {
        const actor = await requireActor(req, IT_ROLES);
        const { reason } = req.body;
        const result = await poolSvc.returnKeyToPool(req.params.id, actor, reason);
        res.json(result);
    }));

    // 12. POST /api/assets/license-requests/:id/reveal-key — Giải mã xem Key thật
    router.post('/license-requests/:id/reveal-key', handle(async (req, res) => {
        const actor = await requireActor(req);
        const result = await poolSvc.revealRequestKey(req.params.id, actor);
        res.json(result);
    }));

    // 13. GET /api/assets/license-helpers/members — Danh sách nhân viên IT để chọn gán việc
    router.get('/license-helpers/members', handle(async (req, res) => {
        const actor = await requireActor(req);
        const itUsers = await users.find({
            $or: [
                { role: { $in: ['IT', 'IT_LEAD', 'IT_MEMBER'] } },
                { tags: { $in: ['IT', 'TECH'] } },
            ],
            status: 'ACTIVE',
        }).project({ fullName: 1, email: 1, role: 1, tags: 1, employeeCode: 1, avatar: 1 }).toArray();

        res.json(itUsers.map((u) => ({
            id: String(u._id),
            name: u.fullName,
            email: u.email,
            role: u.role,
            avatar: u.avatar || null,
        })));
    }));

    // 14. GET /api/assets/license-helpers/customers — Danh sách khách hàng CRM
    router.get('/license-helpers/customers', handle(async (req, res) => {
        const actor = await requireActor(req);
        const customers = await crmCustomers.find({ status: { $ne: 'INACTIVE' } })
            .project({ code: 1, companyName: 1, contactName: 1, email: 1, phone: 1, assignedTo: 1 })
            .toArray();

        res.json(customers.map((c) => ({
            id: String(c._id),
            code: c.code,
            name: c.companyName || c.contactName || 'Doanh Nghiệp',
            contactName: c.contactName,
            email: c.email,
            phone: c.phone,
            assignedTo: c.assignedTo ? String(c.assignedTo) : null,
        })));
    }));

    // =======================================================================
    // QUẢN LÝ BẢO HÀNH PHẦN CỨNG (Hardware Warranty Management)
    // Theo yêu cầu Docs/tham-khao/20261130.md:
    // - Tất cả tài khoản đều có thể vào xem.
    // - Thêm / Sửa / Xóa thủ công, hỗ trợ Import và Export Excel.
    // - Giới hạn 3 ngày: Chỉ cho phép Sửa/Xóa trong 3 ngày kể từ lúc tạo.
    // - Thuộc tính: STT, Tên, MãSP, Số lượng, Thời gian bảo hành (tháng),
    //   Thời gian bắt đầu, Thời gian kết thúc (tự tính), Ghi chú (nhà cung cấp).
    // =======================================================================

    // 15. GET /api/assets/hardware — Danh sách bảo hành phần cứng (mọi user active xem được)
    router.get('/hardware', handle(async (req, res) => {
        const actor = await requireActor(req);
        const { q, status } = req.query;
        const filter = {};
        if (q && String(q).trim()) {
            const rx = new RegExp(escapeRx(q), 'i');
            filter.$or = [
                { name: rx },
                { productCode: rx },
                { supplier: rx },
                { note: rx },
            ];
        }

        const list = await hardwareAssets.find(filter).sort({ createdAt: -1 }).toArray();
        const now = new Date();

        const mapped = list.map((item, idx) => {
            const end = item.endDate ? new Date(item.endDate) : null;
            const diffDays = end ? Math.ceil((end - now) / (1000 * 60 * 60 * 24)) : null;
            let itemStatus = 'active';
            if (diffDays !== null) {
                if (diffDays < 0) itemStatus = 'expired';
                else if (diffDays <= 30) itemStatus = 'expiring';
            }

            const canMod = canModifyHardware(item, actor);

            return {
                id: String(item._id),
                _id: String(item._id),
                index: idx + 1,
                name: item.name,
                productCode: item.productCode || '',
                quantity: item.quantity || 1,
                warrantyPeriodMonths: item.warrantyPeriodMonths || 0,
                startDate: item.startDate,
                endDate: item.endDate,
                supplier: item.supplier || '',
                note: item.note || '',
                createdBy: item.createdBy ? String(item.createdBy) : null,
                createdByName: item.createdByName || '',
                createdAt: item.createdAt,
                daysRemaining: diffDays,
                status: itemStatus,
                canEdit: canMod,
                canDelete: canMod,
            };
        });

        const filtered = status && status !== 'all'
            ? mapped.filter((item) => item.status === status)
            : mapped;

        res.json(filtered);
    }));

    // 16. POST /api/assets/hardware — Thêm bản ghi bảo hành phần cứng mới
    router.post('/hardware', handle(async (req, res) => {
        const actor = await requireActor(req);
        const { name, productCode, quantity, warrantyPeriodMonths, startDate, supplier, note } = req.body;
        if (!name || !name.trim()) throw new AssetError('Tên phần cứng / thiết bị là bắt buộc', 400);
        if (!startDate) throw new AssetError('Thời gian bắt đầu bảo hành là bắt buộc', 400);

        const months = parseInt(warrantyPeriodMonths, 10) || 0;
        const sDate = new Date(startDate);
        if (isNaN(sDate.getTime())) throw new AssetError('Ngày bắt đầu không hợp lệ', 400);

        // Tự động tính ngày kết thúc = ngày bắt đầu + số tháng bảo hành
        const eDate = new Date(sDate);
        eDate.setMonth(eDate.getMonth() + months);

        const doc = {
            name: name.trim(),
            productCode: (productCode || '').trim(),
            quantity: Math.max(1, parseInt(quantity, 10) || 1),
            warrantyPeriodMonths: months,
            startDate: sDate,
            endDate: eDate,
            supplier: (supplier || '').trim(),
            note: (note || '').trim(),
            createdBy: actor.id,
            createdByName: actor.name,
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        const result = await hardwareAssets.insertOne(doc);
        res.status(201).json({ id: String(result.insertedId), ...doc });
    }));

    // 17. PUT /api/assets/hardware/:id — Sửa bản ghi (chỉ trong vòng 3 ngày kể từ lúc tạo, hoặc Admin)
    router.put('/hardware/:id', handle(async (req, res) => {
        const actor = await requireActor(req);
        const docId = toId(req.params.id);
        const existing = await hardwareAssets.findOne({ _id: docId });
        if (!existing) throw new AssetError('Bản ghi phần cứng không tồn tại', 404);

        if (!canModifyHardware(existing, actor)) {
            throw new AssetError('Đã quá 3 ngày kể từ khi tạo. Bản ghi đã bị khóa không thể sửa!', 403);
        }

        const { name, productCode, quantity, warrantyPeriodMonths, startDate, supplier, note } = req.body;
        if (!name || !name.trim()) throw new AssetError('Tên phần cứng / thiết bị là bắt buộc', 400);

        const months = warrantyPeriodMonths !== undefined ? (parseInt(warrantyPeriodMonths, 10) || 0) : (existing.warrantyPeriodMonths || 0);
        const sDate = startDate ? new Date(startDate) : (existing.startDate ? new Date(existing.startDate) : new Date());
        const eDate = new Date(sDate);
        eDate.setMonth(eDate.getMonth() + months);

        const update = {
            name: name.trim(),
            productCode: productCode !== undefined ? String(productCode).trim() : (existing.productCode || ''),
            quantity: Math.max(1, parseInt(quantity, 10) || 1),
            warrantyPeriodMonths: months,
            startDate: sDate,
            endDate: eDate,
            supplier: supplier !== undefined ? String(supplier).trim() : (existing.supplier || ''),
            note: note !== undefined ? String(note).trim() : (existing.note || ''),
            updatedAt: new Date(),
        };

        await hardwareAssets.updateOne({ _id: docId }, { $set: update });
        res.json({ id: String(docId), ...update });
    }));

    // 18. DELETE /api/assets/hardware/:id — Xóa bản ghi (chỉ trong vòng 3 ngày kể từ lúc tạo, hoặc Admin)
    router.delete('/hardware/:id', handle(async (req, res) => {
        const actor = await requireActor(req);
        const docId = toId(req.params.id);
        const existing = await hardwareAssets.findOne({ _id: docId });
        if (!existing) throw new AssetError('Bản ghi phần cứng không tồn tại', 404);

        if (!canModifyHardware(existing, actor)) {
            throw new AssetError('Đã quá 3 ngày kể từ khi tạo. Bản ghi đã bị khóa không thể xóa!', 403);
        }

        await hardwareAssets.deleteOne({ _id: docId });
        res.json({ success: true, message: 'Đã xóa bản ghi bảo hành phần cứng thành công' });
    }));

    // 19. POST /api/assets/hardware/import — Import danh sách bản ghi phần cứng từ Excel (hoặc JSON)
    router.post('/hardware/import', handle(async (req, res) => {
        const actor = await requireActor(req);
        const { items } = req.body;
        if (!Array.isArray(items) || items.length === 0) {
            throw new AssetError('Danh sách dữ liệu import trống hoặc không hợp lệ', 400);
        }

        const now = new Date();
        const toInsert = [];

        for (const row of items) {
            const name = (row.name || row['Tên'] || row['Tên phần cứng'] || '').trim();
            if (!name) continue;

            const productCode = (row.productCode || row['MãSP'] || row['Mã sản phẩm'] || '').trim();
            const quantity = Math.max(1, parseInt(row.quantity || row['Số lượng'] || 1, 10) || 1);
            const months = parseInt(row.warrantyPeriodMonths || row['Thời gian bảo hành (tháng)'] || row['Thời gian bảo hành'] || 0, 10) || 0;

            let sDate = row.startDate || row['Thời gian bắt đầu'] || row['Ngày bắt đầu'];
            sDate = sDate ? new Date(sDate) : new Date();
            if (isNaN(sDate.getTime())) sDate = new Date();

            const eDate = new Date(sDate);
            eDate.setMonth(eDate.getMonth() + months);

            const supplier = (row.supplier || row['Ghi chú'] || row['Nhà cung cấp'] || row['Ghi chú (tên nhà cung cấp)'] || '').trim();
            const note = (row.note || '').trim();

            toInsert.push({
                name,
                productCode,
                quantity,
                warrantyPeriodMonths: months,
                startDate: sDate,
                endDate: eDate,
                supplier,
                note,
                createdBy: actor.id,
                createdByName: actor.name,
                createdAt: now,
                updatedAt: now,
            });
        }

        if (toInsert.length === 0) {
            throw new AssetError('Không tìm thấy dòng dữ liệu hợp lệ để nhập', 400);
        }

        const result = await hardwareAssets.insertMany(toInsert);
        res.json({
            success: true,
            importedCount: result.insertedCount,
            message: `Đã nhập thành công ${result.insertedCount} bản ghi bảo hành phần cứng`,
        });
    }));

    // 20. GET /api/assets/hardware/export — Xuất file Excel danh sách phần cứng
    router.get('/hardware/export', handle(async (req, res) => {
        await requireActor(req);
        const XLSX = require('xlsx');
        const list = await hardwareAssets.find().sort({ createdAt: -1 }).toArray();

        const rows = list.map((item, idx) => {
            const end = item.endDate ? new Date(item.endDate) : null;
            const now = new Date();
            const diffDays = end ? Math.ceil((end - now) / (1000 * 60 * 60 * 24)) : null;
            let statusText = 'Còn hạn';
            if (diffDays !== null) {
                if (diffDays < 0) statusText = 'Đã hết hạn';
                else if (diffDays <= 30) statusText = `Sắp hết hạn (${diffDays} ngày)`;
            }

            const formatDate = (d) => {
                if (!d) return '';
                const dt = new Date(d);
                return isNaN(dt.getTime()) ? '' : dt.toISOString().split('T')[0];
            };

            return {
                'STT': idx + 1,
                'Tên phần cứng': item.name || '',
                'MãSP': item.productCode || '',
                'Số lượng': item.quantity || 1,
                'Thời gian bảo hành (tháng)': item.warrantyPeriodMonths || 0,
                'Thời gian bắt đầu': formatDate(item.startDate),
                'Thời gian kết thúc': formatDate(item.endDate),
                'Ghi chú (nhà cung cấp)': item.supplier || item.note || '',
                'Trạng thái': statusText,
            };
        });

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{
            'STT': 1,
            'Tên phần cứng': 'Mẫu: Máy chủ Dell PowerEdge R740',
            'MãSP': 'DELL-R740-01',
            'Số lượng': 1,
            'Thời gian bảo hành (tháng)': 36,
            'Thời gian bắt đầu': '2024-01-01',
            'Thời gian kết thúc': '2027-01-01',
            'Ghi chú (nhà cung cấp)': 'Dell Vietnam / FPT Synnex',
            'Trạng thái': 'Còn hạn',
        }]);

        ws['!cols'] = [
            { wch: 6 },
            { wch: 32 },
            { wch: 18 },
            { wch: 10 },
            { wch: 26 },
            { wch: 18 },
            { wch: 18 },
            { wch: 30 },
            { wch: 20 },
        ];

        XLSX.utils.book_append_sheet(wb, ws, 'BaoHanhPhanCung');
        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

        res.setHeader('Content-Disposition', 'attachment; filename="Danh_sach_bao_hanh_phan_cung.xlsx"');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buf);
    }));

    // 21. GET /api/assets/hardware/alerts — Cảnh báo sắp hết hạn hoặc đã hết hạn
    router.get('/hardware/alerts', handle(async (req, res) => {
        await requireActor(req);
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const horizon = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

        const alerts = await hardwareAssets.find({
            endDate: { $lte: horizon },
        }).sort({ endDate: 1 }).toArray();

        const mapped = alerts.map((item) => {
            const end = new Date(item.endDate);
            const diffDays = Math.ceil((end - today) / (1000 * 60 * 60 * 24));
            return {
                id: String(item._id),
                name: item.name,
                productCode: item.productCode || '',
                quantity: item.quantity || 1,
                supplier: item.supplier || '',
                endDate: item.endDate,
                diffDays,
                isExpired: diffDays < 0,
                isExpiring: diffDays >= 0 && diffDays <= 30,
            };
        });

        res.json({
            totalAlerts: mapped.length,
            expiringCount: mapped.filter((a) => a.isExpiring).length,
            expiredCount: mapped.filter((a) => a.isExpired).length,
            alerts: mapped,
        });
    }));

    /**
     * Tính danh sách cảnh báo bảo hành đang hiệu lực.
     *
     * Tách khỏi handler vì nút "Đọc hết" (POST /warranty/read) cũng cần biết
     * hiện có những id nào để đánh dấu, thay vì bắt client gửi lên cả danh sách.
     */
    async function buildWarrantyAlerts() {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const horizon = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

        const digitalAssets = db.collection('digitalAssets');
        const licenseRequests = db.collection('licenseRequests');

        const [hwDocs, swDocs, pendingReqs] = await Promise.all([
            hardwareAssets.find({ endDate: { $lte: horizon } }).sort({ endDate: 1 }).toArray(),
            digitalAssets.find({
                expiryDate: { $ne: null, $lte: horizon },
                status: { $nin: ['archived'] },
            }).sort({ expiryDate: 1 }).toArray(),
            licenseRequests.find({
                status: { $in: ['PENDING_ASSIGNMENT', 'ASSIGNED_MEMBER', 'KEY_ALLOCATED'] },
            }).sort({ createdAt: -1 }).limit(10).toArray(),
        ]);

        const hardwareAlerts = hwDocs.map((item) => {
            const end = new Date(item.endDate);
            const diffDays = Math.ceil((end - today) / (1000 * 60 * 60 * 24));
            return {
                id: String(item._id),
                category: 'hardware',
                title: item.name,
                code: item.productCode || '',
                supplier: item.supplier || '',
                endDate: item.endDate,
                diffDays,
                isExpired: diffDays < 0,
                severity: diffDays < 0 ? 'error' : 'warning',
                subtitle: diffDays < 0
                    ? `Đã quá hạn bảo hành ${Math.abs(diffDays)} ngày`
                    : `Còn ${diffDays} ngày hết hạn bảo hành`,
                to: '/assets/hardware',
            };
        });

        const softwareAlerts = [
            ...swDocs.map((d) => {
                const end = new Date(d.expiryDate);
                const diffDays = Math.ceil((end - today) / (1000 * 60 * 60 * 24));
                return {
                    id: `sw-${String(d._id)}`,
                    category: 'software',
                    title: d.name,
                    code: d.provider || '',
                    endDate: d.expiryDate,
                    diffDays,
                    isExpired: diffDays < 0,
                    severity: diffDays <= 7 ? 'error' : 'warning',
                    subtitle: diffDays < 0
                        ? `Bản quyền đã quá hạn ${Math.abs(diffDays)} ngày`
                        : `Bản quyền sắp hết hạn (còn ${diffDays} ngày)`,
                    to: '/assets/software',
                };
            }),
            ...pendingReqs.map((r) => ({
                id: `req-${String(r._id)}`,
                category: 'software',
                title: r.licenseName || r.productName || 'Yêu cầu cấp phát License',
                code: r.code || r.requestCode || '',
                endDate: r.createdAt,
                diffDays: 0,
                isExpired: false,
                severity: 'info',
                subtitle: `Yêu cầu đang chờ xử lý (${r.customerName || 'Nội bộ'})`,
                to: '/assets/software',
            })),
        ];

        return { hardwareAlerts, softwareAlerts };
    }

    /** Tập id cảnh báo bảo hành mà người này đã đọc. */
    async function warrantyReadIdsOf(actorId) {
        const u = await users.findOne({ _id: actorId }, { projection: { warrantyReadIds: 1 } });

        return new Set(((u && u.warrantyReadIds) || []).map(String));
    }

    // 22. GET /api/assets/warranty/summary — Tổng hợp thông báo bảo hành (Phần cứng + Phần mềm) cho Header & Sidebar
    //
    // Cảnh báo bảo hành được TÍNH RA từ ngày hết hạn chứ không phải bản ghi
    // thông báo, nên trước đây không có khái niệm "đã đọc": badge không bao giờ
    // giảm dù người dùng đã xem. Nay mỗi cảnh báo mang thêm `isRead`, và
    // response có thêm số CHƯA đọc để giao diện hiện badge theo đó.
    router.get('/warranty/summary', handle(async (req, res) => {
        const actor = await requireActor(req);
        const { hardwareAlerts, softwareAlerts } = await buildWarrantyAlerts();
        const read = await warrantyReadIdsOf(actor.id);
        const withRead = (a) => ({ ...a, isRead: read.has(String(a.id)) });
        const hw = hardwareAlerts.map(withRead);
        const sw = softwareAlerts.map(withRead);
        const unreadHw = hw.filter((a) => !a.isRead).length;
        const unreadSw = sw.filter((a) => !a.isRead).length;

        res.json({
            // Giữ nguyên 3 trường cũ để chỗ nào còn dùng tổng số không bị hỏng
            hardwareCount: hw.length,
            softwareCount: sw.length,
            totalWarrantyCount: hw.length + sw.length,
            unreadHardwareCount: unreadHw,
            unreadSoftwareCount: unreadSw,
            unreadWarrantyCount: unreadHw + unreadSw,
            hardwareAlerts: hw,
            softwareAlerts: sw,
        });
    }));

    // 22b. POST /api/assets/warranty/read — đánh dấu đã đọc cảnh báo bảo hành
    //
    //   { ids: ['...'] }  đánh dấu từng cảnh báo (bấm vào một dòng thông báo)
    //   { all: true }     nút "Đọc hết"
    //
    // Nhánh `all` GHI THAY cả mảng thay vì cộng thêm, nên nó dọn luôn id của
    // những cảnh báo đã hết hiệu lực — mảng không phình to theo thời gian.
    router.post('/warranty/read', handle(async (req, res) => {
        const actor = await requireActor(req);
        const body = req.body || {};
        let marked;

        if (body.all) {
            const live = await buildWarrantyAlerts();
            marked = [...live.hardwareAlerts, ...live.softwareAlerts].map((a) => String(a.id));
            await users.updateOne(
                { _id: actor.id },
                { $set: { warrantyReadIds: marked, updatedAt: new Date() } },
            );
        } else {
            marked = (Array.isArray(body.ids) ? body.ids : [body.id])
                .filter(Boolean).map(String);
            if (!marked.length) {
                throw new AssetError('Cần truyền ids (mảng) hoặc all: true', 400);
            }
            await users.updateOne(
                { _id: actor.id },
                {
                    $addToSet: { warrantyReadIds: { $each: marked } },
                    $set: { updatedAt: new Date() },
                },
            );
        }

        const { hardwareAlerts, softwareAlerts } = await buildWarrantyAlerts();
        const read = await warrantyReadIdsOf(actor.id);
        const unreadHw = hardwareAlerts.filter((a) => !read.has(String(a.id))).length;
        const unreadSw = softwareAlerts.filter((a) => !read.has(String(a.id))).length;

        res.json({
            message: body.all
                ? 'Đã đánh dấu đã đọc toàn bộ thông báo bảo hành'
                : `Đã đánh dấu đã đọc ${marked.length} thông báo`,
            readCount: marked.length,
            unreadHardwareCount: unreadHw,
            unreadSoftwareCount: unreadSw,
            unreadWarrantyCount: unreadHw + unreadSw,
        });
    }));

    // Cảnh báo một lần lúc gắn router, nếu chưa cấu hình khoá mã hoá
    if (!isConfigured()) {
        console.warn(
            '[assets] ⚠ Chưa có ASSET_SECRET_KEY hợp lệ trong .env — '
            + 'không tạo được tài sản số có key/mật khẩu. '
            + 'Sinh khoá: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"',
        );
    }

    // Chia sẻ lại cho nơi khác dùng.
    //
    // KHÔNG đặt tên thuộc tính là `handle`, `use`, `route`, `param` hay `stack`:
    // đó là thành phần nội bộ của Express Router. `router.handle` chính là hàm
    // dispatch request — ghi đè nó thì mọi request vào router treo vĩnh viễn,
    // không lỗi, không log, chỉ là không bao giờ có response.
    router.svc = svc;
    router.requireActor = requireActor;
    router.mapPhysical = mapPhysical;
    router.mapDigital = mapDigital;
    router.IT_ROLES = IT_ROLES;

    return router;
};
