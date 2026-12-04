# Tài sản & thiết bị

> Hướng dẫn thao tác **từng bước, chi tiết hơn** cho IT và HR:
> [../huong-dan-su-dung-quan-ly-tai-san.md](../huong-dan-su-dung-quan-ly-tai-san.md).
> File này mô tả chức năng và các thao tác chính.

## Dùng để làm gì

Theo dõi thiết bị của công ty từ lúc nhập kho đến lúc thanh lý: ai đang giữ máy
nào, từ ngày nào, bàn giao và thu hồi, lịch bảo trì, và lưu vết mọi thay đổi.

Phân hệ này chia làm ba phần, nằm trên ba tab của `/assets`:

| Tab | Nội dung | Tài liệu |
|---|---|---|
| 1 | Thiết bị vật lý | file này |
| 2 | Bản quyền & tài khoản số | [05-ban-quyen-phan-mem.md](05-ban-quyen-phan-mem.md) |
| 3 | Tra cứu theo nhân sự & offboarding | file này, mục cuối |

## Ai dùng được

| Thao tác | Vai trò / quyền |
|---|---|
| Xem danh sách, tra cứu, lịch sử | Mọi người |
| Thêm / sửa / xoá thiết bị | `SUPER_ADMIN`, `ADMIN` |
| Cấp phát, thu hồi, nhập kho | `SUPER_ADMIN`, `ADMIN` |
| Xác nhận đã nhận tài sản **của chính mình** | Mọi người |
| Offboarding | `SUPER_ADMIN`, `ADMIN`, `HR_MANAGER` |

> Lưu ý: `IT_LEAD` và `IT_MEMBER` **không** tạo được thiết bị, dù nhóm quyền mẫu
> của họ có `qlts.create` — endpoint đang chốt theo `role`, xem
> [03-phan-quyen.md](03-phan-quyen.md) mục Giới hạn.

## Thao tác

### Xem danh sách thiết bị

`GET /api/assets/physical` — có lọc theo loại, trạng thái, người đang giữ, và
phân trang. Mỗi dòng cho biết thiết bị đang ở trạng thái nào và ai giữ.

### Thêm thiết bị vào kho

`POST /api/assets/physical`. Thiết bị mới vào kho ở trạng thái `available`.

### Bàn giao thiết bị cho nhân sự

`POST /api/assignments/physical`. Sau khi bàn giao:

- `physicalAssets.status` → `assigned`
- `physicalAssets.currentHolderId` → người nhận
- Tạo bản ghi trong `assetAssignments`
- Ghi `assetAuditLogs` hành động `ASSIGN`

Thao tác này chạy trong **transaction** — hai collection đổi cùng lúc hoặc không
đổi gì cả. Đây là lý do MongoDB phải chạy dạng replica set.

### Nhân sự tự xác nhận đã nhận

`PATCH /api/assignments/:id/confirm-activation`. Người nhận tự bấm, không phải
admin bấm hộ. Trước khi xác nhận, bản ghi ở trạng thái `pending_activation`.

### Thu hồi thiết bị

`POST /api/assignments/:id/revoke`. Thiết bị về `available`, xoá người giữ, ghi
log `REVOKE`.

### Chuyển máy trực tiếp giữa hai người

`POST /api/assignments/transfer-device`. Một lệnh thay vì thu hồi rồi cấp lại.

### Cấp phát trọn gói — onboarding

`POST /api/assignments/handover-bundle`. Dùng khi nhân sự mới vào: cấp cùng lúc
nhiều thiết bị và nhiều bản quyền trong một lần, một transaction.

### Tra cứu theo nhân sự

`GET /api/assets/by-employee/:employeeId` — tất cả tài sản một người đang giữ,
cả thiết bị và bản quyền. Dùng cho tab 3 và cho hồ sơ nhân sự.

### Offboarding

Hai bước, xem trước rồi mới thực hiện:

1. `GET /api/employees/:id/offboarding-summary` — liệt kê những gì phải thu
2. `POST /api/employees/:id/offboard-execute` — thu hồi tài sản, trả key về kho

### Xem lịch sử một thiết bị

`GET /api/assets/audit-logs?assetId=...`. Mọi thay đổi đều có vết, kể cả hành
động xem key bí mật (`VIEW_SECRET`).

### Số liệu tổng quan

`GET /api/assets/stats`.

## Trạng thái & danh mục

