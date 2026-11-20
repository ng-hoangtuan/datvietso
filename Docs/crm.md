# 4. Phân hệ CRM Quản lý Khách hàng & Bảng Kanban Công việc (CRM & Kanban Sub-feature)

## 4.1. Định vị kiến trúc & Mối quan hệ giữa CRM và Kanban

Trong hệ sinh thái DatVietSo, **CRM (Customer Relationship Management) là phân hệ cốt lõi chính**, quản lý toàn bộ vòng đời khách hàng từ giai đoạn Tiềm năng (Prospect/Lead) $\rightarrow$ Đang hoạt động (Active) $\rightarrow$ Khách hàng VIP/Doanh nghiệp lớn.

**Kanban được định vị là phân hệ con (sub-feature) trực thuộc CRM**, phục vụ công tác điều phối công việc, triển khai hợp đồng, kích hoạt License/Bản quyền số và xử lý các yêu cầu hỗ trợ (Support/Troubleshoot) gắn liền với từng khách hàng cụ thể.

```
+-----------------------------------------------------------------------------------+
|                        PHÂN HỆ CHÍNH: CRM KHÁCH HÀNG                              |
|  - Quản lý hồ sơ công ty, mã khách hàng (KH-001...), liên hệ chính & phân cấp tier|
|  - Quản lý cơ hội kinh doanh (Deals) & Doanh số hợp đồng                          |
|  - Nhật ký chăm sóc & Tương tác khách hàng (Activities: Call/Meeting/Notes)       |
+-----------------------------------------------------------------------------------+
                                          |
                         +----------------+----------------+
                         |                                 |
                         v                                 v
+-----------------------------------------------+ +---------------------------------+
|   CHỨC NĂNG CON: BẢNG KANBAN THEO KHÁCH HÀNG  | |   TÍCH HỢP LIÊN PHÂN HỆ         |
|  - Cột: Mới tiếp nhận -> Đang xử lý ->        | |   - Cấp phát Pool License       |
|         Chờ khách đối soát -> Hoàn thành      | |   - Lịch hẹn & Hạn chót Calendar|
|  - Thẻ việc gắn chặt với Customer ID/Code     | |   - Kênh Chat hỗ trợ khách hàng |
|  - Phân công Sales & Kỹ thuật (IT Member)     | |                                 |
+-----------------------------------------------+ +---------------------------------+
```

---

## 4.2. Thiết kế Cơ sở Dữ liệu (Database Schema)

Phân hệ sử dụng MongoDB, tận dụng Document Model để quản lý dữ liệu lồng nhau (Embedded Contacts, Checklists, Assignees) và liên kết tham chiếu (Reference IDs) với nhân sự nội bộ và phân hệ bản quyền:

### 1. Bảng `crmCustomers` (Hồ sơ Khách hàng & Liên hệ)
- `_id`: ObjectId
- `code`: String (vd: `KH-001`, `KH-002` - Độc bản, đánh chỉ mục Unique)
- `companyName`: String (Tên pháp nhân công ty)
- `contactName`: String (Đại diện chính)
- `email`: String
- `phone`: String
- `taxCode`: String (Mã số thuế doanh nghiệp)
- `address`: String (Địa chỉ trụ sở)
- `website`: String
- `industry`: String (Ngành nghề kinh doanh)
- `customerType`: Enum (`ENTERPRISE`, `SME`, `INDIVIDUAL`)
- `customerTier`: Enum (`STANDARD`, `SILVER`, `GOLD`, `VIP`)
- `assignedTo`: ObjectId (Nhân sự Sales / Chăm sóc khách hàng phụ trách $\rightarrow$ `users._id`)
- `status`: Enum (`PROSPECT`, `ACTIVE`, `INACTIVE`)
- `contacts`: Array các liên hệ con:
  - `_id`, `fullName`, `position`, `phone`, `email`, `isPrimary`
- `createdAt`, `updatedAt`: Date

### 2. Bảng `crmDeals` (Cơ hội & Hợp đồng Kinh doanh)
- `_id`: ObjectId
- `customerId`: ObjectId ($\rightarrow$ `crmCustomers._id`)
- `dealName`: String (Tên hợp đồng/dự án)
- `dealValue`: Decimal128 (Giá trị hợp đồng VND)
- `currency`: String (`VND`)
- `pipelineStage`: Enum (`DISCOVERY`, `PROPOSAL`, `NEGOTIATION`, `WON`, `LOST`)
- `probability`: Number (0 - 100%)
- `expectedCloseDate`: Date (Ngày dự kiến chốt)
- `actualCloseDate`: Date (Ngày ký kết thực tế)
- `assignedTo`: ObjectId ($\rightarrow$ `users._id`)
- `note`: String
- `createdAt`, `updatedAt`: Date

