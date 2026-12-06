# HƯỚNG DẪN THAO TÁC & DANH SÁCH TÀI KHOẢN ĐĂNG NHẬP TEST

Tài liệu này cung cấp danh sách đầy đủ các tài khoản mẫu đã được làm sạch và nạp mới vào hệ thống **Đất Việt (DatVietSo)**, cùng hướng dẫn thao tác kiểm thử từng phân hệ chức năng.

---

## 1. Danh sách Tài khoản Đăng nhập Mẫu

> **Quy tắc đăng nhập hệ thống:**
> - **Tên đăng nhập:** Sử dụng **Email công ty** (không phân biệt chữ hoa/thường), hoặc có thể dùng **Mã nhân sự** / **Username**.
> - **Mật khẩu mặc định:** Định dạng **`yyyymmdd`** theo ngày sinh của nhân sự (ví dụ sinh ngày `15/05/1988` $\rightarrow$ mật khẩu là `19880515`). Ngoài ra mật khẩu `123456` vẫn được hỗ trợ cho mục đích kiểm thử nhanh.
> - **Đổi mật khẩu lần đầu:** Các tài khoản nhân viên mới có cờ yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên sẽ tự động mở hộp thoại khuyến nghị đổi mật khẩu ngay sau khi đăng nhập.

### 1.1. Tài khoản Quản trị & Quản lý (Cấp cao)

| STT | Họ và Tên | Email Công ty (Đăng nhập) | Mã NV | Ngày sinh (Mật khẩu `yyyymmdd`) | Vai trò | Phòng ban | Phạm vi & Lưu ý test |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- | :--- |
| 1 | **Nguyễn Quản Trị** | `admin@datvietso.vn` | `DVS-001` | `19880515` | Quản trị cao cấp (`SUPER_ADMIN`) | Ban Giám Đốc | Toàn quyền hệ thống, ngoại lệ sửa/xóa bảo hành phần cứng quá 3 ngày |
| 2 | **Đặng Hoàng Minh** | `minh.admin@datvietso.vn` | `DVS-005` | `19900714` | Quản trị viên (`ADMIN`) | Ban Giám Đốc | Toàn quyền quản trị, duyệt & xuất Key Pool, quản lý người dùng |
| 3 | **Trần Anh Tuấn** | `tuan.tech@datvietso.vn` | `DVS-002` | `19951020` | Trưởng nhóm IT (`IT_LEAD`) | Khối Kỹ Thuật | Điều phối yêu cầu License, quản lý kỹ thuật & bảo hành |
| 4 | **Bùi Đăng Khoa** | `khoa.sales@datvietso.vn` | `DVS-008` | `19920922` | Quản lý phòng ban (`DEPT_MANAGER`) | Khối Kinh Doanh | Quản lý CRM, Phễu bán hàng, Hợp đồng & đội Kinh doanh |
| 5 | **Phạm Ngọc Lan** | `lan.hr@datvietso.vn` | `DVS-004` | `19940325` | Trưởng phòng Nhân sự (`HR_MANAGER`) | Phòng HC & Nhân Sự | Quản lý hồ sơ nhân sự, tài khoản người dùng |

### 1.2. Tài khoản Nhân viên (Test phân quyền, quy tắc 3 ngày & Đổi mật khẩu lần đầu)

