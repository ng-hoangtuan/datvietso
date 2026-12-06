# CRM — quản trị bán hàng B2B

## Dùng để làm gì

Quản lý toàn bộ hành trình bán hàng: từ đầu mối (lead) chưa biết gì, qua khách
hàng tổ chức và thương vụ, đến lúc chốt hợp đồng — kèm báo cáo dự báo doanh thu.

Phân hệ này là phần lớn nhất về số endpoint (41) và chia thành **6 tab** dưới menu
CRM.

## Ai dùng được

| Thao tác | Quyền |
|---|---|
| Xem mọi tab CRM | `crm.view` |
| Thêm / sửa khách hàng, đầu mối, thương vụ | `crm.manage` |

Request phải mang danh tính qua header `x-user-id` (đây là quy ước riêng của
`useCrmStore` ở frontend). Gọi ẩn danh trả **401** — trước đây nhánh dự phòng cho
quyền SUPER_ADMIN khi không có danh tính, đã bỏ.

## Tab 1 — Khách hàng tiềm năng (`/crm/leads`)

### Dùng để làm gì

Tiếp nhận đầu mối từ nhiều nguồn, chia về nhân viên kinh doanh, rồi chuyển thành
khách hàng + thương vụ khi đủ điều kiện.

### Thao tác

| Việc | Endpoint |
|---|---|
| Xem danh sách đầu mối | `GET /api/crm/leads` |
| Thêm đầu mối | `POST /api/crm/leads` |
| Sửa đầu mối | `PUT /api/crm/leads/:id` |
| Xoá đầu mối | `DELETE /api/crm/leads/:id` |
| **Chuyển thành khách hàng** | `POST /api/crm/leads/:id/convert` |

Chuyển đổi (`convert`) tạo đồng thời hồ sơ khách hàng tổ chức và thương vụ đầu
tiên, rồi đổi trạng thái đầu mối sang `CONVERTED`.

### Phân bổ đầu mối tự động

Thay vì chia tay, định nghĩa **quy tắc phân bổ** (`crmLeadRules`) rồi chạy một
lệnh chia cả loạt:

| Việc | Endpoint |
|---|---|
| Thêm quy tắc | `POST /api/crm/lead-rules` |
| Sửa quy tắc | `PUT /api/crm/lead-rules/:id` |
| Xoá quy tắc | `DELETE /api/crm/lead-rules/:id` |
| **Chạy phân bổ** | `POST /api/crm/lead-rules/run-assign` |

Mỗi quy tắc có:

| Trường | Ý nghĩa |
|---|---|
| `criteriaType` / `criteriaValue` | Điều kiện khớp (ví dụ theo khu vực) |
| `targetLevel` | Cấp nhân sự nhận (Junior / Middle / Senior) |
| `memberAllocations` | Danh sách người nhận kèm **trọng số** |
| `priority` | Quy tắc nào xét trước |
| `isActive` | Bật / tắt |
| `lastIndex` / `assignedCount` | Con trỏ xoay vòng và số lượt đã chia |

Dữ liệu mẫu có 6 quy tắc, ví dụ *"Miền Nam — TP.HCM & vùng lân cận"*.

**Cách xoay vòng:** trọng số 3/2/1 cho ba người thì 18 đầu mối chia **9 : 6 : 3**.
Con trỏ `lastIndex` tăng trong bộ nhớ suốt lượt chạy rồi ghi database một lần ở
cuối bằng `$inc` — trước đây ghi sau mỗi đầu mối nên con trỏ đứng tại chỗ và cả
lượt dồn vào một người.

### Trạng thái đầu mối — `crmLeads.status`

`NEW` · `CONTACTED` · `QUALIFIED` · `DISQUALIFIED` · `LOST` · `CONVERTED`

### Nguồn đầu mối — `crmLeads.source`

`WEBSITE` · `FACEBOOK` · `GOOGLE_ADS` · `REFERRAL` · `EVENT` · `COLD_CALL` · `OTHER`

## Tab 2 — Quy trình & Thương vụ (`/crm/deals`)

### Dùng để làm gì

Theo dõi từng cơ hội bán hàng chạy qua các bước của phễu, ghi lại mọi hoạt động
tương tác, và mời đồng đội cùng xử lý.

### Thao tác