### 3. Bảng `crmActivities` (Nhật ký Tương tác & CSKH)
- `_id`: ObjectId
- `customerId`: ObjectId ($\rightarrow$ `crmCustomers._id`)
- `dealId`: ObjectId (Tùy chọn)
- `activityType`: Enum (`CALL`, `MEETING`, `EMAIL`, `NOTE`, `TASK`)
- `title`: String
- `description`: String
- `scheduledAt`: Date
- `completedAt`: Date
- `performedBy`: ObjectId ($\rightarrow$ `users._id`)
- `status`: Enum (`PENDING`, `COMPLETED`, `CANCELLED`)
- `createdAt`, `updatedAt`: Date

### 4. Bảng `kanbanBoards` & `kanbanCards` (Kanban phục vụ CRM)
- **`kanbanBoards`**: Chứa thông tin bảng làm việc chung của CRM hoặc phân ban kỹ thuật (`title`, `columns`, `tags`, `members`).
  - Cột mặc định:
    1. `todo` (Mới tiếp nhận)
    2. `doing` (Đang triển khai)
    3. `review` (Chờ khách đối soát)
    4. `done` (Hoàn thành)
- **`kanbanCards`**: Thẻ công việc cụ thể:
  - `boardId`: ObjectId ($\rightarrow$ `kanbanBoards._id`)
  - `columnId`: ObjectId ($\rightarrow$ cột trong bảng)
  - `customerId`: ObjectId ($\rightarrow$ `crmCustomers._id` — Khóa liên kết với Khách hàng CRM)
  - `customerCode`: String (vd: `KH-001`)
  - `customerName`: String (Tên hiển thị để filter nhanh)
  - `dealId`: ObjectId (Nếu công việc phục vụ hợp đồng cụ thể)
  - `title`: String (Tiêu đề công việc)
  - `description`: String
  - `priority`: Enum (`LOW`, `MEDIUM`, `HIGH`, `URGENT`)
  - `dueDate`: Date
  - `assignees`: Array `[{ userId, name, avatar }]`
  - `checklists`: Array `[{ _id, title, isCompleted }]`
  - `position`: Number (Thứ tự sắp xếp trong cột)
  - `isCompleted`: Boolean
  - `createdAt`, `updatedAt`: Date

---

## 4.3. Luồng Nghiệp vụ Kết hợp CRM & Kanban

### Kịch bản 1: Tiếp nhận Khách hàng mới và Khởi tạo Task Kanban
1. Nhân sự tạo hồ sơ khách hàng mới trên giao diện CRM (vd: Công ty Cổ phần Công nghệ ABC).
2. Khi hồ sơ được duyệt hoặc chuyển sang trạng thái `ACTIVE` / phát sinh nhu cầu triển khai, hệ thống hoặc nhân viên có thể bấm **"Tạo thẻ việc Kanban"** ngay trong tab chi tiết của khách hàng đó.
3. Thẻ việc xuất hiện ở cột `Mới tiếp nhận` trên bảng Kanban của CRM, gắn kèm huy hiệu mã khách hàng `KH-xxx`.

### Kịch bản 2: Điều phối Kéo Thả & Đồng bộ Trạng thái Realtime
1. Kỹ thuật viên tiếp nhận xử lý việc $\rightarrow$ kéo thẻ từ `Mới tiếp nhận` sang `Đang triển khai`.
2. Hệ thống phát sự kiện WebSocket `crm:kanban_card_moved` đến toàn bộ người dùng đang mở trang CRM/Kanban để cập nhật ngay lập tức không cần F5.
3. Khi thẻ được kéo vào `Hoàn thành`, hệ thống ghi nhận thời gian hoàn tất (`completedAt`) và đồng thời ghi một dòng nhật ký vào `crmActivities` của khách hàng.