| STT | Họ và Tên | Email Công ty (Đăng nhập) | Mã NV | Ngày sinh (Mật khẩu `yyyymmdd`) | Vai trò | Phòng ban | Lưu ý test |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- | :--- |
| 6 | **Lê Thị Mai Hoa** | `hoa.sales@datvietso.vn` | `DVS-003` | `19960812` | Nhân viên (`EMPLOYEE`) | Khối Kinh Doanh | Tạo Lead, Deal, Yêu cầu License, test khóa Sửa/Xóa phần cứng > 3 ngày |
| 7 | **Vũ Quốc Hùng** | `hung.it@datvietso.vn` | `DVS-006` | `19971105` | Nhân viên IT (`IT_MEMBER`) | Khối Kỹ Thuật | **Có popup đổi mật khẩu lần đầu**; nhận phiếu kích hoạt License & Ticket IT |
| 8 | **Nguyễn Thùy Linh** | `linh.it@datvietso.vn` | `DVS-007` | `19980418` | Nhân viên IT (`IT_MEMBER`) | Khối Kỹ Thuật | **Có popup đổi mật khẩu lần đầu**; triển khai Kanban & bảo hành |
| 9 | **Trương Phương Thảo** | `thao.sales@datvietso.vn` | `DVS-009` | `19991203` | Nhân viên (`EMPLOYEE`) | Khối Kinh Doanh | **Có popup đổi mật khẩu lần đầu**; chăm sóc Lead & Deal cá nhân |
| 10 | **Phan Hải Nam** | `nam.sales@datvietso.vn` | `DVS-010` | `19970228` | Nhân viên (`EMPLOYEE`) | Khối Kinh Doanh | **Có popup đổi mật khẩu lần đầu**; test nhân sự kinh doanh |
| 11 | **Lý Mỹ Hạnh** | `hanh.acc@datvietso.vn` | `DVS-011` | `19930630` | Nhân viên (`EMPLOYEE`) | Tài Chính & Kế Toán | **Có popup đổi mật khẩu lần đầu**; đối soát Hợp đồng & Ticket hóa đơn |
| 12 | **Đỗ Khánh Vy** | `vy.hr@datvietso.vn` | `DVS-012` | `20000115` | Nhân viên (`EMPLOYEE`) | Phòng HC & Nhân Sự | **Có popup đổi mật khẩu lần đầu**; test nhân sự mới |

### 1.3. Tài khoản Đặc biệt (Khách hàng & Tài khoản bị khóa)

| STT | Họ và Tên | Email Công ty (Đăng nhập) | Mã / Username | Mật khẩu | Vai trò / Trạng thái | Mục đích test |
| :-: | :--- | :--- | :-: | :-: | :--- | :--- |
| 13 | **Nguyễn Văn Nam (Sao Mai)** | `contact@saomai.vn` | `kh.saomai` | `123456` | Khách hàng (`CUSTOMER`) | Test góc nhìn khách hàng doanh nghiệp & phòng chat hỗ trợ |
| 14 | **Lê Thúy Hằng (An Gia Phát)** | `hang.le@angiaphatland.com.vn` | `kh.angiaphat` | `123456` | Khách hàng (`CUSTOMER`) | Test tài khoản khách hàng BĐS An Gia Phát |
| 15 | **Ngô Minh Đức** | `duc.old@datvietso.vn` | `DVS-013` | `19960509` | **Tạm khóa (`INACTIVE`)** | Test đăng nhập bị chặn do tài khoản khóa & mở khóa trong mục Người dùng |

---

## 2. Hướng dẫn Thao tác từng Phân hệ Chức năng

### 2.1. Đăng nhập & Đổi mật khẩu lần đầu
1. Mở trang đăng nhập (`/login`).
2. Nhập **Email công ty** (ví dụ `hung.it@datvietso.vn`) và **Mật khẩu** theo ngày sinh `yyyymmdd` (`19971105`).
3. Bấm **Đăng nhập**.
4. Với tài khoản đăng nhập lần đầu, hộp thoại **Đổi mật khẩu lần đầu** sẽ xuất hiện:
   - Nhập mật khẩu mới ($\ge$ 6 ký tự) và xác nhận, bấm **Cập nhật mật khẩu** để lưu và vào hệ thống.
   - Hoặc bấm **Để sau** nếu muốn bỏ qua lúc này.
5. Thử đăng nhập bằng `duc.old@datvietso.vn` / `19960509` để kiểm tra cơ chế chặn tài khoản đang bị khóa (`INACTIVE`).

---

### 2.2. Thanh Header cố định & Trung tâm Thông báo
- **Header cố định (Sticky):** Cuộn trang xuống ở bất kỳ màn hình dài nào (CRM, Người dùng, Bảo hành), thanh Header chứa đồng hồ thời gian thực, Chuông thông báo, nút đổi chế độ Sáng/Tối và Hồ sơ cá nhân luôn ghim cố định ở đỉnh màn hình.
- **Trung tâm Thông báo (Biểu tượng Chuông cạnh nút Sáng/Tối):**
  - Tổng hợp số lượng thông báo thực tế gồm: **Bảo hành phần cứng sắp/đã hết hạn**, **Bản quyền phần mềm sắp hết hạn / Yêu cầu License chờ duyệt**, và **Tin nhắn Trò chuyện chưa đọc**.
  - Bấm vào biểu tượng Chuông để mở danh sách, lọc nhanh theo **Tất cả / Bảo hành / Trò chuyện**, và bấm vào từng dòng để đi thẳng tới màn hình cần xử lý.