| Việc | Endpoint |
|---|---|
| Xem danh sách phễu | `GET /api/crm/pipelines` |
| Xem danh sách thương vụ | `GET /api/crm/deals` |
| Xem một thương vụ | `GET /api/crm/deals/:id` |
| Thêm thương vụ | `POST /api/crm/deals` |
| Sửa thương vụ | `PUT /api/crm/deals/:id` |
| **Kéo sang bước khác** | `PATCH /api/crm/deals/:id/stage` |
| Thêm hoạt động | `POST /api/crm/deals/:id/activities` |
| Sửa hoạt động | `PUT /api/crm/deals/:id/activities/:actId` |
| Ghi nhận tín hiệu mở / click | `POST /api/crm/deals/:id/activities/:actId/signal` |
| Mời người cùng xử lý | `POST /api/crm/deals/:id/collaborators` |
| Gỡ người khỏi thương vụ | `DELETE /api/crm/deals/:id/collaborators/:userId` |
| Bình luận trong thương vụ | `POST /api/crm/deals/:id/comments` |

### Ba phễu có sẵn

Dữ liệu mẫu có 3 phễu, cùng 7 bước:

```
CO_NHU_CAU → TIEP_CAN → DEMO → BAO_GIA → DAM_PHAN → CHOT_HOP_DONG → THANH_TOAN
```

| Phễu |
|---|
| Bán Phần mềm B2B |
| Dịch vụ Tư vấn Doanh nghiệp |
| Hạ tầng & Bản quyền Chính hãng |

Song song với bước phễu, `crmDeals.pipelineStage` còn giữ một enum rút gọn ở mức
schema: `DISCOVERY` · `PROPOSAL` · `NEGOTIATION` · `WON` · `LOST`.

### Loại hoạt động — `crmDealActivities.activityType`

`CALL` · `MEETING` · `EMAIL` · `NOTE` · `TASK`

Trạng thái hoạt động: `PENDING` · `COMPLETED` · `CANCELLED` · `TODO` · `IN_PROGRESS`

Dữ liệu mẫu: 210 thương vụ, 1.397 hoạt động, 325 bình luận.

## Tab 3 — Khách hàng tổ chức (`/crm/accounts`)

### Dùng để làm gì

Hồ sơ gộp của một tổ chức: nhiều người liên hệ, nhiều thương vụ, và **sơ đồ cây
ra quyết định** cho biết trong tổ chức đó ai ảnh hưởng tới việc mua.

### Thao tác

| Việc | Endpoint |
|---|---|
| Danh sách khách hàng tổ chức | `GET /api/crm/accounts` |
| Thêm khách hàng | `POST /api/crm/accounts` |
| Xem một khách hàng | `GET /api/crm/accounts/:id` |
| **Lưu sơ đồ ra quyết định** | `PUT /api/crm/accounts/:id/decision-tree` |
| Làm giàu dữ liệu tổ chức | `POST /api/crm/accounts/:id/enrich` |
| Danh sách người liên hệ | `GET /api/crm/contacts` |
| Thêm người liên hệ | `POST /api/crm/contacts` |
| Xoá người liên hệ | `DELETE /api/crm/contacts/:id` |

Sơ đồ ra quyết định vẽ bằng SVG overlay, kéo thả và zoom được trên canvas
(`CrmAccountOrgChart.vue`).

### Danh mục

| Trường | Giá trị |
|---|---|
| `customerType` | `ENTERPRISE` · `SME` · `INDIVIDUAL` |
| `customerTier` | `STANDARD` · `SILVER` · `GOLD` · `VIP` |
| `status` | `PROSPECT` · `ACTIVE` · `INACTIVE` |

Dữ liệu mẫu: 90 khách hàng tổ chức, 323 người liên hệ.

## Tab 4 — Danh mục sản phẩm (`/crm/products`)

### Dùng để làm gì

Catalog sản phẩm bán ra, kèm tài liệu, khoá đào tạo nội bộ cho sales, và phản hồi
từ khách.

### Thao tác

| Việc | Endpoint |
|---|---|
| Danh sách sản phẩm | `GET /api/crm/products` |
| Thêm sản phẩm | `POST /api/crm/products` |
| Sửa sản phẩm | `PUT /api/crm/products/:id` |
| Thêm khoá đào tạo | `POST /api/crm/products/:id/trainings` |
| Thêm phản hồi | `POST /api/crm/products/:id/feedbacks` |

