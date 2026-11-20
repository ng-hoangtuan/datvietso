3. Phân hệ Chat nội bộ & Phân luồng theo Tag phòng ban
3.1. Kiến trúc phân loại kênh chat
Thay vì gộp chung một phòng chat duy nhất gây nhiễu thông tin, hệ thống chia thành các luồng hội thoại rõ ràng:

Chat chung (General Channel): Hiển thị mặc định cho toàn bộ nhân sự nội bộ trong công ty.
Chat theo phòng ban (Department Channels): Phân luồng tự động dựa trên Tag phòng ban được gắn trên hồ sơ của từng nhân sự. Nhân sự sở hữu Tag nào sẽ tự động nhìn thấy và tham gia được kênh chat của phòng ban có Tag tương ứng.
3.2. Thiết kế quan hệ Nhiều - Nhiều (N-N) giữa Nhân sự và Tag
Một nhân sự có thể kiêm nhiệm hoặc thuộc nhiều nhóm cùng lúc (ví dụ: IT Lead vừa mang tag IT để vào phòng kỹ thuật, vừa mang tag Lead để vào phòng quản lý).
Cơ sở dữ liệu thiết kế quan hệ N-N giữa bảng nhân sự (users) và bảng nhãn phòng ban (tags), cho phép gắn danh sách nhiều Tag trên một tài khoản.
3.3. Xử lý các tình huống nghiệp vụ & Bảo mật thông tin
Đồng bộ quyền khi luân chuyển nhân sự: Khi Admin hoặc quản lý gỡ Tag phòng ban cũ và gắn Tag phòng ban mới, hệ thống tự động thu hồi quyền truy cập kênh chat cũ và mở kênh chat mới theo thời gian thực.
Quy định hiển thị lịch sử tin nhắn: Cần chốt chính sách rõ ràng khi nhân sự mới được thêm Tag vào phòng ban — cho phép đọc toàn bộ lịch sử tin nhắn cũ để nắm bắt ngữ cảnh công việc, hoặc chỉ hiển thị tin nhắn phát sinh kể từ thời điểm được gắn Tag.
Cô lập hoàn toàn tài khoản Customer: Cơ chế Chat chung và Chat theo Tag chỉ áp dụng cho nhân sự nội bộ, tuyệt đối không hiển thị với tài khoản Customer để tránh lộ thông tin nội bộ. Nếu cần kênh trao đổi trực tiếp với khách hàng, hệ thống tách riêng thành Kênh hỗ trợ khách hàng (Customer Support Channel) chỉ gồm đúng Customer đó, IT Member phụ trách, IT Lead và Admin.