- **Số thông báo trên Menu Sidebar:** Chỉ các chức năng thực sự có thông báo cần xử lý (**Quản lý Bảo hành** và **Trò Chuyện**) mới hiển thị badge đếm số thực tế.

---

### 2.3. Quản lý Bảo hành (Chia 2 tab: Phần mềm & Phần cứng)

Mở menu bên trái **Quản lý Bảo hành**:

#### A. Tab Phần mềm (`/assets/software`)
- Giữ nguyên đầy đủ luồng quản trị bản quyền theo phân cấp (Yêu cầu & Điều phối License, Kho Pool Key, Gói Bản quyền & Sản phẩm, Bản quyền theo Khách hàng).
- Dữ liệu mẫu gồm **8 gói bản quyền** (trong đó có gói sắp hết hạn trong 6 ngày và 19 ngày) và **8 yêu cầu License** ở đầy đủ trạng thái (`Chờ IT`, `Chờ Admin cấp Key`, `Đã cấp Key`, `Đã kích hoạt`, `Đã thu hồi`).
- Đăng nhập bằng `admin@datvietso.vn` để duyệt và xuất Key; đăng nhập bằng `tuan.tech@datvietso.vn` để điều phối IT; đăng nhập bằng `hoa.sales@datvietso.vn` để tạo yêu cầu mới.

#### B. Tab Phần cứng (`/assets/hardware`)
- **Quyền xem:** Mọi tài khoản đang hoạt động đều có thể xem bảng thiết bị phần cứng (gồm 16 thiết bị mẫu đa dạng).
- **Thêm mới thủ công:**
  1. Bấm **+ Thêm Thiết Bị**.
  2. Điền *Tên phần cứng*, *MãSP*, *Số lượng*, *Thời gian bảo hành (tháng)*, *Thời gian bắt đầu*, *Ghi chú (Tên nhà cung cấp)*.
  3. Hệ thống **tự động tính** `Thời gian kết thúc = Thời gian bắt đầu + Số tháng bảo hành`.
