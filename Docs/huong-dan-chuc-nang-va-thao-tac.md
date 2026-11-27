# TÀI LIỆU MÔ TẢ CHỨC NĂNG VÀ HƯỚNG DẪN THAO TÁC HỆ THỐNG ĐẤT VIỆT SỐ

> **Phiên bản:** 2.0  
> **Cập nhật:** 26/11/2026  
> **Dự án:** Hệ thống Quản trị Doanh nghiệp & Quản lý Tài sản số Đất Việt Số  

---

## MỤC LỤC
1. [TỔNG QUAN CÁC MODULE ĐÃ TRIỂN KHAI](#1-tổng-quan-các-module-đã-triển-khai)
2. [MODULE CRM - QUẢN LÝ QUAN HỆ KHÁCH HÀNG & BÁN HÀNG](#2-module-crm---quản-lý-quan-hệ-khách-hàng--bán-hàng)
   - 2.1. Quản lý Khách hàng & Người phụ trách
   - 2.2. Bảng Kanban Cơ hội Bán hàng (Deals) & Phân quyền xem
   - 2.3. Quản lý Báo giá (Quotes) & Hoạt động (Activities)
   - 2.4. Công cụ Làm sạch & Tạo Dữ liệu Mẫu (Data Seeding)
3. [MODULE QUẢN LÝ TÀI SẢN SỐ & ĐIỀU PHỐI LICENSE](#3-module-quản-lý-tài-sản-số--điều-phối-license)
   - 3.1. Kho Key Bản quyền & Điều phối License
   - 3.2. Tính năng Gia hạn Bản quyền (License Renewal)
   - 3.3. Khắc phục lỗi Kích hoạt & Đồng bộ Bản quyền theo Khách hàng
4. [MODULE CHAT REALTIME NỘI BỘ & KHÁCH HÀNG](#4-module-chat-realtime-nội-bộ--khách-hàng)
   - 4.1. Phân loại Kênh & Kiến trúc Nhãn phòng ban (Department Tags)
   - 4.2. Hướng dẫn Tạo Nhãn mới & Tạo Kênh Phòng Ban / Kênh Toàn Công Ty
   - 4.3. Hướng dẫn Quản lý & Gán Nhãn khi Nhắn Tin Trực Tiếp (1-1)
   - 4.4. Tối ưu trải nghiệm Cuộn chuột (Mouse Wheel UX)
5. [MODULE QUẢN LÝ NGƯỜI DÙNG (USER MANAGEMENT - APPS/USER/LIST)](#5-module-quản-lý-người-dùng-user-management---appsuserlist)
   - 5.1. Mô tả Chức năng
   - 5.2. Hướng dẫn Thao tác
6. [MODULE LỊCH LÀM VIỆC (CALENDAR) & PHÂN QUYỀN (PERMISSIONS)](#6-module-lịch-làm-việc-calendar--phân-quyền-permissions)
7. [TỔNG HỢP DANH SÁCH LỆNH / SCRIPT VẬN HÀNH](#7-tổng-hợp-danh-sách-lệnh--script-vận-hành)

---

## 1. TỔNG QUAN CÁC MODULE ĐÃ TRIỂN KHAI

Hệ thống đã hoàn thiện và tích hợp đồng bộ các phân hệ chính:
- **CRM chuyên sâu:** Khách hàng (Customers), Cơ hội (Deals), Báo giá (Quotes), Nhật ký hoạt động (Activities), Pipeline Kanban 6 bước, Phân quyền xem dữ liệu (All vs Cá nhân).
- **Quản lý Tài sản Số (Digital Assets) & License Pool:** Kho license tập trung, điều phối cấp phát bản quyền, nút gia hạn bản quyền tự động, đồng bộ dữ liệu bản quyền theo khách hàng.
- **Chat Realtime:** Kênh phòng ban, Kênh hỗ trợ, Chat trực tiếp & nhóm, tối ưu hoá con lăn chuột vật lý và touchpad.
- **Calendar & Permissions:** Quản lý sự kiện tích hợp, ma trận phân quyền phân tầng.

---

## 2. MODULE CRM - QUẢN LÝ QUAN HỆ KHÁCH HÀNG & BÁN HÀNG

### 2.1. Quản lý Khách hàng & Người phụ trách (Customer Management)
#### a. Mô tả chức năng:
- Lưu trữ hồ sơ toàn diện của khách hàng doanh nghiệp và cá nhân: Mã số thuế, lĩnh vực kinh doanh, quy mô, đầu mối liên hệ (người đại diện, số điện thoại, email).
- **Phân định rõ ràng người quản lý/phụ trách (`assignedTo`):** Mỗi khách hàng luôn được gán cho một nhân viên kinh doanh cụ thể, có thông tin tên, email và avatar nhân viên quản lý hiển thị trực quan.
- Tra cứu lịch sử tương tác, các cơ hội bán hàng (deals), báo giá và các gói license phần mềm đang sử dụng.

#### b. Mô tả thao tác:
1. **Xem danh sách & Người quản lý:**
   - Vào menu **CRM** -> Chọn tab **Khách hàng** (hoặc truy cập `/crm`).
   - Cột **"Người quản lý"** hiển thị rõ ràng nhân sự phụ trách khách hàng đó (kèm badge phòng ban/chức vụ).
2. **Bộ lọc theo người quản lý:**
   - Sử dụng ô chọn *Người phụ trách* ở thanh công cụ phía trên bảng để lọc danh sách khách hàng do mình hoặc một nhân viên cụ thể quản lý.
3. **Thêm / Chỉnh sửa khách hàng:**
   - Nhấn nút **"+ Thêm khách hàng"** -> Nhập thông tin công ty, liên hệ.
   - Tại trường **Người quản lý (Phụ trách)**, chọn nhân viên phụ trách từ danh sách thả xuống.
   - Nhấn **Lưu** để hoàn tất.

---

### 2.2. Bảng Kanban Cơ hội Bán hàng (Deals) & Phân quyền xem
#### a. Mô tả chức năng:
- Quản lý quy trình bán hàng trực quan theo 6 giai đoạn tiêu chuẩn:
  1. **Tiềm năng (Lead)**
  2. **Đủ điều kiện (Qualification)**
  3. **Đề xuất giải pháp (Proposal)**
  4. **Đàm phán (Negotiation)**
  5. **Thành công (Won)**
  6. **Thất bại (Lost)**
- **Phân quyền hiển thị Kanban 2 chế độ:**
  - **Chế độ Tất cả (All):** Dành cho tài khoản Quản trị viên (`ADMIN`, `SUPER_ADMIN`), Trưởng phòng kinh doanh (`MANAGER`, `LEAD`) để giám sát toàn bộ pipeline công ty.
  - **Chế độ Cá nhân (Của tôi - My Deals):** Dành cho Nhân viên kinh doanh thông thường; hệ thống tự động lọc chỉ hiển thị các cơ hội do chính nhân viên đó phụ trách (`assignedTo = currentUser.id`), bảo mật dữ liệu giữa các sale.
- Thẻ deal hiển thị: Tên deal, Giá trị (VNĐ), Khách hàng, Xác suất chốt (%), Ngày dự kiến đóng, Avatar người phụ trách.
- Tối ưu giao diện: Thanh cuộn ngang/dọc Kanban được tinh chỉnh siêu mảnh (`slim scrollbar`), cuộn êm mượt.

#### b. Mô tả thao tác:
1. **Chuyển đổi góc nhìn (Tất cả / Của tôi):**
   - Phía trên góc phải của Kanban có nút chuyển đổi: **[Tất cả]** và **[Của tôi]**.
   - Nếu là nhân viên, hệ thống mặc định chọn **[Của tôi]**. Admin/Manager có thể chuyển sang **[Tất cả]** để xem toàn bộ.
2. **Kéo thả cập nhật giai đoạn:**
   - Nhấn giữ thẻ cơ hội bán hàng và kéo thả sang cột giai đoạn mới (Ví dụ: Từ *Đề xuất* sang *Đàm phán*).
   - Hệ thống tự động lưu trạng thái về database ngay khi nhả chuột.
3. **Thao tác nhanh trên thẻ:**
   - Nhấn trực tiếp vào thẻ để mở popup xem chi tiết, tạo hoạt động (gọi điện, hẹn gặp) hoặc tạo báo giá liên kết.

---

### 2.3. Quản lý Báo giá (Quotes) & Hoạt động (Activities)
#### a. Mô tả chức năng:
- **Báo giá (Quotes):** Tạo và theo dõi báo giá phần mềm/giải pháp gửi cho khách hàng, tính tổng tiền, chiết khấu, VAT, trạng thái (Bản nháp, Đã gửi, Đã duyệt, Từ chối).
- **Nhật ký hoạt động (Activities):** Ghi lại toàn bộ lịch sử chăm sóc: Cuộc gọi điện (`Call`), Cuộc họp (`Meeting`), Ghi chú nội bộ (`Note`), Email trao đổi.

#### b. Mô tả thao tác:
1. **Tạo Báo giá mới:**
   - Tab **Báo giá** -> Nhấn **"+ Tạo báo giá"**.
   - Chọn Khách hàng & Cơ hội tương ứng -> Thêm các mục sản phẩm (phần mềm, số lượng license, đơn giá).
   - Nhấn **Lưu** hoặc **Xuất gửi khách hàng**.
2. **Ghi nhận Hoạt động:**
   - Tại chi tiết Deal hoặc tab **Hoạt động** -> Nhấn **"+ Thêm hoạt động"**.
   - Chọn loại hoạt động (Gọi điện / Gặp mặt / Email) -> Nhập nội dung tóm tắt kết quả trao đổi và lịch hẹn tiếp theo.

---

### 2.4. Công cụ Làm sạch & Tạo Dữ liệu Mẫu (Data Seeding)
Hệ thống cung cấp sẵn các script độc lập chạy trong thư mục `backend/`:
- **`node backend/reset-crm-data.js`**:
  - Tác vụ: Làm sạch toàn bộ các collection CRM (`crmCustomers`, `crmDeals`, `crmQuotes`, `crmActivities`, `crmLeadSources`) và nạp lại bộ dữ liệu chuẩn doanh nghiệp thực tế đầy đủ phân công nhân sự, deal đa dạng giai đoạn.
- **`node backend/test-crm-suite.js`**:
  - Tác vụ: Bộ kiểm thử tự động (Unit / Integration Test) toàn diện các API của CRM (CRUD, phân quyền, pipeline chuyển giai đoạn).

---

## 3. MODULE QUẢN LÝ TÀI SẢN SỐ & ĐIỀU PHỐI LICENSE

### 3.1. Kho Key Bản quyền & Điều phối License (License Pool Management)
#### a. Mô tả chức năng:
- Quản lý các loại tài sản số: Khóa phần mềm (Software License), Thuê bao Cloud (Canva, JetBrains, Microsoft 365, Adobe CC), Tài khoản tổ chức, Khóa bảo mật phần cứng.
- Cơ chế **Kho Key dùng chung (Key Pool)**: Cho phép nạp một danh sách key/tài khoản và tự động hoặc thủ công gán cho nhân sự/khách hàng theo các hình thức:
  - *Thuê bao theo người (Seats / Per User)*
  - *Thuê bao Cloud theo chu kỳ (Monthly / Yearly)*
  - *Vĩnh viễn (Perpetual)*
  - *Theo thiết bị (Per Device)*

#### b. Mô tả thao tác:
1. Truy cập menu **Quản lý Tài sản** (`/assets`).
2. Tab **Kho License & Điều phối**:
   - Xem tỷ lệ đã dùng / tổng số (`allocated / total`).
   - Nhấn **"Điều phối License"** để cấp phát key/tài khoản cho khách hàng hoặc nhân viên.
   - Nhập thông tin người nhận -> Hệ thống tự trích xuất 1 key khả dụng trong kho và chuyển trạng thái sang `assigned`.

---

### 3.2. Tính năng Gia hạn Bản quyền (License Renewal)
#### a. Mô tả chức năng:
- **Khảo sát & Tự động nhận diện khả năng gia hạn:** Nút **"Gia hạn"** chỉ hiển thị và kích hoạt đối với các sản phẩm/gói dịch vụ mang tính chất chu kỳ (ví dụ: `Canva Teams Business Pro`, `Thuê bao Cloud`, `Microsoft 365 Business`, các license có ngày hết hạn `expirationDate`). Các license vĩnh viễn (`Perpetual`) không hiển thị nút gia hạn để tránh thao tác thừa.
- **Gia hạn nhanh:** Cho phép cộng thêm thời hạn sử dụng (1 tháng, 3 tháng, 6 tháng, 1 năm hoặc tùy chỉnh ngày) và cập nhật tức thì trạng thái license thành `active`.

#### b. Mô tả thao tác:
1. Tại bảng danh sách tài sản hoặc danh sách key chi tiết của khách hàng:
2. Các dòng sản phẩm có khả năng gia hạn sẽ hiển thị nút màu xanh lá **"Gia hạn"** (biểu tượng mũi tên xoay tròn `ri-refresh-line`).
3. Nhấp vào nút **"Gia hạn"**:
   - Hộp thoại gia hạn mở ra, hiển thị ngày hết hạn hiện tại.
   - Chọn gói gia hạn (ví dụ: *+1 Năm* hoặc *+6 Tháng*) hoặc chọn trực tiếp ngày mới trên lịch.
   - Nhấn **"Xác nhận gia hạn"**.
4. Hệ thống ghi nhận lịch sử gia hạn, dời ngày hết hạn và kích hoạt lại quyền sử dụng nếu license trước đó đã quá hạn.

---

### 3.3. Khắc phục lỗi Kích hoạt & Đồng bộ Bản quyền theo Khách hàng
#### a. Lỗi đã xử lý:
1. **Lỗi Schema Validation MongoDB (Error 121 - `$jsonSchema`):**
   - *Nguyên nhân:* Trước đó trong hàm kích hoạt license (`poolLicense.js`), trường lưu thông tin cấp phát tài sản bị thiếu hoặc sai kiểu dữ liệu yêu cầu bởi validator của collection MongoDB.
   - *Đã khắc phục:* Chuẩn hóa toàn bộ schema đầu ra khi điều phối/kích hoạt license, xử lý an toàn `ObjectId` và ngày tháng ISO, đảm bảo 100% lệnh kích hoạt thành công.
2. **Lỗi "Trong kho key có tên công ty dùng mà bên Bản quyền theo khách không có gì":**
   - *Nguyên nhân:* Dữ liệu tên khách hàng giữa kho key (`digitalAssets.keyPool`) và danh mục khách hàng (`crmCustomers`) bị lệch định dạng tên (chữ hoa/thường, khoảng trắng) hoặc thiếu trường liên kết `customerId`.
   - *Đã khắc phục:* 
     - Xây dựng cơ chế mapping tự động theo cả `customerId` và tên chuẩn hóa (`companyName.trim().toLowerCase()`).
     - Bổ sung script đồng bộ `backend/sync-license-customers.js` giúp tự động khớp và điền mã khách hàng vào mọi key trong kho.
     - Tab **Bản quyền theo khách hàng** hiện đã hiển thị đầy đủ, chính xác từng license, key, gói cước và hạn dùng mà mỗi doanh nghiệp đang sở hữu.

---

## 4. MODULE CHAT REALTIME NỘI BỘ & KHÁCH HÀNG

### 4.1. Phân loại Kênh & Kiến trúc Nhãn phòng ban (Department Tags)
- **Kênh toàn công ty (General Channel):**
  - Mặc định hiển thị và mở quyền cho toàn bộ nhân sự nội bộ trong doanh nghiệp.
  - Tự động cô lập với tài khoản Khách hàng (`CUSTOMER`) để bảo mật thông tin nội bộ.
- **Kênh phòng ban (Department Channels):**
  - Phân luồng hội thoại theo bộ phận chuyên trách: Ban Quản trị / Điều hành (`LEAD`), Kỹ thuật (`IT`), Kinh doanh & Bán hàng (`SALES`), Hành chính nhân sự (`HR`),...
  - **Quan hệ Nhiều - Nhiều (N-N) giữa Nhân sự và Nhãn phòng ban:** Một nhân sự có thể kiêm nhiệm nhiều vai trò (ví dụ: Trưởng nhóm IT vừa mang nhãn `IT` để vào kênh kỹ thuật, vừa mang nhãn `LEAD` để vào kênh họp ban quản lý).
  - Nhân sự sở hữu nhãn nào sẽ tự động nhìn thấy và tham gia vào kênh phòng ban có nhãn tương ứng.
- **Kênh hỗ trợ KH (Customer Support):** Kênh riêng biệt giữa khách hàng và các kỹ thuật viên/admin phụ trách.
- **Trực tiếp & Nhóm (Direct & Group):** Chat riêng 1-1 và các nhóm làm việc, dự án thảo luận tự do.

---

### 4.2. Hướng dẫn Tạo Nhãn mới & Tạo Kênh Phòng Ban / Kênh Toàn Công Ty
#### a. Mô tả chức năng:
- Ngay trong hộp thoại **"Tạo nhóm trò chuyện mới"**, người dùng (đặc biệt là Quản trị viên `ADMIN`, `SUPER_ADMIN`, `HR_MANAGER`) có thể chủ động lựa chọn phân loại phòng trò chuyện:
  1. **Nhóm thảo luận / Dự án:** Dành cho làm việc nhóm tự do giữa các cá nhân (tối thiểu 3 thành viên).
  2. **Kênh phòng ban (Gắn nhãn):** Liên kết trực tiếp với nhãn phòng ban cụ thể (`IT`, `SALES`, `HR`, `LEAD`,...).
  3. **Kênh toàn công ty:** Dành cho kênh thông báo/trao đổi chung của toàn bộ doanh nghiệp.
- **Tạo nhanh Nhãn mới (Admin):** Nếu công ty mở thêm phòng ban mới (ví dụ Marketing `MKT`, Kế toán `KT`), Quản trị viên có thể tạo trực tiếp mã nhãn, tên phòng ban và màu sắc nhận diện ngay tại popup tạo nhóm mà không cần vào trang cấu hình phức tạp.

#### b. Mô tả thao tác chi tiết:
1. **Mở modal tạo nhóm:**
   - Tại cột bên trái giao diện Chat, cạnh thanh tìm kiếm, nhấn nút biểu tượng nhóm **"Tạo nhóm chat mới"** (`ri-group-line`).
2. **Chọn loại phòng:**
   - Nhấp chọn một trong 3 loại:
     - **[Nhóm thảo luận / Dự án]**: Nhóm thông thường.
     - **[Kênh phòng ban (Gắn nhãn)]**: Hệ thống hiển thị thanh chọn nhãn phòng ban.
     - **[Kênh toàn công ty]**: Hệ thống tự động điền tên *"Đất Việt Số - Toàn Công Ty"* và tự động tích chọn toàn bộ nhân viên nội bộ trong công ty.
3. **Thao tác với Kênh phòng ban & Tạo nhãn mới:**
   - Khi chọn *Kênh phòng ban*: Nhấp chọn nhãn phòng ban tương ứng (ví dụ: `IT` - Kỹ thuật). Hệ thống sẽ tự động điền tên gợi ý (ví dụ: *"Kênh Kỹ Thuật (IT)"*) và tự động lọc, tích chọn trước các nhân sự đã có nhãn `IT`.
   - **Tạo nhãn mới (Dành cho Quản trị viên):**
     - Nhấn nút **"+ Tạo nhãn mới"**.
     - Nhập **Mã nhãn** (ví dụ: `MKT`) và **Tên phòng ban** (ví dụ: `Phòng Marketing & Truyền Thông`).
     - Chọn màu sắc nhận diện cho nhãn (Tím, Xanh lá, Cam, Đỏ...).
     - Nhấn **"Lưu nhãn"**. Nhãn mới sẽ được lưu vào hệ thống và tự động chọn cho kênh vừa tạo.
4. **Kiểm tra thành viên & Hoàn tất:**
   - Kiểm tra danh sách thành viên được chọn (đảm bảo từ 3 thành viên trở lên).
   - Nhấn **"Tạo nhóm ngay"**. Kênh mới sẽ lập tức xuất hiện trong danh mục phân loại tương ứng và gửi thông báo Real-time đến các thành viên.

---

### 4.3. Hướng dẫn Quản lý & Gán Nhãn khi Nhắn Tin Trực Tiếp (1-1)
#### a. Mô tả chức năng:
- **Nhận diện trực quan nhãn phòng ban:**
  - Khi gõ tìm kiếm đồng nghiệp trên thanh tìm kiếm chat để nhắn tin 1-1, danh sách kết quả hiển thị đầy đủ các **badge nhãn phòng ban mang màu sắc đặc trưng** (`[IT]`, `[SALES]`, `[HR]`, `[LEAD]`) cùng chức vụ và mã nhân viên.
- **Gán nhãn trực tiếp cho đối phương khi đang trò chuyện:**
  - Quản trị viên có thể trực tiếp bổ sung hoặc điều chỉnh nhãn phòng ban của đồng nghiệp ngay trong lúc đang nhắn tin 1-1 với họ, không cần thoát ra trang Quản trị người dùng.
- **Cơ chế Đồng bộ Real-time tự động:**
  - Ngay khi Quản trị viên gán nhãn `IT` cho nhân sự A, nhân sự A sẽ **tức thì được cấp quyền và tự động thêm vào Kênh Kỹ Thuật (IT)**. Kênh IT sẽ tự động xuất hiện trên màn hình chat của nhân sự A, đồng thời trong kênh sẽ có tin nhắn hệ thống thông báo minh bạch: *"Nguyễn Văn A đã được thêm vào kênh do được cấp quyền nhãn [IT]"*.
  - Ngược lại, khi bỏ tick gỡ nhãn `IT`, hệ thống sẽ tự động rút quyền, loại nhân sự A ra khỏi Kênh IT và phát tin thông báo tương ứng.

#### b. Mô tả thao tác chi tiết:
1. **Nhắn tin trực tiếp 1-1:**
   - Nhập tên đồng nghiệp vào ô tìm kiếm ở cột trái (ví dụ: *"Tuấn"* hoặc *"IT"*).
   - Quan sát các nhãn phòng ban hiển thị cạnh tên -> Nhấp vào người dùng để mở cuộc trò chuyện 1-1.
2. **Gán / Cập nhật nhãn phòng ban cho người đang trò chuyện:**
   - Nhấn vào biểu tượng **3 chấm menu** (hoặc thanh thông tin bên phải cuộc trò chuyện) để mở Drawer **"Thông tin hội thoại"**.
   - Tại mục danh sách thành viên/đối phương, Quản trị viên sẽ nhìn thấy biểu tượng chiếc nhãn **"Gán nhãn phòng ban"** (`ri-price-tag-3-line`).
   - Nhấp vào biểu tượng này để mở hộp thoại **"Gán nhãn phòng ban"**.
3. **Thao tác trong hộp thoại Gán nhãn:**
   - Tích chọn hoặc bỏ chọn các nhãn phòng ban (cho phép tích nhiều nhãn N-N).
   - Nếu cần nhãn mới chưa có trong danh sách: Nhấn nút **"+ Tạo nhãn mới"**, nhập Mã nhãn + Tên phòng ban -> Nhấn **Lưu nhãn**.
   - Nhấn nút **"Lưu thay đổi"**.
   - Hệ thống lập tức đồng bộ Real-time: hồ sơ nhân sự được cập nhật nhãn mới và quyền truy cập các kênh phòng ban tương ứng được kích hoạt ngay lập tức.

---

### 4.4. Tối ưu trải nghiệm Cuộn chuột (Mouse Wheel UX)
#### a. Mô tả cải tiến:
- **Thanh phân loại kênh ở trên cùng (`[Tất cả] [Kênh phòng ban] [Trực tiếp & Nhóm]...`):**
  - *Hiện trạng cũ:* Thanh này nằm ngang, chỉ người dùng Touchpad mới vuốt ngang được; người dùng chuột rời có con lăn dọc không cuộn qua xem hết các nhóm được.
  - *Cải tiến mới:* Hệ thống đã tích hợp bộ chuyển đổi sự kiện con lăn chuột (`WheelEvent`). Khi rê chuột vào thanh phân loại và lăn con lăn (dọc), thanh sẽ tự động trượt ngang êm ái (`scrollLeft += delta`). Người dùng Touchpad vẫn vuốt ngang bình thường.
- **Danh sách cuộc trò chuyện dọc:**
  - Sửa lỗi flexbox giúp con lăn chuột cuộn toàn bộ danh sách hội thoại trơn tru, không bị kẹt hay giật.

#### b. Mô tả thao tác:
1. Rê chuột vào thanh phân loại kênh ở đầu thanh chat sidebar.
2. Lăn con lăn chuột máy tính (lăn lên hoặc lăn xuống): Thanh danh mục sẽ tự động trượt sang trái hoặc phải tương ứng.
3. Nhấp chọn tab danh mục để lọc nhanh danh sách kênh mong muốn.

---

## 5. MODULE QUẢN LÝ NGƯỜI DÙNG (USER MANAGEMENT - APPS/USER/LIST)

### 5.1. Mô tả Chức năng
- Giao diện thiết kế theo chuẩn mẫu Materio Vuetify Admin Template (`/apps/user/list` và `/users`).
- **Thống kê 4 thẻ đầu trang:**
  - **Tổng người dùng (Total Users):** Toàn bộ tài khoản nhân sự và khách hàng.
  - **Đang hoạt động (Active Users):** Tài khoản đang hoạt động và có quyền đăng nhập.
  - **Chờ kích hoạt (Pending Users):** Tài khoản nhân sự thử việc hoặc chờ duyệt.
  - **Tài khoản bị khóa (Suspended / Inactive):** Tài khoản đã bị tạm ngưng hoặc khóa quyền truy cập.
- **Bộ lọc nâng cao (Advanced Filters):**
  - Lọc theo Vai trò (Role: Super Admin, Admin, IT Lead, HR Lead, Staff, Customer).
  - Lọc theo Phòng ban (Department / Plan: Ban Giám Đốc, Kỹ Thuật, Kinh Doanh, Nhân Sự).
  - Lọc theo Trạng thái (Status: Active, Pending, Inactive, Suspended).
  - Lọc theo Nhãn phòng ban (Tags: `IT`, `SALES`, `HR`, `LEAD`...).
  - Tìm kiếm tức thì theo Họ tên, Email, Username, Số điện thoại và Mã nhân viên.
- **Bảng dữ liệu Người dùng:**
  - Checkbox chọn từng dòng và chọn tất cả để xóa hàng loạt.
  - Hiển thị Avatar, Họ tên, Username, Mã nhân viên, Email, Số điện thoại.
  - Badge màu sắc vai trò và trạng thái trực quan.
  - Danh sách nhãn phòng ban (Tags) gán cho người dùng để phân luồng Chat Real-time.
- **Thao tác quản trị:**
  - Thêm người dùng mới qua Navigation Drawer bên phải.
  - Chỉnh sửa thông tin người dùng.
  - Khóa / Mở khóa tài khoản chỉ với 1 click.
  - Đặt lại mật khẩu (Reset Password).
  - Xóa người dùng (có cơ chế bảo vệ an toàn cho Super Admin).
  - Xuất danh sách người dùng ra định dạng CSV.

### 5.2. Hướng dẫn Thao tác
1. **Truy cập:**
   - Vào menu bên trái -> Chọn **Người Dùng** -> **Danh sách** (hoặc truy cập đường dẫn `/apps/user/list` hoặc `/users`).
2. **Thêm người dùng mới:**
   - Nhấn nút tím **"+ Thêm Người Dùng"** ở góc phải thanh công cụ.
   - Nhập thông tin trong Drawer bên phải: Họ tên, Email, Username, SĐT, Vai trò, Phòng ban, Chức vụ, Nhãn phòng ban (Tags), Trạng thái và Mật khẩu khởi tạo.
   - Nhấn **"Tạo Tài Khoản"**.
3. **Khóa / Mở khóa tài khoản:**
   - Nhấp trực tiếp vào chip trạng thái (ví dụ: `Hoạt động` / `Tạm khóa`) trên bảng hoặc trong menu 3 chấm để chuyển đổi tức thì.
4. **Đặt lại mật khẩu:**
   - Nhấn icon 3 chấm ở cột Thao tác -> Chọn **"Đặt lại mật khẩu"** -> Nhập mật khẩu mới -> Nhấn **"Xác Nhận Đổi"**.
5. **Xuất file:**
   - Nhấn nút **"Xuất CSV"** để tải về máy tính danh sách người dùng đầy đủ.

---

## 6. MODULE LỊCH LÀM VIỆC (CALENDAR) & PHÂN QUYỀN (PERMISSIONS)

### 6.1. Lịch làm việc (Calendar)
- Giao diện lịch biểu đa dạng: Theo tháng, theo tuần, theo ngày, danh sách sự kiện.
- Phân loại lịch: Lịch họp nội bộ, Lịch demo sản phẩm cho khách, Lịch nhắc gia hạn hợp đồng/license.
- Thao tác: Nhấp trực tiếp vào ngày trên lịch để tạo sự kiện mới; kéo thả sự kiện để đổi ngày giờ.

### 6.2. Ma trận Phân quyền (Permissions & Roles)
- Quản lý danh sách vai trò: `SUPER_ADMIN`, `ADMIN`, `LEAD`, `SALE`, `IT`, `CUSTOMER`.
- Phân quyền theo module: Xem (Read), Thêm (Create), Sửa (Update), Xóa (Delete), Phê duyệt (Approve).
- Giao diện ma trận checkbox trực quan: Quản trị viên chỉ cần tích/bỏ tích quyền tương ứng cho từng vai trò và lưu thay đổi.

---

## 7. TỔNG HỢP DANH SÁCH LỆNH / SCRIPT VẬN HÀNH

| Lệnh / File | Mục đích thực hiện | Thao tác thực thi |
| :--- | :--- | :--- |
| **Khởi động Backend** | Chạy máy chủ API Node.js/Express | `cd backend && npm run dev` |
| **Khởi động Frontend** | Chạy giao diện Vue 3 / Vite (Dev) | `cd frontend/typescript-version && npm run dev` |
| **Build Frontend** | Đóng gói sản phẩm cho Production | `cd frontend/typescript-version && npm run build` |
| **`sync-license-customers.js`** | Đồng bộ liên kết giữa kho key và khách hàng CRM | `cd backend && node sync-license-customers.js` |
| **`reset-crm-data.js`** | Xóa sạch và nạp lại dữ liệu CRM mẫu chuẩn | `cd backend && node reset-crm-data.js` |
| **`test-crm-suite.js`** | Chạy kiểm thử tự động toàn bộ API CRM | `cd backend && node test-crm-suite.js` |
| **`test-ip-suite.js`** | Kiểm thử kết nối mạng LAN, IP động & API Suite | `cd backend && node test-ip-suite.js` |

---
*Tài liệu được lưu trữ tại `Docs/huong-dan-chuc-nang-va-thao-tac.md` trong mã nguồn dự án.*
