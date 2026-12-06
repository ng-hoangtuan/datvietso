# Người dùng & nhân sự

## Dùng để làm gì

Quản lý danh sách tài khoản và hồ sơ nhân sự: thêm người mới, sửa thông tin,
khoá/mở tài khoản, xem hồ sơ đầy đủ của một người, và xử lý offboarding khi
nhân sự rời công ty.

Trong hệ thống này **tài khoản và nhân sự là một bản ghi** (`users`), không tách
thành hai bảng. Thông tin nhân sự nằm trong `users.employee` — phòng ban và chức
vụ được lưu dạng snapshot nên mở danh sách không phải join.

## Ai dùng được

| Thao tác | Vai trò |
|---|---|
| Xem danh sách, xem hồ sơ | Mọi người |
| Thêm / sửa / xoá tài khoản | `SUPER_ADMIN`, `ADMIN` |
| Đổi trạng thái tài khoản | `SUPER_ADMIN`, `ADMIN` |
| Đặt lại mật khẩu | `SUPER_ADMIN`, `ADMIN` |
| Offboarding | `SUPER_ADMIN`, `ADMIN`, `HR_MANAGER` |

## Thao tác

### Xem danh sách — `/apps/user/list`

Bảng có lọc theo vai trò, trạng thái, phòng ban và tìm theo tên/mã/email. Hỗ trợ
phân trang. Phía trên có các ô thống kê (`GET /api/users/stats`).

Danh mục để lọc (phòng ban, chức vụ, nhãn) lấy từ `GET /api/users/metadata`, nên
không cần hard-code trong giao diện.

### Xem hồ sơ một người — `/apps/user/view/:id`

`GET /api/users/:id/profile` trả về hồ sơ gộp trong **một** lần gọi:

- Thông tin cá nhân, phòng ban, chức vụ
- Hợp đồng và trạng thái làm việc
- Tài sản đang giữ
- Thẻ việc Kanban đang được giao
- Quyền hiện có

### Thêm người mới

`POST /api/users`. Mã nhân sự `employeeCode` do **server tự sinh** theo số lượng
user hiện có, không nhận giá trị client gửi lên.

> **Cạm bẫy đã biết:** vì mã sinh theo *số lượng*, xoá người rồi thêm lại có thể
> ra mã **trùng** với người đã xoá. Gửi `employeeCode` lên cũng bị bỏ qua. Bộ
> kiểm thử ghi nhận điểm này ở mục lưu ý số 4.

### Sửa thông tin

`PUT /api/users/:id`. Sửa phòng ban hoặc chức vụ sẽ cập nhật lại snapshot trong
`users.employee`.

### Khoá / mở tài khoản

`PATCH /api/users/:id/status` với một trong ba giá trị:

| Giá trị | Nghĩa |
|---|---|
| `ACTIVE` | Bình thường, đăng nhập được |
| `INACTIVE` | Tạm ngưng |
| `SUSPENDED` | Bị khoá |

Giá trị ngoài danh sách trả **400** kèm tên trường sai; id không tồn tại trả
**404**. (Trước đây hai trường hợp này trả 500 — đã sửa.)

### Đặt lại mật khẩu

`POST /api/users/:id/reset-password`. Chỉ admin. Mật khẩu mới do admin đặt và
phải thông báo cho người dùng qua kênh khác — hệ thống không gửi email.

### Xoá tài khoản

- Một người: `DELETE /api/users/:id`
- Nhiều người: `POST /api/users/bulk-delete`

> Kiểm tài sản người đó đang giữ **trước khi** xoá, nếu không bản ghi bàn giao sẽ
> trỏ tới một `userId` không còn tồn tại. Dùng offboarding thay vì xoá thẳng.

### Offboarding — nhân sự rời công ty

Hai bước, cố ý tách ra để xem trước rồi mới thực hiện:

1. **Xem trước:** `GET /api/employees/:id/offboarding-summary` — liệt kê tài sản
   đang giữ, bản quyền đang dùng, việc đang mở.
