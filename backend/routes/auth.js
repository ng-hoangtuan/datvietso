const express = require('express');
const { ObjectId } = require('mongodb');
const { blockInDemo, isDemoMode, userIdFromRequest } = require('../middleware/auth');
const {
    hashPassword,
    verifyPassword,
    isScryptHash,
    signJwt,
    setSessionCookie,
    clearSessionCookie,
} = require('../services/authCrypto');

/**
 * Xác thực trên MongoDB — JWT ký số HS256 + mật khẩu băm scrypt + Cookie HttpOnly.
 *
 * Quy tắc mật khẩu:
 *   - Tài khoản đã có hash `scrypt$` chỉ chấp nhận mật khẩu khớp hash thật (chống backdoor).
 *   - Tài khoản dữ liệu mẫu chưa băm (`plaintext` hoặc legacy dummy hash) cho phép đăng nhập
 *     lần đầu theo mật khẩu lưu trong DB hoặc ngày sinh `yyyymmdd` (và `123456` nếu không bật
 *     `ALLOW_DEFAULT_PASSWORD=false` / `DEMO_MODE=true`), đồng thời TỰ ĐỘNG nâng cấp lên `scrypt$`
 *     ngay sau khi đăng nhập thành công.
 */
module.exports = function (db) {
    const router = express.Router();
    const users = db.collection('users');

    /** Dựng profile trả về cho client, giữ đúng hình dạng cũ. */
    const toProfile = (u, fallbackCode) => ({
        id: u._id.toString(),
        employee_id: u.employee ? u._id.toString() : null,
        employee_code: (u.employee && u.employee.employeeCode) || fallbackCode,
        username: u.username,
        full_name: u.fullName,
        email: u.email,
        phone: u.phone,
        avatar: u.avatar
            || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(u.fullName)}`,
        role: u.role,
        userType: u.userType || (u.role === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL'),
        tags: u.tags || [],
        department: (u.employee && u.employee.department && u.employee.department.name)
            || (u.userType === 'CUSTOMER' || u.role === 'CUSTOMER' ? 'Khách hàng' : 'Phòng Kỹ Thuật'),
        position: (u.employee && u.employee.position && u.employee.position.title)
            || (u.userType === 'CUSTOMER' || u.role === 'CUSTOMER' ? 'Đại diện Khách hàng' : 'Nhân sự'),
    });

    // 1. POST /api/auth/login - Đăng nhập bằng employee_code và mật khẩu
    router.post('/login', async (req, res) => {
        try {
            const { employee_code, password } = req.body;

            if (!employee_code || !employee_code.trim()) {
                return res.status(400).json({ error: 'Vui lòng nhập Email công ty hoặc Mã nhân sự!' });
            }
            if (!password) {
                return res.status(400).json({ error: 'Vui lòng nhập Mật khẩu!' });
            }

            const cleanCode = employee_code.trim();
            const cleanEmailRx = new RegExp(`^${cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

            // Hỗ trợ đăng nhập bằng Email công ty, username hoặc mã nhân sự
            const user = await users.findOne({
                $or: [
                    { email: cleanEmailRx },
                    { username: cleanCode },
                    { 'employee.employeeCode': cleanCode },
                ],
            });

            if (!user) {
                return res.status(401).json({
                    error: `Không tìm thấy tài khoản với email/mã "${cleanCode}"!`,
                });
            }

            if (user.status !== 'ACTIVE') {
                return res.status(403).json({
                    error: 'Tài khoản này đang bị khóa hoặc ngưng hoạt động. Vui lòng liên hệ IT/HR!',
                });
            }

            // Tính mật khẩu mặc định định dạng yyyymmdd theo ngày sinh của nhân sự
            let dobPassword = null;
            const dobVal = user.dob || user.dateOfBirth || (user.employee && (user.employee.dateOfBirth || user.employee.dob));
            if (dobVal) {
                const d = new Date(dobVal);
                if (!isNaN(d.getTime())) {
                    const yyyy = d.getFullYear();
                    const mm = String(d.getMonth() + 1).padStart(2, '0');
                    const dd = String(d.getDate()).padStart(2, '0');
                    dobPassword = `${yyyy}${mm}${dd}`;
                }
            }

            const alreadyHashed = isScryptHash(user.passwordHash);
            const allowDevDefault = !isDemoMode() && String(process.env.ALLOW_DEFAULT_PASSWORD || 'true').toLowerCase() !== 'false';
            const isDobPass = !!(dobPassword && password === dobPassword);

            const check = verifyPassword(password, user.passwordHash);
            let authenticated = check.valid;
            let shouldUpgradeHash = check.needsUpgrade;

            // Chỉ cho phép mật khẩu khởi tạo (ngày sinh yyyymmdd / 123456 ở môi trường nội bộ)
            // khi tài khoản CHƯA được băm scrypt — tuyệt đối không bỏ qua hash thật!
            if (!authenticated && !alreadyHashed) {
                if (isDobPass || (allowDevDefault && password === '123456')) {
                    authenticated = true;
                    shouldUpgradeHash = true;
                }
            }

            if (!authenticated) {
                return res.status(401).json({
                    error: 'Email/Mã nhân sự hoặc mật khẩu không chính xác!',
                });
            }

            // Cờ bắt buộc/khuyến nghị đổi mật khẩu lần đầu
            const usedInitialPass = isDobPass || password === '123456';
            const mustChangePassword = user.mustChangePassword === true
                || (user.mustChangePassword !== false && (usedInitialPass || !user.lastLoginAt));

            const updateSet = { lastLoginAt: new Date(), updatedAt: new Date() };
            if (shouldUpgradeHash) {
                // Tự động nâng cấp mật khẩu plaintext / legacy lên scrypt$ ngay khi đăng nhập
                updateSet.passwordHash = hashPassword(password);
            }
            await users.updateOne({ _id: user._id }, { $set: updateSet });

            const token = signJwt({
                sub: user._id.toString(),
                role: user.role,
                email: user.email || '',
            });
            setSessionCookie(res, req, token);

            res.json({
                success: true,
                message: 'Đăng nhập thành công!',
                token,
                mustChangePassword,
                user: {
                    ...toProfile(user, cleanCode),
                    mustChangePassword,
                },
            });
        } catch (err) {
            console.error('Login error:', err);
            res.status(500).json({ error: 'Lỗi máy chủ khi đăng nhập: ' + err.message });
        }
    });

    // 2. GET /api/auth/me - Lấy thông tin tài khoản hiện tại (JWT đã ký hoặc Cookie HttpOnly)
    router.get('/me', async (req, res) => {
        try {
            const userId = userIdFromRequest(req);
            if (!userId) {
                return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn' });
            }

            const u = await users.findOne({ _id: new ObjectId(userId) });
            if (!u) return res.status(404).json({ error: 'Không tìm thấy người dùng' });
            if (u.status !== 'ACTIVE') return res.status(403).json({ error: 'Tài khoản đang bị khóa' });

            res.json({
                id: u._id.toString(),
                employee_code: u.employee ? u.employee.employeeCode : null,
                username: u.username,
                full_name: u.fullName,
                email: u.email,
                avatar: u.avatar
                    || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(u.fullName)}`,
                role: u.role,
                department: u.employee && u.employee.department ? u.employee.department.name : null,
                position: u.employee && u.employee.position ? u.employee.position.title : null,
            });
        } catch (err) {
            console.error('Auth me error:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 3. GET /api/auth/demo-accounts - Danh sách tài khoản mẫu để test nhanh
    //
    // Endpoint này trả về cả `defaultPassword` và KHÔNG đòi đăng nhập. Trong
    // mạng nội bộ thì tiện; mở ra Internet thì đúng nghĩa treo bảng mật khẩu
    // trước cửa. DEMO_MODE=true sẽ tắt nó, và 4 nút đăng nhập nhanh ở trang
    // login tự biến mất theo.
    router.get('/demo-accounts', blockInDemo('Đã tắt trong bản dùng thử'), async (req, res) => {
        try {
            const rows = await users
                .find({ status: 'ACTIVE', employee: { $ne: null } })
                .sort({ 'employee.employeeCode': 1 })
                .limit(6)
                .toArray();

            res.json(rows.map((r) => ({
                id: r._id.toString(),
                code: r.employee.employeeCode,
                name: r.fullName,
                role: r.role,
                department: r.employee.department ? r.employee.department.name : null,
                position: r.employee.position ? r.employee.position.title : null,
                defaultPassword: '123456',
            })));
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // 4. POST /api/auth/change-password — Đổi mật khẩu tài khoản (lưu băm scrypt$)
    router.post('/change-password', async (req, res) => {
        try {
            const userId = userIdFromRequest(req);
            if (!userId) {
                return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn' });
            }

            const { newPassword } = req.body;
            if (!newPassword || newPassword.trim().length < 6) {
                return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự!' });
            }

            const user = await users.findOne({ _id: new ObjectId(userId) });
            if (!user) return res.status(404).json({ error: 'Người dùng không tồn tại' });

            await users.updateOne(
                { _id: user._id },
                {
                    $set: {
                        passwordHash: hashPassword(newPassword.trim()),
                        mustChangePassword: false,
                        updatedAt: new Date(),
                    },
                }
            );

            res.json({ success: true, message: 'Đổi mật khẩu thành công!' });
        } catch (err) {
            console.error('Change password error:', err);
            res.status(500).json({ error: 'Lỗi đổi mật khẩu: ' + err.message });
        }
    });

    // 5. POST /api/auth/logout — Xóa cookie phiên HttpOnly
    router.post('/logout', (req, res) => {
        clearSessionCookie(res, req);
        res.json({ success: true, message: 'Đã đăng xuất an toàn' });
    });

    return router;
};
