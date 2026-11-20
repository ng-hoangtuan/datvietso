1. Phân hệ Quản lý Tài sản (QLTS) & Kho Key / License (Pool Key)
1.1. Chuẩn hóa danh sách vai trò (Actors)
Hệ thống đồng bộ 4 nhóm đối tượng xuyên suốt toàn bộ quy trình nghiệp vụ:

Admin: Quản trị viên cấp cao, nắm toàn quyền điều hành, quản lý kho Key (Pool), xuất Key cho nhân sự kỹ thuật và kế thừa toàn bộ quyền điều phối của IT Lead.
IT Lead: Trưởng nhóm kỹ thuật, chịu trách nhiệm tiếp nhận yêu cầu từ khách hàng, theo dõi tồn kho Pool Key và phân công nhân sự (IT Member) phụ trách từng khách hàng.
IT Member: Nhân viên kỹ thuật trực tiếp tiếp nhận Key từ Admin, thực hiện đăng ký/kích hoạt bản quyền cho khách hàng được giao và đối soát kết quả.
Customer: Khách hàng sử dụng dịch vụ/license, phát sinh yêu cầu cấp mới, gia hạn hoặc thu hồi.
1.2. Luồng nghiệp vụ cấp phát Key tập trung (Mô hình Push)
Hệ thống vận hành theo cơ chế cấp phát tập trung nhằm kiểm soát chặt chẽ kho bản quyền, hỗ trợ song song 2 kịch bản điều phối:
Kịch bản A — Luồng vận hành chuẩn (Có sự điều phối của IT Lead)
Tiếp nhận nhu cầu: Khách hàng phát sinh nhu cầu cấp mới hoặc bổ sung License.
Phân công xử lý: IT Lead tiếp nhận yêu cầu và chỉ định IT Member phụ trách khách hàng đó.
Cấp phát bản quyền: Hệ thống gửi thông báo cho Admin (kèm thông tin khách hàng và IT Member đã nhận việc). Admin kiểm tra Pool Key, chọn Key phù hợp và thực hiện cấp Key xuống cho IT Member đó.
Kích hoạt & Kế toán: IT Member tiến hành đăng ký, cài đặt và kích hoạt Key cho khách hàng, đối soát thông tin khớp với yêu cầu ban đầu và xác nhận hoàn tất trên hệ thống.
Kịch bản B — Luồng thay thế (Admin trực tiếp điều phối)
Khi IT Lead vắng mặt hoặc cần xử lý khẩn cấp, Admin thực hiện thao tác gộp trên cùng một màn hình: vừa chọn IT Member phụ trách khách hàng, vừa chọn Key từ Pool để giao thẳng xuống cho IT Member đăng ký.
1.3. Ràng buộc quyền hạn giữa Admin và IT Lead đối với Pool Key
Quyền của IT Lead: Chỉ có quyền Xem số lượng, chủng loại và tình trạng Key khả dụng trong Pool để nắm khả năng đáp ứng trước khi nhận yêu cầu khách hàng; không có quyền tự xuất Key giao cho IT Member. (Có thể đính kèm ghi chú gợi ý loại Key khi phân công, nhưng quyết định xuất Key thuộc về Admin).
Quyền của Admin: Độc quyền nhập kho Pool Key, xuất Key từ Pool giao cho IT Member và thu hồi Key chưa kích hoạt về lại kho.
1.4. Vòng đời trạng thái của Key trong Pool (License Lifecycle)
Mỗi Key trong Pool phải được quản lý theo vòng đời trạng thái chặt chẽ để tránh cấp trùng hoặc thất thoát:

Available (Khả dụng): Key đang nằm trong kho Pool, sẵn sàng để Admin cấp phát.
Allocated (Đã cấp cho IT Member): Ngay khi Admin chọn Key giao cho một IT Member (gắn với một khách hàng cụ thể), Key lập tức bị khóa khỏi Pool để tránh cấp trùng cho người khác, nhưng chưa tính là đã kích hoạt cho khách.
Active (Đã đăng ký cho khách): IT Member hoàn tất việc kích hoạt cho khách hàng, đối soát khớp yêu cầu và cập nhật trạng thái lên hệ thống.
Returned → Available (Thu hồi về Pool): Nếu khách hàng hủy yêu cầu hoặc Admin cấp nhầm loại Key, Admin có quyền thu hồi Key đang ở trạng thái Allocated từ tay IT Member để trả về lại kho Available.
Expired / Revoked (Hết hạn / Thu hồi bản quyền): Key đã hết thời hạn sử dụng hoặc bị thu hồi từ khách hàng (tùy chính sách từng loại license mà tái sử dụng hoặc khóa vĩnh viễn).
1.5. Xử lý các tình huống biên & Tích hợp liên phân hệ
Chống xung đột khi Admin thay thế IT Lead chia việc (Re-assign): Lưu vết người phân công (assigned_by) ở mỗi lượt giao việc. Nếu IT Lead đã giao Khách A cho IT Member 1, sau đó Admin điều chuyển lại cho IT Member 2, hệ thống tự động chuyển quyền truy cập CRM/Kanban của Khách A sang cho IT Member 2 và gửi thông báo cho cả IT Lead lẫn IT Member 1.
Giới hạn hiển thị trên giao diện IT Member: Mỗi IT Member chỉ nhìn thấy danh sách các Key được Admin cấp đích danh cho mình và gắn với đúng khách hàng họ đang phụ trách, không thấy tổng kho Pool hay Key của thành viên khác.
Luồng Gia hạn (Renew) & Thu hồi (Revoke): IT Member phụ trách khách hàng tạo yêu cầu gia hạn/thu hồi $\rightarrow$ gửi lên Admin phê duyệt và thao tác cập nhật trên Pool Key.
Tích hợp CRM – Kanban – Calendar: Khi phân công khách hàng và cấp Key thành công, hệ thống tự động tạo thẻ công việc trên bảng Kanban nằm trong hồ sơ CRM của khách hàng đó, đồng thời đẩy mốc thời gian triển khai và ngày hết hạn License lên Calendar của IT Member phụ trách.
