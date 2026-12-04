/**
 * Chặn request chưa đăng nhập.
 *
 * CẢNH BÁO — ĐÂY KHÔNG PHẢI XÁC THỰC THẬT.
 * Token hiện tại là `dvs_token_<userId>_<timestamp>`, KHÔNG có chữ ký. Ai cũng
 * tự gõ ra một chuỗi như vậy với userId của người khác. Middleware này chỉ bảo
 * đảm "có một người dùng tồn tại đứng sau request", đủ để chặn bot ẩn danh và
 * lỗi gọi nhầm — KHÔNG chặn được người cố tình giả mạo.
 *
 * Sửa tận gốc = ký JWT ở `routes/auth.js`. Khi làm việc đó thì chỉ cần thay
 * phần đọc token trong file này, mọi route đã gắn middleware giữ nguyên.
 * Xem MONGODB.md mục 7 và Docs/danh-gia-dac-ta-tai-san-so.md mục 2.1.
 */
const { ObjectId } = require('mongodb');

/** Lấy userId từ header Authorization. null nếu thiếu hoặc sai định dạng. */
function userIdFromRequest(req) {
    const header = req.headers.authorization;
    if (!header) return null;

    // ObjectId không chứa '_' nên tách theo '_' vẫn đúng, giống /api/auth/me
    const parts = String(header).replace('Bearer ', '').split('_');
    const userId = parts[2];

    return userId && ObjectId.isValid(userId) ? userId : null;
}

/**
 * Middleware: yêu cầu đăng nhập. Gắn `req.user` cho handler phía sau.
 *
 * @param {import('mongodb').Db} db
 * @param {string[]} [roles] giới hạn vai trò; bỏ trống = chỉ cần đăng nhập
 */
function requireAuth(db, roles = null) {
    const users = db.collection('users');

    return async function (req, res, next) {
        try {
            const userId = userIdFromRequest(req);
            if (!userId) {
                return res.status(401).json({ error: 'Cần đăng nhập để thực hiện thao tác này' });
            }

            const u = await users.findOne(
                { _id: new ObjectId(userId) },
                { projection: { fullName: 1, role: 1, status: 1, email: 1 } },
            );
            if (!u) return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ' });
            if (u.status !== 'ACTIVE') return res.status(403).json({ error: 'Tài khoản đang bị khóa' });

            if (roles && !roles.includes(u.role)) {
                return res.status(403).json({ error: `Chỉ ${roles.join(' / ')} mới được thao tác` });
            }

            req.user = { id: u._id, name: u.fullName, fullName: u.fullName, role: u.role, email: u.email || null };

            return next();
        } catch (err) {
            console.error('[auth] lỗi kiểm tra token:', err.message);

            return res.status(500).json({ error: 'Lỗi xác thực' });
        }
    };
}

/**
 * Lấy userId từ bất kỳ quy ước nào hệ thống đang dùng: header Bearer,
 * header x-user-id, hoặc actorId / userId trong query hay body.
 *
 * Phải nhận cả bốn vì giao diện hiện dùng lẫn lộn: useAssetStore và
 * HardwareWarrantyTable gửi `?actorId=`, useChatStore gửi `?userId=`,
 * useCrmStore gửi `x-user-id`, còn useAuthStore / useCalendarStore /
 * usePermissionStore gửi header Bearer. Thống nhất về một quy ước là việc
 * đáng làm nhưng không làm chung với bản sửa lỗi bảo mật này.
 */
function actorIdFromRequest(req) {
    const fromToken = userIdFromRequest(req);
    if (fromToken) return fromToken;

    const raw = req.headers['x-user-id']
        || (req.query && (req.query.actorId || req.query.userId))
        || (req.body && (req.body.actorId || req.body.userId));

    const id = raw ? String(raw) : '';

    return id && ObjectId.isValid(id) ? id : null;
}

/**
 * Middleware: chặn request KHÔNG có danh tính nào.
 *
 * Vì sao cần thêm bên cạnh requireAuth: requireAuth chỉ đọc header Bearer, nên
 * gắn nó lên những router đang dùng quy ước `actorId` / `userId` sẽ làm hỏng
 * giao diện. Hàm này nhận mọi quy ước đang có, nhờ vậy gắn được ngay mà không
 * phải viết lại tầng gọi API của frontend.
 *
 * Nó bịt lỗ "9 endpoint nhạy cảm trả 200 khi chưa đăng nhập" (kiểm thử 02.6):
 * GET /api/users, /api/users/stats, /api/assets/physical, /api/assets/digital,
 * /api/assets/audit-logs, /api/assignments, /api/chat/contacts,
 * /api/chat/conversations, /api/calendar/events.
 *
 * KHÔNG chặn được người cố tình giả mạo, vì token vẫn chưa có chữ ký — xem
 * cảnh báo ở đầu file. Việc của nó là đưa những endpoint này lên ĐÚNG mức bảo
 * mật của phần còn lại của hệ thống, không phải sửa nợ chữ ký token.
 *
 * Không ghi đè req.user nếu router phía sau đã tự dựng (ví dụ routes/crm.js).
 *
 * @param {import('mongodb').Db} db
 */
function requireActor(db) {
    const users = db.collection('users');

    return async function (req, res, next) {
        try {
            const id = actorIdFromRequest(req);
            if (!id) {
                return res.status(401).json({ error: 'Cần đăng nhập để thực hiện thao tác này' });
            }

            const u = await users.findOne(
                { _id: new ObjectId(id) },
                { projection: { fullName: 1, role: 1, status: 1, email: 1 } },
            );
            if (!u) return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ' });

            if (!req.user) {
                req.user = {
                    id: u._id,
                    name: u.fullName,
                    fullName: u.fullName,
                    role: u.role,
                    email: u.email || null,
                };
            }

            return next();
        } catch (err) {
            console.error('[auth] lỗi kiểm tra danh tính:', err.message);

            return res.status(500).json({ error: 'Lỗi xác thực' });
        }
    };
}

/**
 * Chặn một endpoint khi đang chạy bản demo.
 *
 * Dùng cho những endpoint an toàn trong mạng nội bộ nhưng không nên mở ra
 * Internet: danh sách tài khoản mẫu kèm mật khẩu, giải mã key bản quyền.
 * Bật/tắt bằng DEMO_MODE trong .env, không phải sửa code.
 */
function blockInDemo(reason) {
    return function (req, res, next) {
        if (isDemoMode()) {
            return res.status(403).json({
                error: reason,
                demoMode: true,
            });
        }

        return next();
    };
}

/** DEMO_MODE=true trong .env -> đang chạy bản cho khách xem. */
function isDemoMode() {
    return String(process.env.DEMO_MODE || '').toLowerCase() === 'true';
}

module.exports = {
    requireAuth, authMiddleware: requireAuth, requireActor,
    blockInDemo, isDemoMode, userIdFromRequest, actorIdFromRequest,
};