Dữ liệu mẫu: 22 sản phẩm, 132 lượt đào tạo, 79 phản hồi.

## Tab 5 — Báo cáo kinh doanh (`/crm/reports`)

### Thao tác

| Việc | Endpoint |
|---|---|
| Xem báo cáo phân tích | `GET /api/crm/reports/analytics` |
| Lưu một lát cắt báo cáo | `POST /api/crm/reports/saved` |
| Xoá lát cắt đã lưu | `DELETE /api/crm/reports/saved/:id` |

Nội dung báo cáo: doanh thu dự kiến, đầu mối mới theo ngày, giá trị thương vụ
trung bình, tỷ lệ chuyển đổi giữa các bước phễu, khối lượng hoạt động.

Dữ liệu mẫu có 8 lát cắt đã lưu.

> **Cảnh báo hiệu năng.** Đây là endpoint chậm nhất hệ thống: ở mức 100 request
> đồng thời, p95 lên **4.764 ms** vì nó trả cả bảng dữ liệu và dồn vào một luồng
> Node. Một người dùng thì 47 ms, không thấy gì. Xem mục Giới hạn.

## Tab 6 — Cấu hình CRM (`/crm/settings`)

### Dùng để làm gì

Khai các danh mục chuẩn hoá để sales gắn vào thương vụ, phục vụ thống kê về sau.

### Các nhóm danh mục

| Nhóm | Nội dung |
|---|---|
| `competitors` | Đối thủ cạnh tranh |
| `painPoints` | Nỗi đau / rào cản của khách |
| `valuePropositions` | Giá trị đề xuất |
| `icpProfiles` | Hồ sơ khách hàng lý tưởng (ICP) |
| `contactSegments` | Phân khúc người liên hệ |
| `accountSegments` | Phân khúc khách hàng tổ chức |
| `emailTemplates` | Mẫu email dùng chung |
| `entityFields` | Trường tuỳ biến |

### Thao tác

| Việc | Endpoint |
|---|---|
| Đọc toàn bộ cấu hình | `GET /api/crm/settings` |
| Thêm mục vào một nhóm | `POST /api/crm/settings/:category` |
| Sửa một mục | `PUT /api/crm/settings/:category/:itemId` |
| Xoá một mục | `DELETE /api/crm/settings/:category/:itemId` |

## Giới hạn hiện tại

- **`GET /api/crm/deals` không phân trang.** Gọi `find(filter).toArray()` không
  giới hạn, trả thẳng 210 thương vụ (~368 KB) mỗi lần mở bảng. Cần thêm `limit`
  và `skip`.
- **`GET /api/crm/reports/analytics` rất nặng khi nhiều người dùng cùng lúc**
  (p95 4,7 giây ở 100 đồng thời). Cần tính sẵn hoặc cache.
- **`GET /api/crm/leads` trả ~295 KB** mỗi lần, cũng không phân trang.
- **Chạy `run-assign` song song làm phân bổ lặp.** Ba lệnh chạy cùng lúc trên 146
  đầu mối báo tổng 438 lượt gán — cùng một đầu mối bị gán nhiều lần, lượt sau ghi
  đè lượt trước. Nguyên nhân: lệnh không lọc `assignedTo: null`. Chưa sửa vì sửa
  sẽ **đổi ý nghĩa nghiệp vụ** (chạy lại có được chia lại hay không) — cần quyết
  định của người dùng.
- **Phân bổ chưa đều ở mức mong muốn.** Sau một lượt, CV 0,64 (ngưỡng 0,5) và
  Gini 0,30 — người nhiều nhất gấp 4,6 lần người ít nhất.
- **Nhóm dự phòng gồm cả tài khoản quản trị.** `SUPER_ADMIN` và `ADMIN` đang nhận
  đầu mối như nhân viên kinh doanh, vì nhóm dự phòng lấy theo vai trò chứ không
  theo phòng ban hay năng lực.
- **Chưa có tích hợp nguồn lead bên ngoài** (landing page, webhook, Facebook) —
  đầu mối nhập tay hoặc nạp từ dữ liệu mẫu.