### Loại thiết bị — `physicalAssets.category`

`laptop` · `pc` · `monitor` · `mobile_device` · `peripheral` · `network`

### Trạng thái thiết bị — `physicalAssets.status`

| Giá trị | Nghĩa |
|---|---|
| `available` | Trong kho, cấp được |
| `assigned` | Đang có người giữ |
| `maintenance` | Đang bảo trì |
| `lost` | Mất |
| `retired` | Đã thanh lý |

### Tình trạng vật lý — `physicalAssets.condition`

`new` · `good` · `needs_repair` · `broken` · `liquidated`

### Loại bàn giao — `assetAssignments.assignmentType`

| Giá trị | Dùng cho |
|---|---|
| `physical_handover` | Bàn giao thiết bị |
| `digital_user_license` | Bản quyền theo người (M365, SaaS) |
| `digital_device_license` | Key cài lên máy (Windows FPP/ESD/MAK) |

### Trạng thái bàn giao — `assetAssignments.status`

`pending_activation` · `active` · `suspended` · `revoked`

### Bảo trì — `assetMaintenances`

- Loại: `ROUTINE` · `REPAIR` · `UPGRADE` · `WARRANTY`
- Trạng thái: `SCHEDULED` · `IN_PROGRESS` · `COMPLETED` · `CANCELLED`

### Hành động được lưu vết — `assetAuditLogs.action`

`CREATE` · `UPDATE` · `DELETE` · `ASSIGN` · `REVOKE` · `ACTIVATE` ·
`STATUS_CHANGE` · `MAINTENANCE` · `VIEW_SECRET` · `KEY_BURNED` · `OFFBOARD` ·
`LICENSE_ACTIVATED` · `POOL_KEY_ALLOCATED` · `DIRECT_DISPATCH_COMPLETED` ·
`REASSIGN_COMPLETED` · `POOL_KEYS_IMPORTED` · `KEY_RETURNED_TO_POOL` ·
`POOL_KEY_REVEALED`

## API

| Method | Endpoint | Việc |
|---|---|---|
| GET | `/api/assets/physical` | Danh sách thiết bị |
| POST | `/api/assets/physical` | Thêm thiết bị |
| GET | `/api/assets/physical/:id` | Một thiết bị |
| PUT | `/api/assets/physical/:id` | Sửa thiết bị |
| DELETE | `/api/assets/physical/:id` | Xoá thiết bị |
| GET | `/api/assets/stats` | Số liệu tổng quan |
| GET | `/api/assets/by-employee/:id` | Tài sản một người đang giữ |
| GET | `/api/assets/audit-logs` | Nhật ký thay đổi |
| GET | `/api/assignments` | Danh sách bàn giao |
| POST | `/api/assignments/physical` | Bàn giao thiết bị |
| POST | `/api/assignments/digital` | Cấp bản quyền |
| POST | `/api/assignments/handover-bundle` | Cấp phát trọn gói |
| PATCH | `/api/assignments/:id/confirm-activation` | Nhân sự xác nhận đã nhận |
| POST | `/api/assignments/:id/revoke` | Thu hồi |
| POST | `/api/assignments/transfer-device` | Chuyển máy giữa hai người |

Cả `/api/assets` và `/api/assignments` nằm sau `requireActor` — gọi ẩn danh trả **401**.

## Tự động hằng ngày

Một cron trong `jobs/assetMonitor.js` chạy **08:00** mỗi ngày, quét tài sản sắp
hết hạn bảo hành / bản quyền để sinh cảnh báo. Log khởi động in ra thời điểm chạy
kế tiếp.

## Giới hạn hiện tại

- **Xoá thiết bị là xoá cứng.** Đặc tả muốn soft-delete nhưng hiện xoá thẳng bản
  ghi; lịch sử bàn giao giữ lại `assetId` đã mất.
- **`IT_LEAD` bị chặn khỏi nghiệp vụ IT** — xem lưu ý ở mục "Ai dùng được".
- **Không có nút trên giao diện** cho vài thao tác đã có API (bảo trì, chuyển máy
  trực tiếp). Mục 7 của hướng dẫn chi tiết liệt kê đủ.
- **Một người có thể giữ rất nhiều tài sản mà không có cảnh báo.** Bộ kiểm thử
  thấy một nhân sự đang giữ 21 món — rủi ro khi offboarding, nhưng hệ thống không
  chặn hay nhắc.
