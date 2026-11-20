2. Phân hệ Phân quyền linh động (PBAC & Data Scope)
2.1. Kiến trúc phân quyền kết hợp
Thay vì gán cứng quyền theo chức danh trong mã nguồn, hệ thống áp dụng mô hình PBAC (Permission-Based Access Control) kết hợp với Phạm vi dữ liệu (Data Scope). Admin có thể dùng nhóm quyền mẫu để gán nhanh hoặc bật/tắt chi tiết từng hành động nhỏ nhất cho từng nhân viên trên Tab Phân quyền.
2.2. Thiết kế cơ sở dữ liệu (Database Schema)
Tên bảng
Mục đích
Các trường dữ liệu chính
permissions
Danh mục toàn bộ mã quyền hành động nhỏ nhất trong hệ thống (seed sẵn).
id, code (vd: qlts.create), name (vd: Thêm tài sản), module (vd: QLTS, LICENSE, CHAT)
roles
Các nhóm quyền mẫu (Template) giúp Admin áp dụng nhanh cho nhân sự mới.
id, name (vd: Admin, IT Lead, IT Member, Nhân viên kho)
role_permissions
Danh sách các quyền mặc định đi kèm với từng Role mẫu.
role_id, permission_id
user_permissions
Bảng quyết định thực tế, lưu danh sách quyền riêng của từng nhân viên do Admin tùy chỉnh.
user_id, permission_id, is_allowed (true/false), granted_by (ID Admin cấp)


Cơ chế thao tác trên giao diện Tab Phân quyền:

Admin chọn một tài khoản nhân viên $\rightarrow$ hệ thống hiển thị ma trận checkbox chia theo từng Module.
Admin có thể bấm Áp dụng mẫu (Role) để tự động tick sẵn các quyền cơ bản theo vị trí.
Admin tự do tick bổ sung hoặc bỏ tick từng quyền lẻ cho riêng nhân viên đó (ví dụ: cấp thêm quyền điều phối nhân sự cho một IT Member khi IT Lead vắng mặt).
2.3. Ma trận chia nhỏ quyền (Permission Matrix)
Module
Mã quyền (code)
Tên hiển thị cho Admin tick
Ý nghĩa nghiệp vụ
 QLTS
qlts.view
Xem danh sách tài sản
Mở trang QLTS và xem thông tin cơ bản
 QLTS
qlts.create
Thêm mới tài sản
Nhập tài sản/thiết bị mới vào hệ thống
 QLTS
qlts.update
Chỉnh sửa tài sản
Sửa thông tin cấu hình, trạng thái tài sản
 QLTS
qlts.delete
Xóa tài sản
Xóa bản ghi tài sản (ưu tiên xóa mềm - soft delete)
 Pool Key & License
pool.view
Xem kho Key
Xem số lượng và tình trạng Key trong Pool
 Pool Key & License
pool.manage
Quản lý kho Key
Nhập Key mới vào Pool, thu hồi Key về Pool
 Pool Key & License
license.assign_staff
Điều phối nhân sự xử lý
Chọn IT Member phụ trách khách hàng (IT Lead / Admin)
 Pool Key & License
license.allocate_key
Cấp Key từ Pool
Chọn Key trong Pool giao cho IT Member (Admin)
 Pool Key & License
license.execute
Đăng ký Key cho khách
Nhận Key được cấp và kích hoạt cho khách (IT Member)
 Pool Key & License
license.renew_revoke
Gia hạn / Thu hồi License
Thực hiện gia hạn hoặc thu hồi bản quyền của khách
 CRM & Kanban
crm.view
Xem danh sách khách hàng
Truy cập module CRM và bảng Kanban của khách hàng
 CRM & Kanban
crm.manage
Thêm / Sửa khách hàng
Tạo mới hoặc cập nhật hồ sơ khách hàng
 Chat & Tag
chat.manage_tag
Quản lý Tag phòng ban
Gắn/gỡ Tag phòng ban trên tài khoản nhân sự
 Phân quyền
iam.view
Xem Tab phân quyền
Xem nhân viên nào đang sở hữu quyền gì
 Phân quyền
iam.edit
Cấp / Thu hồi quyền
Được phép thay đổi checkbox quyền của nhân sự khác

2.4. Phân tầng Phạm vi dữ liệu (Data Scope)
Bên cạnh quyền hành động (được làm gì), mỗi nhân viên được cấu hình thêm trường data_scope để kiểm soát phạm vi dữ liệu được phép truy cập:

ALL (Toàn hệ thống): Dành cho Admin — xem và thao tác trên toàn bộ khách hàng, tài sản và phòng chat.
DEPARTMENT (Theo phòng ban / Tag): Dành cho IT Lead hoặc trưởng nhóm — xem toàn bộ khách hàng, công việc và dữ liệu thuộc phòng ban mình quản lý.
ASSIGNED (Chỉ việc được giao): Dành cho IT Member — API tự động lọc dữ liệu theo người được giao (WHERE assigned_to = current_user_id), đảm bảo nhân viên chỉ thấy đúng khách hàng và Key thuộc trách nhiệm của mình.
2.5. Các quy tắc ràng buộc bảo vệ hệ thống
Ràng buộc phụ thuộc (Dependency Check): Khi Admin tick chọn quyền Sửa (update) hoặc Xóa (delete), giao diện tự động tick kèm quyền Xem (view). Ngược lại, khi bỏ tick quyền Xem, hệ thống tự động gỡ toàn bộ quyền Thêm/Sửa/Xóa thuộc phân hệ đó.
Bảo vệ tài khoản Super Admin: Luôn duy trì ít nhất 1 tài khoản quản trị gốc không thể bị tự gỡ quyền iam.edit để tránh khóa quyền quản trị toàn hệ thống.
Cập nhật quyền tức thì (Cache Invalidation): Không lưu cứng danh sách quyền trong JWT Token có thời hạn dài; lưu quyền trên cache (Redis/Memory) và xóa cache ngay khi Admin bấm Lưu để quyền mới có hiệu lực ngay lập tức mà không cần nhân viên đăng xuất.
