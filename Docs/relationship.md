Dùng SVG overlay đồng bộ tọa độ với các node card để vẽ đường nối phân cấp và các mũi tên nét đứt kèm nhãn pill (Kiểm tra đáp ứng, Chịu trách nhiệm hợp đồng công nghệ), hỗ trợ kéo thả/zoom trên canvas.
Thiết kế giao diện màn hình Chi tiết Khách hàng Tổ chức - Tab "Sơ đồ cấu trúc / Ra quyết định (Account Org Chart)" cho nền tảng quản trị doanh nghiệp "ĐẤT VIỆT", ngôn ngữ Tiếng Việt.

1. Khung hệ thống & điều hướng (kết hợp giao diện hiện tại và phân hệ CRM):
- Thanh điều hướng bên trái (Sidebar) giữ phong cách hiện tại (nền trắng, mục đang chọn màu tím nhạt #EDE9FE và chữ/icon tím đậm #6D28D9): có mục "CRM" nằm cùng nhóm với "Trò Chuyện", "Lịch Công Việc", "Quản lý Bảo hành", "Người Dùng", "Phân Quyền" (khi đang ở chi tiết khách hàng CRM, hiển thị thanh icon con dọc sát bên trái gồm: Khách hàng, Cấu trúc [đang chọn], Làm giàu dữ liệu).
- Thanh header trên cùng hiển thị tên tổ chức khách hàng (vd: "Duc Giang Chemicals" hoặc "Công ty Hóa chất Đức Giang"), các tab "ACCOUNT ORG CHART" / "ACTIVITIES", nút bật/tắt "Show chart only", nút "Edit", "Done", "Actions".

2. Bố cục chính chia 2 phần: Cột danh mục bên trái + Bảng sơ đồ (Canvas) bên phải:

A. CỘT BÊN TRÁI (Danh sách quản lý của tổ chức, rộng khoảng 260px):
- Phần "Contacts" (Liên hệ) + nút "Add": danh sách các liên hệ có avatar tròn chữ viết tắt (vd: NP - Nguyễn Phúc Nguyên / Giám đốc; LT - Lâm Thị Bảo Uyên / Trưởng phòng nhân sự; DK - Đặng Kim Hùng / Tổng giám đốc; VD - Vũ Duy Phúc; PN - Phạm Ngọc Sơn), mỗi dòng có icon "+" (thêm vào sơ đồ) và icon định vị/tìm trên sơ đồ, kèm nút "Show more".
- Phần "Vacant positions" (Vị trí đang tuyển / còn trống) + nút "Add": danh sách vị trí như "Kế toán trưởng (Hiring)", "Trưởng ban công nghệ (Hiring)" với icon "+" và icon định vị.
- Phần "Units" (Đơn vị / Phòng ban) + nút "Add": danh sách như "Ban công nghệ", "Ban dự án" với icon "+" và icon định vị.

B. BẢNG SƠ ĐỒ BÊN PHẢI (Org Chart & Decision Canvas):
- Nền bảng trắng sạch sẽ, có đường kẻ phân cấp (đường thẳng đứng/ngang nối các cấp bậc) và mũi tên nét đứt / mũi tên có màu để chỉ mối quan hệ hoặc luồng tác động giữa các node.
- Các thẻ node (Card) trên sơ đồ:
  + Thẻ cá nhân / liên hệ: avatar tròn màu xanh ngọc/xanh dương (vd: "DK" - Đặng Kim Hùng / Tổng giám đốc; "NQ" - Nguyễn Quỳnh Chi / Giám đốc vận hành; "HM" - Hoàng Minh... / Giám sát), bên dưới có badge vai trò như "Người ra quyết định" (viền đỏ/hồng nhạt) hoặc "Người có ảnh hưởng" (viền xanh lá nhạt), và bộ đếm nhánh con ở góc dưới phải (vd: "1 ^", "3 ^").
  + Thẻ vị trí / phòng ban: hiển thị tên như "BAN CÔNG NGHỆ", "BAN DỰ ÁN", "PHÒNG KẾ TOÁN", "Trưởng ban công... (Hiring position)", "PHÒNG MUA HÀNG" kèm mô tả ngắn và bộ đếm nhánh con.
- Các ghi chú dán (Sticky notes) đặt cạnh node liên quan:
  + Thẻ ghi chú vàng nhạt cạnh Tổng giám đốc: "Thường làm việc buổi sáng".
  + Thẻ ghi chú xanh bạc hà nhạt cạnh Giám đốc vận hành: "Quan tâm đến chuyển đổi số".
- Đường mũi tên mối quan hệ đặc biệt (svg):
  + Mũi tên nét đứt màu xanh ngọc nối giữa các node/phòng ban với nhãn pill xanh ngọc "Kiểm tra đáp ứng".
  + Mũi tên nét đứt / đường cong nối tới "PHÒNG MUA HÀNG" và nhãn pill tím đậm "Chịu trách nhiệm hợp đồng công nghệ" ở dưới.
- Thanh điều khiển thu phóng / xem sơ đồ ở góc dưới bảng: nút pan/kéo, nút "-", "100%", "+", nút phóng to toàn màn hình (expand), nút bật/tắt lưới (grid).

Phong cách trực quan, rõ ràng, các đường nối và mũi tên không đè mất chữ trên thẻ, tối ưu cho màn hình desktop 1440px.