- **Kiểm thử Quy tắc khóa Sửa / Xóa sau 3 ngày:**
  1. Đăng nhập bằng tài khoản nhân viên thường (ví dụ `hoa.sales@datvietso.vn` hoặc `hung.it@datvietso.vn`).
  2. Ở 5 thiết bị vừa tạo trong vòng 0–2 ngày (như *Máy chủ Dell PowerEdge R750*, *MacBook Pro 14" M3*, *ThinkPad X1 Carbon*...): Nút **Sửa** và **Xóa** hoạt động bình thường.
  3. Ở các thiết bị đã tạo quá 3 ngày (như *Switch Cisco C9300*, *UPS APC*, *NAS Synology*...): Nút **Sửa** và **Xóa** bị khóa mờ kèm chú thích *"Đã quá 3 ngày kể từ khi tạo"*.
  4. Đăng nhập bằng `admin@datvietso.vn`: Có ngoại lệ quản trị để xử lý mọi bản ghi.
- **Nhập / Xuất Excel:**
  - Bấm **Xuất Excel** để tải toàn bộ danh sách bảo hành phần cứng dưới định dạng `.xlsx`.
  - Bấm **Nhập Excel** để tải lên file `.xlsx`, xem trước bảng dữ liệu (có sẵn nút **Tải file mẫu Excel** trong popup) và xác nhận nhập hàng loạt.
- **Cảnh báo sắp hết hạn (30 ngày):**
  - 5 thiết bị có ngày hết hạn trong 3–28 ngày tới hiện thẻ màu cam **Sắp hết hạn** và đẩy cảnh báo lên Chuông Header.
  - 3 thiết bị quá hạn hiện thẻ màu đỏ **Đã hết hạn**.

---

### 2.4. Phân hệ Người Dùng (2 tab: Danh sách & Xem chi tiết)

Mở menu bên trái **Người Dùng**:

#### A. Tab Danh sách (`/apps/user/list`)
- Xem 4 thẻ thống kê đầu trang (Tổng người dùng, Đang hoạt động, Chờ kích hoạt, Đã bị khóa).
- Lọc nhanh theo **Vai trò**, **Phòng ban**, **Trạng thái**, **Nhãn phòng ban** hoặc tìm theo tên/email.
- Bấm **Thêm người dùng mới** để mở ngăn trượt (Drawer) tạo tài khoản; bấm **Xuất dữ liệu** để tải file CSV.
- Chọn nhiều dòng bằng checkbox để thực hiện **Xóa đã chọn**.
- Bấm vào **Tên người dùng** hoặc biểu tượng **Con mắt (Xem chi tiết)** để mở hồ sơ chi tiết.

#### B. Tab Xem chi tiết (`/apps/user/view/:id`)
- Có sẵn ô **Chuyển nhanh người dùng** ở góc trên bên phải để xem hồ sơ bất kỳ nhân sự nào.
- **Cột trái:** Xem hồ sơ cá nhân, số việc hoàn thành, số dự án, thông tin chi tiết, bấm **Chỉnh sửa** (mở hộp thoại 2 cột) hoặc **Tạm khóa / Kích hoạt**, và điều chỉnh vai trò tại thẻ **Phân cấp & Quyền hạn**.
- **Cột phải (5 tab):**
  1. **Tổng quan:** Dự án & Công việc Kanban/CRM đang phụ trách, Dòng thời gian hoạt động, và Danh sách Tài sản/Bản quyền (có xuất file).
  2. **Bảo mật:** Đổi mật khẩu trực tiếp cho tài khoản, bật/tắt **Xác thực 2 bước (2FA)** qua SMS, xem thiết bị đăng nhập gần đây.
  3. **Quyền hạn & Gói:** Xem phạm vi dữ liệu, nhãn phòng ban, thông tin hành chính & liên hệ.
  4. **Thông báo:** Tích chọn nhận thông báo qua Email / Trình duyệt / Ứng dụng và bấm **Lưu thay đổi** (lưu thẳng vào MongoDB).
  5. **Kết nối:** Bật/tắt liên kết các ứng dụng (Google Workspace, Microsoft 365, GitHub, Slack, Zalo Work) và mạng xã hội.

---

### 2.5. Phân hệ CRM & Bán hàng (`/crm/...`)
- **Phễu bán hàng (`/crm/deals`):** 14 cơ hội bán hàng phân bổ đều qua các giai đoạn (Đủ điều kiện, Gửi báo giá, Đàm phán, Chốt thành công, Thất bại); hỗ trợ kéo-thả chuyển giai đoạn.
- **Khách hàng tiềm năng (`/crm/leads`):** 12 Leads đầy đủ trạng thái; có thể chuyển đổi (Convert) Lead đạt chuẩn sang Khách hàng & Deal.
- **Khách hàng (`/crm/customers`):** 12 doanh nghiệp (VIP, Vàng, Bạc, Tiêu chuẩn); hỗ trợ xem chi tiết 360 độ và đẩy công việc sang Kanban.
- **Hợp đồng & Báo giá (`/crm/contracts`):** 8 hợp đồng & báo giá với đầy đủ trạng thái hiệu lực, chờ duyệt, nháp, hết hạn.
- **Hỗ trợ khách hàng (`/crm/tickets`):** 10 phiếu hỗ trợ kỹ thuật/bảo hành có cam kết SLA.
- **Bàn giao triển khai (`/crm/kanban`):** 16 thẻ công việc chia trên 4 cột, có checklist tiến độ và bộ lọc theo khách hàng / công việc của tôi.
- **Nhật ký hoạt động (`/crm/activities`):** 12+ lịch sử cuộc gọi, cuộc họp, email chăm sóc khách hàng.

---

### 2.6. Lịch Công Việc (`/calendar`), Trò Chuyện (`/chat`) & Phân Quyền (`/permissions`)
- **Lịch Công Việc:** Gồm 12+ sự kiện trải đều quanh tuần hiện tại (họp giao ban, demo khách hàng, nhắc gia hạn bảo hành, đào tạo nội bộ). Hỗ trợ tạo mới, kéo thả đổi ngày, lọc theo danh mục.
- **Trò Chuyện:** Gồm các kênh Toàn công ty, Phòng Kỹ thuật, Phòng Kinh doanh, Phòng Nhân sự, Hỗ trợ khách hàng và Chat 1-1. Đã có sẵn tin nhắn chưa đọc để kiểm thử số thông báo trên Sidebar và Chuông Header.
- **Phân Quyền:** Quản trị ma trận quyền chi tiết theo vai trò và từng tài khoản nhân sự.

---

## 3. Lệnh Làm sạch & Nạp lại Toàn bộ Dữ liệu Mẫu

Khi cần đưa cơ sở dữ liệu về trạng thái dữ liệu mẫu chuẩn ban đầu, chạy lệnh sau tại thư mục `backend`:

```bash
cd backend
npm run seed:all
```

Hoặc chạy trực tiếp:

```bash
node backend/seed-all-fresh.js
```