2. **Thực hiện:** `POST /api/employees/:id/offboard-execute` — thu hồi tài sản,
   trả key về kho, đổi trạng thái nhân sự.

## Trạng thái & danh mục

### Trạng thái làm việc — `users.employee.status`

`PROBATION` · `WORKING` · `ON_LEAVE` · `RESIGNED`

### Loại hợp đồng — `users.employee.contractType`

`PROBATION` · `OFFICIAL_1Y` · `OFFICIAL_3Y` · `INDEFINITE` · `INTERNSHIP`

### Nhãn phòng ban — `users.tags`

Nhãn dùng để phân luồng kênh trò chuyện và lọc danh sách, một người có nhiều
nhãn. Dữ liệu mẫu dùng: `BGD`, `LEAD`, `HR`, `SALES`, `TECH`, `IT`, `QA`.

Quản lý nhãn cần quyền `chat.manage_tag` — xem [08-tro-chuyen.md](08-tro-chuyen.md).

### Chấm công & nghỉ phép

Hai collection đã có dữ liệu mẫu (`attendances` 2.781 bản ghi,
`leaveRequests` 160) với enum đầy đủ:

- Chấm công: `ON_TIME` · `LATE` · `EARLY_LEAVE` · `ABSENT` · `HOLIDAY` · `WEEKEND`
- Loại nghỉ: `ANNUAL` · `SICK` · `UNPAID` · `MATERNITY` · `COMPENSATORY`
- Trạng thái đơn: `PENDING` · `APPROVED` · `REJECTED` · `CANCELLED`

**Nhưng chưa có API lẫn giao diện** cho hai phân hệ này — xem mục Giới hạn.

## API

| Method | Endpoint | Việc |
|---|---|---|
| GET | `/api/users` | Danh sách, có lọc và phân trang |
| GET | `/api/users/stats` | Số liệu tổng quan |
| GET | `/api/users/metadata` | Danh mục phòng ban, chức vụ, nhãn |
| GET | `/api/users/:id` | Một người, thông tin cơ bản |
| GET | `/api/users/:id/profile` | Hồ sơ đầy đủ (tài sản, việc, quyền) |
| POST | `/api/users` | Thêm người |
| PUT | `/api/users/:id` | Sửa thông tin |
| PATCH | `/api/users/:id/status` | Đổi trạng thái |
| POST | `/api/users/:id/reset-password` | Đặt lại mật khẩu |
| DELETE | `/api/users/:id` | Xoá một người |
| POST | `/api/users/bulk-delete` | Xoá nhiều người |
| PUT | `/api/users/:id/security` | Đổi mật khẩu của chính mình |
| PUT | `/api/users/:id/notifications` | Cấu hình thông báo |
| PUT | `/api/users/:id/connections` | Liên kết tài khoản ngoài |
| GET | `/api/employees/:id/offboarding-summary` | Xem trước offboarding |
| POST | `/api/employees/:id/offboard-execute` | Thực hiện offboarding |

Cả `/api/users` và `/api/employees` đều nằm sau `requireActor`, nên gọi ẩn danh
trả **401**.

## Giới hạn hiện tại

- **Chấm công và nghỉ phép chưa có API lẫn giao diện.** Dữ liệu mẫu đã nạp và
  schema đã khai đủ, nhưng không mount route nào nên chỉ đọc được trực tiếp từ
  database.
- **Mã nhân sự có thể trùng** sau khi xoá người, vì sinh theo số lượng user.
- **Không có nhật ký thay đổi hồ sơ nhân sự.** Tài sản có `assetAuditLogs`,
  nhân sự thì không — sửa phòng ban hay chức vụ của ai không để lại vết.
- **Xoá tài khoản là xoá cứng**, không soft-delete. Bản ghi liên quan (bàn giao,
  tin nhắn, thẻ việc) giữ lại `userId` đã mất.
- **Không gửi email** khi tạo tài khoản hay đặt lại mật khẩu.
