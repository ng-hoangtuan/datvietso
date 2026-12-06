# Phân quyền

## Dùng để làm gì

Quyết định ai được làm gì, ở mức **từng hành động nhỏ nhất** thay vì gán cứng
theo chức danh. Admin có thể áp một nhóm quyền mẫu cho nhanh, rồi bật/tắt chi
tiết từng quyền cho từng người.

Mô hình: **PBAC** (Permission-Based Access Control) kết hợp **phạm vi dữ liệu**
(Data Scope). Quyền trả lời câu hỏi *"được làm hành động này không"*, phạm vi trả
lời *"trên dữ liệu của ai"*.

## Ai dùng được

| Thao tác | Quyền cần có |
|---|---|
| Mở tab Phân quyền, xem ai có quyền gì | `iam.view` |
| Tick / bỏ tick quyền của người khác | `iam.edit` |

## Thao tác

### Mở tab — `/permissions`

Bảng ma trận: hàng là nhân sự, cột là 15 mã quyền, nhóm theo module.
`GET /api/permissions/matrix`.

### Áp nhóm quyền mẫu

Chọn người → chọn nhóm mẫu → áp dụng. `POST /api/permissions/apply-role`.
Nhanh hơn tick 15 ô, và đặt luôn phạm vi dữ liệu mặc định của nhóm đó.

### Tick từng quyền

`POST /api/permissions/user/:id`. Hệ thống tự áp **ràng buộc phụ thuộc**: tick
một quyền hành động thì quyền xem tương ứng tự được tick kèm, vì không xem được
thì làm sao mà sửa.

| Tick quyền này | Tự thêm |
|---|---|
| `qlts.create` / `qlts.update` / `qlts.delete` | `qlts.view` |
| `pool.manage` / `license.*` | `pool.view` |
| `crm.manage` | `crm.view` |

### Xem quyền của một người

`GET /api/permissions/user/:id`. Mỗi người có bản ghi riêng trong
`userPermissions` lưu quyền được cấp thêm và lịch sử cấp quyền.

### Quyền của chính mình

`GET /api/permissions/my-permissions`. Frontend gọi lúc đăng nhập để ẩn/hiện menu
và nút. **Đây chỉ là lớp hiển thị** — server vẫn kiểm lại ở mọi endpoint.

## Danh mục 15 quyền

### Module QLTS — tài sản

| Mã | Tên |
|---|---|
| `qlts.view` | Xem danh sách tài sản |
| `qlts.create` | Thêm mới tài sản |
| `qlts.update` | Chỉnh sửa tài sản |
| `qlts.delete` | Xoá bản ghi tài sản |

### Module LICENSE — kho key & bản quyền

| Mã | Tên |
|---|---|
| `pool.view` | Xem kho Key |
| `pool.manage` | Nhập key mới vào kho, thu hồi key về kho |
| `license.assign_staff` | Điều phối nhân sự IT xử lý |
| `license.allocate_key` | Cấp key từ kho cho IT Member |
| `license.execute` | Đăng ký / kích hoạt key cho khách |
| `license.renew_revoke` | Gia hạn / thu hồi bản quyền |

### Module CRM

| Mã | Tên |
|---|---|
| `crm.view` | Xem danh sách khách hàng và bảng Kanban |
| `crm.manage` | Thêm / sửa hồ sơ khách hàng |

### Module CHAT

| Mã | Tên |
|---|---|
| `chat.manage_tag` | Gắn / gỡ nhãn phòng ban trên tài khoản nhân sự |

### Module IAM — phân quyền

| Mã | Tên |
|---|---|
| `iam.view` | Xem tab phân quyền |
| `iam.edit` | Cấp / thu hồi quyền của người khác |

## Phạm vi dữ liệu

`users.dataScope` hoặc `userPermissions.dataScope`:

