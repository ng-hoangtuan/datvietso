# Tổng quan chức năng

Bản đồ toàn bộ phân hệ của hệ thống Đất Việt Số, để biết nên mở file nào.

## Các phân hệ

| Phân hệ | Đường dẫn trên app | Tài liệu |
|---|---|---|
| Đăng nhập & tài khoản cá nhân | `/login`, `/account-settings` | [01-dang-nhap-tai-khoan.md](01-dang-nhap-tai-khoan.md) |
| Người dùng & nhân sự | `/apps/user/list`, `/apps/user/view/:id` | [02-nguoi-dung-nhan-su.md](02-nguoi-dung-nhan-su.md) |
| Phân quyền | `/permissions` | [03-phan-quyen.md](03-phan-quyen.md) |
| Tài sản & thiết bị | `/assets` | [04-tai-san-thiet-bi.md](04-tai-san-thiet-bi.md) |
| Bản quyền phần mềm & kho key | `/assets/software` | [05-ban-quyen-phan-mem.md](05-ban-quyen-phan-mem.md) |
| Bảo hành thiết bị | `/assets/hardware` | [06-bao-hanh-thiet-bi.md](06-bao-hanh-thiet-bi.md) |
| CRM | `/crm/*` (6 tab) | [07-crm.md](07-crm.md) |
| Trò chuyện | `/chat` | [08-tro-chuyen.md](08-tro-chuyen.md) |
| Lịch công việc | `/calendar` | [09-lich-cong-viec.md](09-lich-cong-viec.md) |
| Bảng Kanban | *chưa có giao diện riêng* | [10-kanban.md](10-kanban.md) |
| Thông báo | khay thông báo trên header | [11-thong-bao.md](11-thong-bao.md) |

Tài khoản để đăng nhập thử: [../tai-khoan-mau.md](../tai-khoan-mau.md).
Cài đặt máy server: [../cai-dat-server.md](../cai-dat-server.md).

## Bản đồ dữ liệu

Toàn bộ dữ liệu nằm trên MongoDB, 36 collection. Số bản ghi dưới đây là của bộ
dữ liệu mẫu hiện tại, dùng để biết phân hệ nào đã có dữ liệu để thử.

| Nhóm | Collection chính | Bản ghi |
|---|---|---|
| Nhân sự | `users`, `departments`, `positions`, `departmentTags` | 65 / 9 / 19 / 10 |
| Chấm công & nghỉ phép | `attendances`, `leaveRequests` | 2.781 / 160 |
| Tài sản vật lý | `physicalAssets`, `assetAssignments`, `assetMaintenances` | 200 / 647 / 120 |
| Tài sản số | `digitalAssets`, `licenseRequests` | 28 / 140 |
| Bảo hành | `hardwareAssets` | 120 |
| Lưu vết tài sản | `assetAuditLogs` | 1.009 |
| CRM | `crmCustomers`, `crmContacts`, `crmLeads`, `crmDeals`, `crmProducts` | 90 / 323 / 320 / 210 / 22 |
| CRM hoạt động | `crmDealActivities`, `crmDealComments`, `crmActivities` | 1.397 / 325 / 300 |
| Trò chuyện | `conversations`, `messages` | 94 / 3.630 |
| Lịch | `calendarEvents`, `calendarCategories` | 260 / 9 |
| Kanban | `kanbanBoards`, `kanbanCards` | 6 / 280 |
| Phân quyền | `permissions`, `roles`, `userPermissions` | 15 / 5 / 23 |

Chi tiết kiến trúc collection, quy ước dữ liệu và nợ kỹ thuật: `MONGODB.md` ở
thư mục gốc.

## Vai trò người dùng

Hệ thống có 8 vai trò đang dùng, lưu ở `users.role`:

| Vai trò | Ý nghĩa |
|---|---|
| `SUPER_ADMIN` | Toàn quyền, xem được mọi phòng trò chuyện và mọi dữ liệu |
| `ADMIN` | Quản trị hệ thống, cấp key từ kho, điều phối nhân sự |
| `HR_MANAGER` | Nhân sự, offboarding |
| `DEPT_MANAGER` | Trưởng phòng, xem dữ liệu phòng mình |
| `IT_LEAD` | Trưởng nhóm IT, điều phối IT Member xử lý yêu cầu |
| `IT_MEMBER` | Kỹ thuật viên IT, kích hoạt key cho khách |
| `EMPLOYEE` | Nhân viên thường |
| `CUSTOMER` | Tài khoản khách hàng, cách ly hoàn toàn khỏi kênh nội bộ |

Schema còn khai một vai trò `IT` nhưng dữ liệu mẫu không dùng tới.

Quyền chi tiết hơn vai trò: xem [03-phan-quyen.md](03-phan-quyen.md) — hệ thống
dùng 15 mã quyền nhỏ nhất kết hợp phạm vi dữ liệu, chứ không gán cứng theo chức danh.

## Cách đọc tài liệu chức năng

Mỗi file chức năng có cùng bố cục:

1. **Dùng để làm gì** — mục đích nghiệp vụ
2. **Ai dùng được** — vai trò và quyền cần có
3. **Thao tác** — từng việc làm trên giao diện, theo thứ tự
4. **Trạng thái & danh mục** — các enum thật trong database
5. **API** — endpoint tương ứng, để tra khi gỡ lỗi
6. **Giới hạn hiện tại** — những chỗ chưa làm hoặc làm chưa đủ, ghi thẳng

Mục 6 được ghi thật, không tô hồng: biết trước giới hạn thì khỏi mất thời gian
tìm một tính năng không tồn tại.
