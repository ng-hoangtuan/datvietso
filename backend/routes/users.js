const express = require('express');
const { ObjectId } = require('mongodb');
const { hashPassword } = require('../services/authCrypto');

module.exports = function (db, io) {
    const router = express.Router();
    const users = db.collection('users');
    const departments = db.collection('departments');
    const positions = db.collection('positions');
    const deptTags = db.collection('departmentTags');

    // 1. GET /api/users/stats — Thống kê tổng quan cho 4 thẻ đầu trang
    router.get('/stats', async (req, res) => {
        try {
            const total = await users.countDocuments({});
            const active = await users.countDocuments({ status: 'ACTIVE' });
            const pending = await users.countDocuments({ status: { $in: ['PENDING', 'PROBATION'] } });
            const inactive = await users.countDocuments({ status: { $in: ['INACTIVE', 'SUSPENDED'] } });

            // Đếm theo role
            const internalCount = await users.countDocuments({ userType: { $ne: 'CUSTOMER' }, role: { $ne: 'CUSTOMER' } });
            const customerCount = await users.countDocuments({ $or: [{ userType: 'CUSTOMER' }, { role: 'CUSTOMER' }] });

            res.json({
                totalUsers: total,
                activeUsers: active,
                pendingUsers: pending,
                inactiveUsers: inactive,
                internalUsers: internalCount,
                customerUsers: customerCount,
            });
        } catch (err) {
            console.error('Error fetching user stats:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 2. GET /api/users/metadata — Danh mục phòng ban, chức vụ, nhãn, roles cho dropdown
    router.get('/metadata', async (req, res) => {
        try {
            const depts = await departments.find({}).sort({ name: 1 }).toArray();
            const pos = await positions.find({}).sort({ title: 1 }).toArray();
            const tags = await deptTags.find({}).sort({ code: 1 }).toArray();

            const roles = [
                { value: 'SUPER_ADMIN', label: 'Quản trị cao cấp', color: 'error', icon: 'ri-vip-crown-line' },
                { value: 'ADMIN', label: 'Quản trị viên', color: 'warning', icon: 'ri-admin-line' },
                { value: 'IT_LEAD', label: 'Trưởng nhóm IT', color: 'info', icon: 'ri-macbook-line' },
                { value: 'HR_MANAGER', label: 'Trưởng phòng Nhân sự', color: 'purple', icon: 'ri-user-heart-line' },
                { value: 'DEPT_MANAGER', label: 'Quản lý phòng ban', color: 'primary', icon: 'ri-briefcase-line' },
                { value: 'EMPLOYEE', label: 'Nhân viên', color: 'secondary', icon: 'ri-user-line' },
                { value: 'CUSTOMER', label: 'Khách hàng', color: 'success', icon: 'ri-store-2-line' },
            ];

            res.json({
                departments: depts.map(d => ({ id: String(d._id), code: d.code, name: d.name })),
                positions: pos.map(p => ({ id: String(p._id), code: p.code, title: p.title })),
                tags: tags.map(t => ({ id: String(t._id), code: t.code, name: t.name, color: t.color })),
                roles,
            });
        } catch (err) {
            console.error('Error fetching user metadata:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 3. GET /api/users — Danh sách người dùng với phân trang, tìm kiếm & bộ lọc
    router.get('/', async (req, res) => {
        try {
            const {
                search = '',
                role = '',
                department = '',
                status = '',
                tag = '',
                page = 1,
                limit = 10,
                sortBy = 'createdAt',
                sortOrder = -1,
            } = req.query;

            const filter = {};

            // Tìm kiếm tự do theo Tên, Email, Mã NV, Username, SĐT
            if (search && search.trim()) {
                const s = search.trim();
                filter.$or = [
                    { fullName: { $regex: s, $options: 'i' } },
                    { email: { $regex: s, $options: 'i' } },
                    { username: { $regex: s, $options: 'i' } },
                    { phone: { $regex: s, $options: 'i' } },
                    { 'employee.employeeCode': { $regex: s, $options: 'i' } },
                ];
            }

            // Lọc theo Role
            if (role && role !== 'ALL') {
                filter.role = role.toUpperCase();
            }

            // Lọc theo Phòng ban
            if (department && department !== 'ALL') {
                if (ObjectId.isValid(department)) {
                    filter['employee.departmentId'] = new ObjectId(department);
                } else {
                    filter.$or = [
                        { 'employee.department.code': department },
                        { 'employee.department.name': { $regex: department, $options: 'i' } },
                    ];
                }
            }

            // Lọc theo Trạng thái
            if (status && status !== 'ALL') {
                filter.status = status.toUpperCase();
            }

            // Lọc theo Tag phòng ban
            if (tag && tag !== 'ALL') {
                filter.tags = tag.toUpperCase();
            }

            const pageNum = Math.max(1, parseInt(page, 10) || 1);
            const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
            const skip = (pageNum - 1) * limitNum;

            const sort = {};
            sort[sortBy] = parseInt(sortOrder, 10) === 1 ? 1 : -1;

            const total = await users.countDocuments(filter);
            const docs = await users
                .find(filter)
                .sort(sort)
                .skip(skip)
                .limit(limitNum)
                .toArray();

            // Tính thống kê nhanh kèm theo
            const totalCount = await users.countDocuments({});
            const activeCount = await users.countDocuments({ status: 'ACTIVE' });
            const pendingCount = await users.countDocuments({ status: { $in: ['PENDING', 'PROBATION'] } });
            const inactiveCount = await users.countDocuments({ status: { $in: ['INACTIVE', 'SUSPENDED'] } });

            const formatted = docs.map(u => ({
                id: String(u._id),
                fullName: u.fullName,
                username: u.username || '',
                email: u.email,
                phone: u.phone || '',
                avatar: u.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(u.fullName || 'User')}`,
                role: u.role,
                userType: u.userType || (u.role === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL'),
                status: u.status || 'ACTIVE',
                tags: u.tags || [],
                dataScope: u.dataScope || 'ASSIGNED',
                employeeCode: u.employee?.employeeCode || (u.username || 'DVS'),
                department: u.employee?.department?.name || (u.role === 'CUSTOMER' ? 'Khách hàng' : 'Ban Quản Trị'),
                departmentId: u.employee?.departmentId ? String(u.employee.departmentId) : null,
                position: u.employee?.position?.title || (u.role === 'CUSTOMER' ? 'Đại diện Khách hàng' : 'Nhân sự'),
                positionId: u.employee?.positionId ? String(u.employee.positionId) : null,
                lastLoginAt: u.lastLoginAt || null,
                createdAt: u.createdAt || null,
            }));

            res.json({
                users: formatted,
                total,
                page: pageNum,
                limit: limitNum,
                totalPages: Math.ceil(total / limitNum) || 1,
                stats: {
                    totalUsers: totalCount,
                    activeUsers: activeCount,
                    pendingUsers: pendingCount,
                    inactiveUsers: inactiveCount,
                },
            });
        } catch (err) {
            console.error('Error fetching users list:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 4a. GET /api/users/:id/profile — Hồ sơ đầy đủ cho trang Xem chi tiết Người dùng (chuẩn Materio)
    router.get('/:id/profile', async (req, res) => {
        try {
            const { id } = req.params;
            if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID người dùng không hợp lệ' });

            const oid = new ObjectId(id);
            const u = await users.findOne({ _id: oid });
            if (!u) return res.status(404).json({ error: 'Không tìm thấy người dùng' });

            const kanbanCards = db.collection('kanbanCards');
            const crmDeals = db.collection('crmDeals');
            const licenseRequests = db.collection('licenseRequests');
            const hardwareAssets = db.collection('hardwareAssets');

            // 1. Lấy danh sách công việc, thương vụ CRM & tài sản liên quan tới người dùng
            const [userCards, userDeals, userLicenses, userHardware] = await Promise.all([
                kanbanCards.find({
                    $or: [
                        { 'assignees.userId': id },
                        { 'assignees.userId': oid },
                        { createdBy: oid },
                    ],
                }).sort({ updatedAt: -1 }).limit(15).toArray(),
                crmDeals.find({
                    deletedAt: null,
                    $or: [{ ownerId: oid }, { ownerId: id }, { 'collaborators.userId': id }],
                }).sort({ updatedAt: -1 }).limit(10).toArray(),
                licenseRequests.find({
                    $or: [{ assignedMemberId: oid }, { assignedBy: oid }, { requestedBy: oid }],
                }).sort({ createdAt: -1 }).limit(10).toArray(),
                hardwareAssets.find({
                    $or: [{ createdBy: oid }, { createdBy: id }],
                }).sort({ createdAt: -1 }).limit(10).toArray(),
            ]);

            // Chuẩn hóa danh sách công việc / dự án
            const projects = [];
            let completedTasksCount = 0;

            for (const c of userCards) {
                const checklists = Array.isArray(c.checklists) ? c.checklists : [];
                const totalItems = checklists.length || 1;
                const doneItems = checklists.length
                    ? checklists.filter(x => x.isCompleted).length
                    : (c.columnStatus === 'DONE' ? 1 : 0);
                const progress = Math.round((doneItems / totalItems) * 100);
                if (progress === 100) completedTasksCount += 1;

                projects.push({
                    id: String(c._id),
                    title: c.title || 'Công việc triển khai',
                    subtitle: c.customerName || c.description?.slice(0, 60) || 'Dự án nội bộ Đất Việt',
                    category: 'Triển khai nội bộ',
                    icon: 'ri-kanban-view',
                    color: c.priority === 'URGENT' ? 'error' : c.priority === 'HIGH' ? 'warning' : 'primary',
                    totalTasks: `${doneItems}/${totalItems}`,
                    progress,
                    hours: `${Math.max(4, totalItems * 6)} giờ`,
                    dueDate: c.dueDate || c.updatedAt || c.createdAt,
                });
            }

            // Dòng thời gian hoạt động
            const activities = [];

            if (activities.length === 0) {
                if (u.lastLoginAt) {
                    activities.push({
                        id: 'act-login',
                        title: 'Đăng nhập hệ thống Đất Việt',
                        description: `Tài khoản ${u.email} truy cập cổng thông tin nội bộ`,
                        time: u.lastLoginAt,
                        color: 'primary',
                        tag: 'Hệ thống',
                    });
                }
                activities.push({
                    id: 'act-created',
                    title: 'Khởi tạo hồ sơ tài khoản',
                    description: `Tài khoản được thiết lập thuộc phòng ${u.employee?.department?.name || 'Ban Quản Trị'}`,
                    time: u.createdAt || new Date(),
                    color: 'success',
                    tag: 'Nhân sự',
                });
            }

            // Danh sách tài sản & bản quyền liên quan
            const assignedAssets = [
                ...userLicenses.map(l => ({
                    id: String(l._id),
                    code: l.code || l.requestCode || `REQ-${String(l._id).slice(-5).toUpperCase()}`,
                    name: l.licenseName || l.productName || 'Gói bản quyền phần mềm',
                    kind: 'Phần mềm',
                    status: l.status || 'ACTIVE',
                    date: l.createdAt || new Date(),
                    detail: l.customerName || 'Cấp phát nội bộ',
                })),
                ...userHardware.map(h => ({
                    id: String(h._id),
                    code: h.productCode || `HW-${String(h._id).slice(-4).toUpperCase()}`,
                    name: h.name || 'Thiết bị phần cứng',
                    kind: 'Phần cứng',
                    status: h.endDate && new Date(h.endDate) < new Date() ? 'EXPIRED' : 'ACTIVE',
                    date: h.startDate || h.createdAt || new Date(),
                    detail: h.supplier ? `NCC: ${h.supplier}` : `SL: ${h.quantity || 1}`,
                })),
            ];

            // Cài đặt thông báo mặc định nếu chưa có trong DB
            const defaultNotificationPrefs = [
                { key: 'warranty_alert', label: 'Cảnh báo sắp hết hạn bảo hành (30 ngày)', email: true, browser: true, app: true },
                { key: 'kanban_task', label: 'Phân công hoặc cập nhật công việc Kanban', email: true, browser: true, app: true },
                { key: 'new_device_login', label: 'Cảnh báo đăng nhập từ thiết bị mới', email: true, browser: true, app: false },
                { key: 'internal_chat', label: 'Tin nhắn mới và đề cập (@mention) nội bộ', email: false, browser: true, app: true },
            ];

            // Tài khoản kết nối mặc định nếu chưa có trong DB
            const defaultConnections = {
                apps: [
                    { key: 'google', name: 'Google Workspace', subtitle: 'Đồng bộ lịch công việc & Email công ty', icon: 'ri-google-fill', color: 'error', connected: true },
                    { key: 'microsoft', name: 'Microsoft 365', subtitle: 'Quản lý tài khoản Teams & Office', icon: 'ri-microsoft-fill', color: 'info', connected: true },
                    { key: 'github', name: 'GitHub', subtitle: 'Quản lý mã nguồn & dự án kỹ thuật', icon: 'ri-github-fill', color: 'secondary', connected: false },
                    { key: 'slack', name: 'Slack / Chat nội bộ', subtitle: 'Nhận thông báo tức thì theo phòng ban', icon: 'ri-slack-fill', color: 'warning', connected: true },
                    { key: 'zalo', name: 'Zalo Work', subtitle: 'Kết nối chăm sóc khách hàng qua Zalo', icon: 'ri-chat-3-fill', color: 'primary', connected: false },
                ],
                socials: [
                    { key: 'facebook', name: 'Facebook', handle: u.username ? `@${u.username}` : 'Chưa kết nối', icon: 'ri-facebook-circle-fill', color: 'info', connected: false },
                    { key: 'linkedin', name: 'LinkedIn', handle: u.username ? `in/${u.username}` : 'Chưa kết nối', icon: 'ri-linkedin-box-fill', color: 'primary', connected: true },
                    { key: 'telegram', name: 'Telegram', handle: u.phone || 'Chưa kết nối', icon: 'ri-telegram-fill', color: 'info', connected: false },
                ],
            };

            const defaultRecentDevices = [
                {
                    browser: 'Chrome trên Windows 11',
                    device: 'Máy tính văn phòng Đất Việt',
                    location: 'TP. Hồ Chí Minh, Việt Nam',
                    recentActivity: u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('vi-VN') : 'Hôm nay, 08:30',
                    icon: 'ri-windows-fill',
                    color: 'info',
                },
                {
                    browser: 'Safari trên iPhone',
                    device: 'Thiết bị di động cá nhân',
                    location: 'TP. Hồ Chí Minh, Việt Nam',
                    recentActivity: 'Hôm qua, 19:45',
                    icon: 'ri-smartphone-line',
                    color: 'success',
                },
                {
                    browser: 'Edge trên Windows',
                    device: 'Laptop công tác',
                    location: 'Hà Nội, Việt Nam',
                    recentActivity: '3 ngày trước',
                    icon: 'ri-macbook-line',
                    color: 'warning',
                },
            ];

            res.json({
                user: {
                    id: String(u._id),
                    fullName: u.fullName,
                    username: u.username || '',
                    email: u.email,
                    phone: u.phone || '',
                    avatar: u.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(u.fullName || 'User')}`,
                    role: u.role,
                    userType: u.userType || (u.role === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL'),
                    status: u.status || 'ACTIVE',
                    tags: u.tags || [],
                    dataScope: u.dataScope || 'ASSIGNED',
                    employeeCode: u.employee?.employeeCode || u.username || 'DVS',
                    department: u.employee?.department?.name || (u.role === 'CUSTOMER' ? 'Khách hàng' : 'Ban Quản Trị'),
                    departmentId: u.employee?.departmentId ? String(u.employee.departmentId) : null,
                    position: u.employee?.position?.title || (u.role === 'CUSTOMER' ? 'Đại diện Khách hàng' : 'Nhân sự'),
                    positionId: u.employee?.positionId ? String(u.employee.positionId) : null,
                    dateOfBirth: u.dateOfBirth || u.dob || u.employee?.dateOfBirth || null,
                    joinDate: u.employee?.joinDate || u.createdAt || null,
                    address: u.address || u.employee?.address || 'TP. Hồ Chí Minh, Việt Nam',
                    taxId: u.taxId || u.employee?.taxId || `MST-${u.employee?.employeeCode || '001'}`,
                    language: u.language || 'Tiếng Việt',
                    country: u.country || 'Việt Nam',
                    lastLoginAt: u.lastLoginAt || null,
                    createdAt: u.createdAt || null,
                },
                stats: {
                    tasksDone: completedTasksCount,
                    projectsCount: projects.length,
                    assetsCount: assignedAssets.length,
                    dealsCount: userDeals.length,
                },
                projects,
                activities,
                assignedAssets,
                security: {
                    twoFactorEnabled: !!u.twoFactorEnabled,
                    twoFactorPhone: u.twoFactorPhone || u.phone || '',
                    recentDevices: Array.isArray(u.recentDevices) && u.recentDevices.length > 0 ? u.recentDevices : defaultRecentDevices,
                },
                notificationPrefs: Array.isArray(u.notificationPrefs) && u.notificationPrefs.length > 0
                    ? u.notificationPrefs
                    : defaultNotificationPrefs,
                connections: u.connections && u.connections.apps ? u.connections : defaultConnections,
            });
        } catch (err) {
            console.error('Error fetching user full profile:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 4b. PUT /api/users/:id/security — Cập nhật cấu hình bảo mật (2FA)
    router.put('/:id/security', async (req, res) => {
        try {
            const { id } = req.params;
            if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID người dùng không hợp lệ' });

            const { twoFactorEnabled, twoFactorPhone } = req.body;
            await users.updateOne(
                { _id: new ObjectId(id) },
                {
                    $set: {
                        twoFactorEnabled: !!twoFactorEnabled,
                        twoFactorPhone: twoFactorPhone ? String(twoFactorPhone).trim() : '',
                        updatedAt: new Date(),
                    },
                }
            );
            res.json({ message: 'Đã cập nhật cấu hình bảo mật xác thực 2 bước!' });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // 4c. PUT /api/users/:id/notifications — Lưu tùy chọn thông báo
    router.put('/:id/notifications', async (req, res) => {
        try {
            const { id } = req.params;
            if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID người dùng không hợp lệ' });

            const { notificationPrefs } = req.body;
            if (!Array.isArray(notificationPrefs)) {
                return res.status(400).json({ error: 'Dữ liệu cài đặt thông báo không hợp lệ' });
            }

            await users.updateOne(
                { _id: new ObjectId(id) },
                { $set: { notificationPrefs, updatedAt: new Date() } }
            );
            res.json({ message: 'Đã lưu cài đặt thông báo thành công!' });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // 4d. PUT /api/users/:id/connections — Lưu trạng thái kết nối ứng dụng & mạng xã hội
    router.put('/:id/connections', async (req, res) => {
        try {
            const { id } = req.params;
            if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID người dùng không hợp lệ' });

            const { connections } = req.body;
            await users.updateOne(
                { _id: new ObjectId(id) },
                { $set: { connections, updatedAt: new Date() } }
            );
            res.json({ message: 'Đã cập nhật kết nối tài khoản!' });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // 4. GET /api/users/:id — Chi tiết 1 người dùng
    router.get('/:id', async (req, res) => {
        try {
            const { id } = req.params;
            if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID người dùng không hợp lệ' });

            const u = await users.findOne({ _id: new ObjectId(id) });
            if (!u) return res.status(404).json({ error: 'Không tìm thấy người dùng' });

            res.json({
                id: String(u._id),
                fullName: u.fullName,
                username: u.username || '',
                email: u.email,
                phone: u.phone || '',
                avatar: u.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(u.fullName || 'User')}`,
                role: u.role,
                userType: u.userType || (u.role === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL'),
                status: u.status || 'ACTIVE',
                tags: u.tags || [],
                dataScope: u.dataScope || 'ASSIGNED',
                employee: u.employee || null,
                lastLoginAt: u.lastLoginAt || null,
                createdAt: u.createdAt || null,
            });
        } catch (err) {
            console.error('Error fetching user detail:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 5. POST /api/users — Thêm người dùng mới
    router.post('/', async (req, res) => {
        try {
            const {
                fullName,
                email,
                username,
                phone,
                role = 'EMPLOYEE',
                departmentId,
                positionId,
                tags = [],
                status = 'ACTIVE',
                password = '123456',
                avatar,
            } = req.body;

            if (!fullName || !fullName.trim()) {
                return res.status(400).json({ error: 'Họ và tên không được để trống' });
            }
            if (!email || !email.trim()) {
                return res.status(400).json({ error: 'Email không được để trống' });
            }

            const cleanEmail = email.trim().toLowerCase();
            const existingEmail = await users.findOne({ email: cleanEmail });
            if (existingEmail) {
                return res.status(400).json({ error: `Email "${cleanEmail}" đã được sử dụng!` });
            }

            // Sinh username nếu trống
            let cleanUsername = username && username.trim()
                ? username.trim().toLowerCase()
                : cleanEmail.split('@')[0];

            const existingUsername = await users.findOne({ username: cleanUsername });
            if (existingUsername) {
                cleanUsername = `${cleanUsername}_${Date.now().toString().slice(-4)}`;
            }

            // Lấy thông tin phòng ban & chức vụ snapshot
            let deptDoc = null;
            let posDoc = null;
            if (departmentId && ObjectId.isValid(departmentId)) {
                deptDoc = await departments.findOne({ _id: new ObjectId(departmentId) });
            }
            if (positionId && ObjectId.isValid(positionId)) {
                posDoc = await positions.findOne({ _id: new ObjectId(positionId) });
            }

            const now = new Date();
            const totalCount = await users.countDocuments({});
            const employeeCode = `DVS${String(totalCount + 1).padStart(3, '0')}`;

            const cleanTags = Array.isArray(tags)
                ? tags.map(t => String(t).trim().toUpperCase()).filter(Boolean)
                : [];

            const isCustomer = role.toUpperCase() === 'CUSTOMER';

            const newUserDoc = {
                username: cleanUsername,
                email: cleanEmail,
                passwordHash: hashPassword((password && String(password).trim()) || '123456'),
                mustChangePassword: true,
                fullName: fullName.trim(),
                phone: phone ? phone.trim() : null,
                avatar: avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(fullName.trim())}`,
                role: role.toUpperCase(),
                userType: isCustomer ? 'CUSTOMER' : 'INTERNAL',
                tags: cleanTags,
                dataScope: isCustomer ? 'ASSIGNED' : (['SUPER_ADMIN', 'ADMIN'].includes(role.toUpperCase()) ? 'ALL' : 'DEPARTMENT'),
                permissions: [],
                status: status.toUpperCase(),
                createdAt: now,
                updatedAt: now,
                employee: isCustomer ? null : {
                    employeeCode,
                    departmentId: deptDoc ? deptDoc._id : null,
                    department: deptDoc ? { code: deptDoc.code, name: deptDoc.name } : null,
                    positionId: posDoc ? posDoc._id : null,
                    position: posDoc ? { code: posDoc.code, title: posDoc.title } : null,
                    joinDate: now,
                    status: 'WORKING',
                },
            };

            const result = await users.insertOne(newUserDoc);

            if (io) {
                io.emit('user_created', {
                    userId: String(result.insertedId),
                    fullName: newUserDoc.fullName,
                    role: newUserDoc.role,
                });
            }

            res.status(201).json({
                message: 'Tạo tài khoản người dùng thành công!',
                id: String(result.insertedId),
                ...newUserDoc,
            });
        } catch (err) {
            console.error('Error creating user:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 6. PUT /api/users/:id — Cập nhật thông tin người dùng
    router.put('/:id', async (req, res) => {
        try {
            const { id } = req.params;
            if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID người dùng không hợp lệ' });

            const {
                fullName,
                username,
                email,
                phone,
                role,
                departmentId,
                positionId,
                tags,
                status,
                password,
                avatar,
                dateOfBirth,
                address,
                taxId,
                language,
                country,
                dataScope,
            } = req.body;

            const existingUser = await users.findOne({ _id: new ObjectId(id) });
            if (!existingUser) return res.status(404).json({ error: 'Không tìm thấy người dùng' });

            const updateFields = { updatedAt: new Date() };

            if (fullName && fullName.trim()) updateFields.fullName = fullName.trim();
            if (username && username.trim()) updateFields.username = username.trim().toLowerCase();
            if (phone !== undefined) updateFields.phone = phone ? phone.trim() : null;
            if (avatar) updateFields.avatar = avatar;
            if (dateOfBirth !== undefined) updateFields.dateOfBirth = dateOfBirth || null;
            if (address !== undefined) updateFields.address = address ? address.trim() : '';
            if (taxId !== undefined) updateFields.taxId = taxId ? taxId.trim() : '';
            if (language !== undefined) updateFields.language = language ? language.trim() : 'Tiếng Việt';
            if (country !== undefined) updateFields.country = country ? country.trim() : 'Việt Nam';
            if (dataScope !== undefined) updateFields.dataScope = dataScope;

            if (email && email.trim()) {
                const cleanEmail = email.trim().toLowerCase();
                if (cleanEmail !== existingUser.email) {
                    const dup = await users.findOne({ email: cleanEmail, _id: { $ne: new ObjectId(id) } });
                    if (dup) return res.status(400).json({ error: `Email "${cleanEmail}" đã được sử dụng!` });
                    updateFields.email = cleanEmail;
                }
            }

            if (role) {
                updateFields.role = role.toUpperCase();
                updateFields.userType = role.toUpperCase() === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL';
            }

            if (status) {
                updateFields.status = status.toUpperCase();
            }

            if (tags && Array.isArray(tags)) {
                updateFields.tags = tags.map(t => String(t).trim().toUpperCase()).filter(Boolean);
            }

            if (password && password.trim()) {
                updateFields.passwordHash = hashPassword(password.trim());
            }

            // Cập nhật snapshot phòng ban / chức vụ
            let deptDoc = null;
            let posDoc = null;
            if (departmentId && ObjectId.isValid(departmentId)) {
                deptDoc = await departments.findOne({ _id: new ObjectId(departmentId) });
            }
            if (positionId && ObjectId.isValid(positionId)) {
                posDoc = await positions.findOne({ _id: new ObjectId(positionId) });
            }

            if (existingUser.employee || deptDoc || posDoc) {
                const emp = existingUser.employee || {
                    employeeCode: existingUser.username || 'DVS',
                    joinDate: existingUser.createdAt || new Date(),
                    status: 'WORKING',
                };
                if (deptDoc) {
                    emp.departmentId = deptDoc._id;
                    emp.department = { code: deptDoc.code, name: deptDoc.name };
                }
                if (posDoc) {
                    emp.positionId = posDoc._id;
                    emp.position = { code: posDoc.code, title: posDoc.title };
                }
                updateFields.employee = emp;
            }

            await users.updateOne({ _id: new ObjectId(id) }, { $set: updateFields });

            if (io) {
                io.emit('user_updated', { userId: id, ...updateFields });
            }

            res.json({ message: 'Cập nhật người dùng thành công!', id, ...updateFields });
        } catch (err) {
            console.error('Error updating user:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 7. PATCH /api/users/:id/status — Đổi trạng thái nhanh (Khóa / Mở khóa)
    router.patch('/:id/status', async (req, res) => {
        try {
            const { id } = req.params;
            const { status } = req.body;
            if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID không hợp lệ' });

            // Kiểm giá trị TRƯỚC khi ghi.
            //
            // Bản cũ ghi thẳng giá trị client gửi. $jsonSchema của collection
            // users (db/schema.js dòng 89) chỉ nhận ACTIVE / INACTIVE /
            // SUSPENDED, nên một giá trị lạ bị validator chặn ở tầng database và
            // nổi lên thành HTTP 500 — lỗi nhập liệu mà giao diện không hiện
            // được lý do (kiểm thử 02.3).
            const ALLOWED_STATUS = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];
            const newStatus = status ? String(status).toUpperCase() : 'ACTIVE';
            if (!ALLOWED_STATUS.includes(newStatus)) {
                return res.status(400).json({
                    error: `Trạng thái không hợp lệ: chỉ nhận ${ALLOWED_STATUS.join(' / ')}`,
                    field: 'status',
                });
            }

            const upd = await users.updateOne(
                { _id: new ObjectId(id) },
                { $set: { status: newStatus, updatedAt: new Date() } },
            );
            // updateOne không khớp vẫn trả thành công, nên phải tự kiểm: trước
            // đây đổi trạng thái một id không tồn tại cũng nhận 200.
            if (upd.matchedCount === 0) {
                return res.status(404).json({ error: 'Không tìm thấy tài khoản' });
            }

            res.json({ message: `Đã đổi trạng thái tài khoản thành ${newStatus}`, id, status: newStatus });
        } catch (err) {
            console.error('Error toggling status:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 8. POST /api/users/:id/reset-password — Đặt lại mật khẩu
    router.post('/:id/reset-password', async (req, res) => {
        try {
            const { id } = req.params;
            const { newPassword = '123456' } = req.body;
            if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID không hợp lệ' });

            await users.updateOne(
                { _id: new ObjectId(id) },
                { $set: { passwordHash: hashPassword(String(newPassword).trim()), mustChangePassword: true, updatedAt: new Date() } }
            );

            res.json({ message: 'Đặt lại mật khẩu thành công!', id, newPassword });
        } catch (err) {
            console.error('Error resetting password:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 9. DELETE /api/users/:id — Xóa người dùng (Bảo vệ Super Admin)
    router.delete('/:id', async (req, res) => {
        try {
            const { id } = req.params;
            if (!ObjectId.isValid(id)) return res.status(400).json({ error: 'ID không hợp lệ' });

            const targetUser = await users.findOne({ _id: new ObjectId(id) });
            if (!targetUser) return res.status(404).json({ error: 'Không tìm thấy người dùng' });

            if (targetUser.role === 'SUPER_ADMIN') {
                return res.status(403).json({ error: 'Không thể xóa tài khoản Quản Trị Viên Cấp Cao (Super Admin)!' });
            }

            await users.deleteOne({ _id: new ObjectId(id) });

            if (io) {
                io.emit('user_deleted', { userId: id });
            }

            res.json({ message: `Đã xóa người dùng ${targetUser.fullName} thành công!`, id });
        } catch (err) {
            console.error('Error deleting user:', err);
            res.status(500).json({ error: err.message });
        }
    });

    // 10. POST /api/users/bulk-delete — Xóa hàng loạt
    router.post('/bulk-delete', async (req, res) => {
        try {
            const { userIds = [] } = req.body;
            if (!Array.isArray(userIds) || userIds.length === 0) {
                return res.status(400).json({ error: 'Danh sách ID không được rỗng' });
            }

            const validOids = userIds.filter(id => ObjectId.isValid(id)).map(id => new ObjectId(id));
            // Không xóa SUPER_ADMIN
            const deleteResult = await users.deleteMany({
                _id: { $in: validOids },
                role: { $ne: 'SUPER_ADMIN' },
            });

            res.json({
                message: `Đã xóa ${deleteResult.deletedCount} người dùng thành công!`,
                deletedCount: deleteResult.deletedCount,
            });
        } catch (err) {
            console.error('Error bulk deleting users:', err);
            res.status(500).json({ error: err.message });
        }
    });

    return router;
};
