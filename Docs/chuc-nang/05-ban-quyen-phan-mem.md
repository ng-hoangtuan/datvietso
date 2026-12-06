# Bản quyền phần mềm & kho key

## Dùng để làm gì

Quản lý tài sản số: gói bản quyền (Microsoft 365, Windows, AutoCAD…), kho key
rời, và **luồng điều phối cấp key cho khách hàng** — từ lúc kinh doanh tạo yêu
cầu đến lúc kỹ thuật viên kích hoạt xong.

Đây là phân hệ phức tạp nhất của hệ thống, vì key bản quyền là thứ **không được
cấp trùng**: một key đã giao cho khách A thì không được giao cho khách B.

## Ai dùng được

| Thao tác | Quyền |
|---|---|
| Xem gói bản quyền, xem kho key | `pool.view` |
| Nhập key mới vào kho, thu key về kho | `pool.manage` |
| Chọn IT Member phụ trách một yêu cầu | `license.assign_staff` |
| Cấp key từ kho cho IT Member | `license.allocate_key` |
| Kích hoạt key cho khách | `license.execute` |
| Gia hạn / thu hồi bản quyền | `license.renew_revoke` |
| Xem key thật (giải mã) | `SUPER_ADMIN`, `ADMIN` |

## Bốn cách cấp phát bản quyền

`digitalAssets.fulfillmentMethod` quyết định cách một gói được cấp:

| Giá trị | Nghĩa | Ví dụ |
|---|---|---|
| `tenant_seat` | Ghế trong tenant, cấp theo người | Microsoft 365 |
| `mak_volume_key` | Một key dùng nhiều lần, có số lượt | Windows MAK |
| `discrete_key_pool` | Kho key rời, mỗi key dùng một lần | Windows FPP / ESD, Office LTSC |
| `shared_account` | Tài khoản dùng chung, có mật khẩu | Canva, Adobe dùng chung |

`bindingTarget` cho biết bản quyền gắn vào `user` hay `device`.

Chỉ `discrete_key_pool` mới có `keyPool[]` — mảng key rời, mỗi phần tử một
`keyId` riêng để phiếu cấp phát trỏ tới đúng một key.

## Luồng điều phối cấp key

Đây là phần nghiệp vụ chính. Một yêu cầu (`licenseRequests`) đi qua các trạng thái:

```
PENDING_ASSIGNMENT  →  ASSIGNED_MEMBER  →  KEY_ALLOCATED  →  ACTIVE  →  COMPLETED
                                                                 ↓
                                              RETURNED / REVOKED / EXPIRED
```

| Trạng thái | Nghĩa | Ai đẩy sang bước sau |
|---|---|---|
| `PENDING_ASSIGNMENT` | Vừa tạo, chưa có người phụ trách | IT Lead / Admin |
| `ASSIGNED_MEMBER` | Đã chọn IT Member | Admin |
| `KEY_ALLOCATED` | Đã cấp key từ kho cho IT Member | IT Member |
| `ACTIVE` | Đã kích hoạt cho khách, đang dùng | — |
| `COMPLETED` | Xong | — |
| `RETURNED` | Key đã trả về kho | — |
| `REVOKED` | Đã thu hồi | — |
| `EXPIRED` | Hết hạn | — |
| `CANCELLED` | Huỷ | — |

Loại yêu cầu `requestType`: `NEW` · `RENEW` · `REVOKE`.

Hai kịch bản `scenario`: `SCENARIO_A` (qua đủ các bước) và `SCENARIO_B`
(cấp thẳng, xem *Cấp thẳng* dưới đây).

### Thao tác theo từng bước

**1. Tạo yêu cầu** — `POST /api/assets/license-requests`

Kinh doanh tạo yêu cầu cấp bản quyền cho một khách hàng trong CRM.
`customerId` phải là khách hàng có thật, nếu không:

| Lỗi | Mã |
|---|---|
| Thiếu hoặc sai `customerId` | **400** |
| Không tìm thấy khách hàng trong CRM | **404** |

**2. Chọn nhân sự xử lý** — `POST /api/assets/license-requests/:id/assign-member`

IT Lead hoặc Admin chọn một IT Member. Danh sách chọn lấy từ
`GET /api/assets/license-helpers/members`.

**3. Cấp key từ kho** — `POST /api/assets/license-requests/:id/allocate-key`

Admin chọn một key đang `Available` trong kho giao cho IT Member.

> **Chốt chống cấp trùng.** Điều kiện trạng thái key nằm **trong filter** của
> lệnh `updateOne`, rồi kiểm `matchedCount`. Hai người cấp cùng một key cùng lúc
> thì chỉ một người thành công, người còn lại nhận **409** với thông báo
> *"Key này vừa được cấp cho yêu cầu khác, vui lòng chọn key khác!"*.
> Đã kiểm thử: 5 lệnh đồng thời → 1 × 200 + 4 × 409, không có lỗi 500.

**4. Kích hoạt cho khách** — `POST /api/assets/license-requests/:id/activate`

IT Member nhận key và kích hoạt. Ghi log `LICENSE_ACTIVATED`.

### Cấp thẳng — bỏ qua các bước giữa

`POST /api/assets/license-requests/direct-dispatch`. Admin cấp key thẳng cho
khách trong một lệnh, không qua bước chọn nhân sự. Vẫn có cùng chốt chống cấp
trùng như bước 3.

