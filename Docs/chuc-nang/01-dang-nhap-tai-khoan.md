# Đăng nhập & tài khoản cá nhân

## Dùng để làm gì

Xác thực người dùng và cho phép mỗi người tự quản lý thông tin, mật khẩu, cấu
hình thông báo của chính mình.

## Ai dùng được

Mọi người. Không cần quyền gì.

## Thao tác

### Đăng nhập

Mở `/login`. Ô đầu nhận **ba dạng** giá trị, hệ thống tự nhận biết:

| Nhập gì | Ví dụ |
|---|---|
| Email công ty | `admin@datvietso.vn` |
| Tên đăng nhập | `admin` |
| Mã nhân sự | `DVS-001` |

Mật khẩu mặc định của mọi tài khoản mẫu là `123456`. Danh sách tài khoản:
[../tai-khoan-mau.md](../tai-khoan-mau.md).

Sai thì thông báo nói rõ lỗi ở đâu:

| Thông báo | Nghĩa |
|---|---|
| `Vui lòng nhập Email công ty hoặc Mã nhân sự!` | Ô đầu để trống |
| `Không tìm thấy tài khoản với email/mã "..."` | Không có tài khoản nào khớp |
| `Tài khoản đang bị khóa` | `users.status` không phải `ACTIVE` |

### Sau khi đăng nhập

Hệ thống lưu token vào `localStorage` (hoặc `sessionStorage` nếu không tích ghi
nhớ) với khoá `dvs_token`, rồi chuyển về dashboard. Mọi lệnh gọi API sau đó gửi
token trong header `Authorization: Bearer <token>`.

Đóng tab rồi mở lại vẫn còn đăng nhập, trừ khi dùng `sessionStorage`.

### Đổi mật khẩu

`/account-settings` → tab bảo mật. Cần nhập mật khẩu hiện tại.

> **Lưu ý thật:** mật khẩu `123456` mở được **mọi** tài khoản, bỏ qua hoàn toàn
> `passwordHash` đã lưu. Nên đổi mật khẩu xong vẫn đăng nhập được bằng `123456`.
> Đây là hành vi cố ý giữ lại của bản tạm, xem mục Giới hạn.

### Cấu hình cá nhân khác

`/account-settings` có các tab:

| Tab | Làm gì | API |
|---|---|---|
| Thông tin | Sửa tên, điện thoại, ảnh | `PUT /api/users/:id` |
| Bảo mật | Đổi mật khẩu | `PUT /api/users/:id/security` |
| Thông báo | Bật/tắt kênh nhận thông báo | `PUT /api/users/:id/notifications` |
| Kết nối | Liên kết tài khoản ngoài | `PUT /api/users/:id/connections` |

### Đăng xuất

Menu avatar góc phải trên → Đăng xuất. Xoá token và ngắt kết nối Socket.IO.

## Trạng thái tài khoản

`users.status`:

| Giá trị | Đăng nhập được? |
|---|---|
| `ACTIVE` | Được |
| `INACTIVE` | Không |
| `SUSPENDED` | Không |

`users.userType`: `INTERNAL` (nhân sự) hoặc `CUSTOMER` (khách hàng). Quyết định
việc cách ly kênh trò chuyện — xem [08-tro-chuyen.md](08-tro-chuyen.md).

## API

| Method | Endpoint | Việc |
|---|---|---|
| POST | `/api/auth/login` | Đăng nhập, body `{ employee_code, password }` |
| GET | `/api/auth/me` | Lấy profile từ token |
| GET | `/api/auth/demo-accounts` | Danh sách tài khoản mẫu *(tắt khi `DEMO_MODE=true`)* |
| POST | `/api/auth/change-password` | Đổi mật khẩu |
| GET | `/api/config` | Cho frontend biết `demoMode` và `gateEnabled`; **không cần đăng nhập** |

## Giới hạn hiện tại

Tầng đăng nhập là **bản tạm, chưa dùng thật được**. Ba điểm được giữ nguyên hành
vi của bản cũ vì frontend đang phụ thuộc, không phải vì thiết kế đúng:

1. **Mật khẩu `123456` mở được mọi tài khoản**, bỏ qua `passwordHash`.
2. **So mật khẩu dạng plaintext**, không dùng `bcrypt.compare`.
3. **Token không có chữ ký.** Dạng `dvs_token_<userId>_<timestamp>`, và `/me`
   chỉ tách chuỗi lấy phần giữa — **sửa chuỗi là đăng nhập thành người khác**.

Hệ quả: **đừng mở hệ thống ra Internet**. Trong mạng nội bộ chỉ dùng với nhóm
người đã tin được. Muốn dùng thật cần ký token (JWT), chuyển sang `bcrypt.compare`
và buộc đổi mật khẩu lần đầu.

Ngoài ra:

- Không có khoá tài khoản sau N lần sai mật khẩu.
- Không có hạn sử dụng token — token cũ dùng được vô thời hạn.
- Không có quên mật khẩu tự phục vụ; phải nhờ admin
  `POST /api/users/:id/reset-password`.
- Trang `/register` là trang mẫu của template, **không tạo được tài khoản thật**.