### Kịch bản 3: Liên kết Bản quyền Số (License Pool) & Calendar
1. Nếu công việc là "Kích hoạt License bản quyền", khi Admin xuất Key từ Pool cho IT Member, hệ thống tự động gắn mã thẻ Kanban tương ứng vào phiếu cấp phát.
2. Mốc thời gian hoàn thành công việc (`dueDate`) được đồng bộ sang trang Calendar cá nhân của nhân sự được phân công.

---

## 4.4. Ma trận Phân quyền (PBAC Matrix) cho CRM & Kanban

| Mã Quyền (Permission Code) | Tên Quyền Hiển Thị | Phân Quyền Vai Trò Mặc Định | Ý Nghĩa Nghiệp Vụ |
| :--- | :--- | :--- | :--- |
| `crm.view` | Xem danh sách khách hàng | Admin, Sales, IT Lead, IT Member | Cho phép truy cập phân hệ CRM và xem danh sách hồ sơ khách hàng |
| `crm.create` | Thêm mới khách hàng | Admin, Sales, IT Lead | Tạo mới hồ sơ khách hàng và người liên hệ |
| `crm.update` | Chỉnh sửa thông tin khách hàng | Admin, Sales (phụ trách), IT Lead | Cập nhật thông tin công ty, phân hạng VIP, người đại diện |
| `crm.delete` | Xóa/Lưu trữ khách hàng | Admin | Xóa bỏ hoặc đóng băng tài khoản khách hàng |
| `crm.deals` | Quản lý cơ hội & Hợp đồng | Admin, Sales | Tạo và điều chỉnh giai đoạn pipeline của Deal |
| `kanban.view` | Xem bảng Kanban CRM | Tất cả nhân sự nội bộ | Xem tiến độ các thẻ việc trong phân hệ CRM |
| `kanban.manage_cards` | Quản lý thẻ việc Kanban | Admin, IT Lead, IT Member, Sales | Tạo thẻ mới, kéo thả đổi cột, tick checklist hoàn thành |

---

## 4.5. Thiết kế API RESTful & WebSocket Events

### Nhóm API Khách hàng (`/api/crm/customers`)
- `GET /api/crm/customers`: Lấy danh sách khách hàng kèm bộ lọc (tìm kiếm, tier, trạng thái, người phụ trách, phân trang) & Thống kê tổng quan.
- `GET /api/crm/customers/:id`: Chi tiết 1 khách hàng kèm danh sách Liên hệ con, các Deals liên quan, Thẻ việc Kanban đang mở, và Lịch sử tương tác.
- `POST /api/crm/customers`: Thêm mới khách hàng.
- `PUT /api/crm/customers/:id`: Cập nhật thông tin khách hàng.
- `DELETE /api/crm/customers/:id`: Xóa hoặc vô hiệu hóa khách hàng.

### Nhóm API Kanban Sub-feature (`/api/crm/kanban`)
- `GET /api/crm/kanban`: Lấy thông tin Board Kanban, danh sách cột và toàn bộ thẻ việc (có thể truyền `customerId` để lọc riêng cho 1 khách hàng).
- `POST /api/crm/kanban/cards`: Tạo thẻ việc mới (bắt buộc gắn với khách hàng CRM).
- `PUT /api/crm/kanban/cards/:id`: Chỉnh sửa nội dung thẻ việc, checklist, deadline, người phụ trách.
- `PUT /api/crm/kanban/cards/:id/move`: Di chuyển thẻ việc sang cột khác hoặc cập nhật thứ tự `position`.
- `DELETE /api/crm/kanban/cards/:id`: Xóa thẻ việc.

### Nhóm API Deals & Activities
- `GET /api/crm/deals`: Lấy danh sách cơ hội kinh doanh theo giai đoạn.
- `POST /api/crm/deals`: Tạo Deal mới gắn với khách hàng.
- `PUT /api/crm/deals/:id`: Cập nhật giai đoạn hoặc giá trị Deal.
- `GET /api/crm/activities`: Lấy dòng thời gian chăm sóc của khách hàng.
- `POST /api/crm/activities`: Thêm nhật ký cuộc gọi / buổi họp / ghi chú.

### WebSocket Realtime Events
- `crm:customer_created`: Thông báo có khách hàng mới.
- `crm:customer_updated`: Cập nhật thông tin khách hàng.
- `crm:kanban_card_created`: Có thẻ việc mới được gán cho khách hàng.
- `crm:kanban_card_moved`: Thẻ việc vừa được kéo sang cột khác.
- `crm:kanban_card_updated`: Cập nhật nội dung/checklist thẻ việc.