### Đổi người phụ trách

`POST /api/assets/license-requests/:id/reassign`. Lịch sử đổi người được lưu
trong `licenseRequests.reassignHistory`.

### Trả key về kho

`POST /api/assets/license-requests/:id/return-key`. Key về trạng thái
`Returned`, ghi log `KEY_RETURNED_TO_POOL`.

### Xem mã key thật

`POST /api/assets/license-requests/:id/reveal-key`. Key được lưu **mã hoá
AES-256-GCM** bằng `ASSET_SECRET_KEY`; bình thường giao diện chỉ hiện chuỗi che
dạng `XXXXX-...-ABCDE`.

| Trường hợp | Mã trả về |
|---|---|
| Không có quyền | **403** |
| Yêu cầu chưa được cấp key | **409** |
| Không tìm thấy yêu cầu | **404** |
| Thành công | **200** kèm key thật |

Mỗi lần xem đều ghi `assetAuditLogs` hành động `VIEW_SECRET` / `POOL_KEY_REVEALED`
— ai xem, lúc nào, key nào.

> Tắt hẳn chức năng này bằng `DEMO_MODE=true` trong `backend/.env`.

### Quản lý kho key

| Việc | Endpoint |
|---|---|
| Xem tổng quan kho | `GET /api/assets/pool-summary` |
| Xem danh sách key | `GET /api/assets/pool-keys` |
| Nhập key mới vào kho | `POST /api/assets/pool-keys/import` |

### Thêm key vào một gói có sẵn

`POST /api/assets/digital/:id/keys`.

## Trạng thái key trong kho

`digitalAssets.keyPool[].status`:

| Giá trị | Nghĩa |
|---|---|
| `Available` | Còn trong kho, cấp được |
| `Allocated` | Đã cấp cho một yêu cầu, chưa kích hoạt |
| `Active` | Đang dùng ở khách |
| `Returned` | Đã trả về kho |
| `Expired` | Hết hạn |
| `Revoked` | Đã thu hồi |

Schema còn nhận ba giá trị chữ thường cũ (`available`, `assigned`, `burned`) để
tương thích dữ liệu đời đầu.

## Trạng thái gói bản quyền

`digitalAssets.status`: `available` · `fully_assigned` · `suspended` ·
`expired` · `archived`

Chu kỳ thanh toán `billingCycle`: `monthly` · `yearly` · `one_time`.
Tiền tệ `currency`: `VND` · `USD`.

> **Cạm bẫy:** enum là `yearly`, **không phải** `annual`. Validator của MongoDB
> ở mức `strict` nên ghi sai giá trị sẽ bị chặn với lỗi *"Document failed
> validation"* (mã 121) — đã từng làm script nạp dữ liệu sinh thiếu bản ghi mà
> không báo gì rõ ràng.

## API

| Method | Endpoint | Việc |
|---|---|---|
| GET | `/api/assets/digital` | Danh sách gói bản quyền |
| POST | `/api/assets/digital` | Thêm gói |
| GET | `/api/assets/digital/:id` | Một gói |
| PUT | `/api/assets/digital/:id` | Sửa gói |
| DELETE | `/api/assets/digital/:id` | Xoá gói |
| POST | `/api/assets/digital/:id/keys` | Thêm key vào gói |
| GET | `/api/assets/pool-summary` | Tổng quan kho key |
| GET | `/api/assets/pool-keys` | Danh sách key |
| POST | `/api/assets/pool-keys/import` | Nhập key vào kho |
| GET | `/api/assets/license-requests` | Danh sách yêu cầu |
| POST | `/api/assets/license-requests` | Tạo yêu cầu |
| POST | `/api/assets/license-requests/:id/assign-member` | Chọn IT Member |
| POST | `/api/assets/license-requests/:id/allocate-key` | Cấp key từ kho |
| POST | `/api/assets/license-requests/direct-dispatch` | Cấp thẳng |
| POST | `/api/assets/license-requests/:id/reassign` | Đổi người phụ trách |
| POST | `/api/assets/license-requests/:id/activate` | Kích hoạt cho khách |
| POST | `/api/assets/license-requests/:id/return-key` | Trả key về kho |
| POST | `/api/assets/license-requests/:id/reveal-key` | Xem key thật |
| GET | `/api/assets/license-helpers/members` | Danh sách IT Member để chọn |
| GET | `/api/assets/license-helpers/customers` | Danh sách khách hàng để chọn |

## Giới hạn hiện tại

- **Key không bao giờ được lưu dạng thô trong database.** Mất
  `ASSET_SECRET_KEY` = mọi key đã lưu không giải mã lại được. Sao lưu
  `backend/.env` ngay sau khi cài.
- **Không có hàng đợi hay thông báo đẩy** khi yêu cầu chuyển bước. IT Member phải
  tự mở trang xem có việc mới.
- **Không có hạn xử lý (SLA)** cho từng bước. Một yêu cầu nằm ở
  `PENDING_ASSIGNMENT` bao lâu cũng được, không ai bị nhắc.
- **Việc bản quyền chia không đều.** Bộ kiểm thử thấy 3 trong 7 nhân sự IT chưa
  nhận việc nào — hệ thống không tự chia đều.
- **Gia hạn / thu hồi có quyền nhưng chưa có nút** trên giao diện ở một số luồng.