| Giá trị | Thấy được dữ liệu của |
|---|---|
| `ALL` | Toàn hệ thống |
| `DEPARTMENT` | Phòng ban của mình |
| `ASSIGNED` | Chỉ những gì được giao cho mình |

Không khai gì thì mặc định là `ASSIGNED` — chặt nhất, đúng hướng.

## Năm nhóm quyền mẫu

| Nhóm | Phạm vi mặc định | Quyền |
|---|---|---|
| `ADMIN` — Quản trị viên | `ALL` | Cả 15 quyền |
| `IT_LEAD` — Trưởng nhóm IT | `DEPARTMENT` | 12 quyền: QLTS (trừ delete), toàn bộ LICENSE, CRM, `chat.manage_tag`, `iam.view` |
| `IT_MEMBER` — Kỹ thuật viên IT | `ASSIGNED` | 4 quyền: `qlts.view`, `pool.view`, `license.execute`, `crm.view` |
| `WAREHOUSE_STAFF` — Nhân viên kho | `DEPARTMENT` | 5 quyền: QLTS (trừ delete), `pool.view`, `pool.manage` |
| `SALES_STAFF` — Nhân viên kinh doanh | `DEPARTMENT` | 4 quyền: `crm.view`, `crm.manage`, `pool.view`, `qlts.view` |

## Quan hệ giữa vai trò và quyền

Hai thứ **khác nhau** và cùng tồn tại:

- `users.role` (8 vai trò) — dùng cho các chốt cứng trong code, ví dụ chỉ
  `SUPER_ADMIN`/`ADMIN` tạo được thiết bị, chỉ `SUPER_ADMIN` xem được mọi phòng
  trò chuyện.
- 15 mã quyền — dùng cho các chốt linh động qua tab Phân quyền.

Nghĩa là **cấp quyền `qlts.create` cho một người vẫn chưa chắc họ tạo được thiết
bị**, nếu endpoint đó đang chốt theo `role`. Xem mục Giới hạn.

## Hiệu năng

Quyền được cache trong bộ nhớ tiến trình để phân giải tức thì, và cache bị xoá
ngay khi quyền của người đó thay đổi. Vì cache nằm trong tiến trình, chạy nhiều
instance backend thì mỗi instance có cache riêng — hiện chỉ chạy một instance nên
chưa thành vấn đề.

## API

| Method | Endpoint | Việc |
|---|---|---|
| GET | `/api/permissions/my-permissions` | Quyền của chính mình |
| GET | `/api/permissions/matrix` | Ma trận quyền toàn bộ nhân sự |
| GET | `/api/permissions/user/:id` | Quyền của một người |
| POST | `/api/permissions/user/:id` | Cấp / thu hồi quyền |
| POST | `/api/permissions/apply-role` | Áp nhóm quyền mẫu |

## Giới hạn hiện tại

- **Hai hệ thống quyền chạy song song.** `users.role` chốt cứng ở một số
  endpoint, 15 mã quyền chốt ở số khác. Hệ quả cụ thể bộ kiểm thử bắt được:
  `IT_LEAD` **không tạo được thiết bị** dù nhóm quyền mẫu của họ có
  `qlts.create`, vì `routes/assets.js` chốt `IT_ROLES = ['SUPER_ADMIN','ADMIN']`.
  Đây là lưu ý số 5 trong báo cáo kiểm thử.
- **Phạm vi dữ liệu chưa được áp ở mọi endpoint.** `dataScope` được lưu và trả
  về, nhưng nhiều endpoint danh sách vẫn trả toàn bộ dữ liệu.
- **Không có lịch sử thay đổi quyền dạng xem được trên giao diện.**
  `userPermissions` có lưu lịch sử cấp quyền nhưng tab Phân quyền không hiện.
- **Tài khoản `SUPER_ADMIN` được bảo vệ cứng** — không thể bị thu quyền qua API,
  kể cả bởi admin khác. Cố ý, để không tự khoá mình ra ngoài.
