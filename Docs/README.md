# Tài liệu hệ thống Đất Việt Số

## Bắt đầu từ đâu

| Bạn muốn | Mở file |
|---|---|
| Cài hệ thống lên một máy | [cai-dat-server.md](cai-dat-server.md) |
| Đăng nhập thử xem hệ thống có gì | [tai-khoan-mau.md](tai-khoan-mau.md) |
| Biết hệ thống có những chức năng gì | [chuc-nang/00-tong-quan.md](chuc-nang/00-tong-quan.md) |
| Hướng dẫn thao tác chi tiết cho IT / HR | [huong-dan-su-dung-quan-ly-tai-san.md](huong-dan-su-dung-quan-ly-tai-san.md) |

## Mô tả chức năng — `chuc-nang/`

Mỗi chức năng một file, cùng một bố cục: *dùng để làm gì → ai dùng được →
thao tác → trạng thái & danh mục → API → giới hạn hiện tại*.

Mục **Giới hạn hiện tại** ghi thẳng những chỗ chưa làm hoặc làm chưa đủ — nên
đọc trước khi hứa gì với khách.

| File | Nội dung |
|---|---|
| [00-tong-quan.md](chuc-nang/00-tong-quan.md) | Bản đồ phân hệ, bản đồ dữ liệu 36 collection |
| [01-dang-nhap-tai-khoan.md](chuc-nang/01-dang-nhap-tai-khoan.md) | Đăng nhập, token, đổi mật khẩu, tài khoản cá nhân |
| [02-nguoi-dung-nhan-su.md](chuc-nang/02-nguoi-dung-nhan-su.md) | Nhân sự, phòng ban, chức vụ, chấm công, nghỉ phép |
| [03-phan-quyen.md](chuc-nang/03-phan-quyen.md) | 15 mã quyền, 3 phạm vi dữ liệu, 5 nhóm quyền mẫu |
| [04-tai-san-thiet-bi.md](chuc-nang/04-tai-san-thiet-bi.md) | Thiết bị vật lý, bàn giao, thu hồi, bảo trì, offboarding |
| [05-ban-quyen-phan-mem.md](chuc-nang/05-ban-quyen-phan-mem.md) | Gói bản quyền, kho key, luồng điều phối cấp key |
| [06-bao-hanh-thiet-bi.md](chuc-nang/06-bao-hanh-thiet-bi.md) | Hạn bảo hành, cảnh báo sắp hết hạn, quy tắc 3 ngày |
| [07-crm.md](chuc-nang/07-crm.md) | Khách hàng, liên hệ, tiềm năng, cơ hội, sản phẩm, hoạt động |
| [08-tro-chuyen.md](chuc-nang/08-tro-chuyen.md) | Chat realtime, 5 loại kênh, ai thấy phòng nào |
| [09-lich-cong-viec.md](chuc-nang/09-lich-cong-viec.md) | Sự kiện, người tham dự, nhắc hẹn, liên kết bản ghi |
| [10-kanban.md](chuc-nang/10-kanban.md) | Bảng công việc — **chưa có API** |
| [11-thong-bao.md](chuc-nang/11-thong-bao.md) | Khay thông báo, cách tính số chưa đọc, nút *Đọc hết* |

## Cài đặt & vận hành

| File | Nội dung |
|---|---|
| [cai-dat-server.md](cai-dat-server.md) | Cài từ đầu, mở firewall, IP tĩnh, tự khởi động lại, bảng tra biến `.env`, các cổng, các lệnh npm |
| [tai-khoan-mau.md](tai-khoan-mau.md) | 65 tài khoản mẫu, cách đăng nhập, tài khoản nên dùng để thử |

## Hướng dẫn sử dụng

| File | Nội dung |
|---|---|
| [huong-dan-su-dung-quan-ly-tai-san.md](huong-dan-su-dung-quan-ly-tai-san.md) | Thao tác từng bước phân hệ tài sản, dành cho IT và HR |

## Tài liệu tham khảo — `tham-khao/`

Đặc tả gốc và tài liệu do khách cung cấp. **Giữ nguyên, không sửa** — dùng để
đối chiếu xem hệ thống đã làm đúng yêu cầu chưa. Nội dung ở đây có thể **không
khớp** với hệ thống hiện tại; cái đang chạy thật thì xem `chuc-nang/`.

| File | Nội dung |
|---|---|
| `tham-khao/dacta_crm.md` | Đặc tả CRM |
| `tham-khao/dacta_chucnang_crm.md` | Đặc tả chức năng CRM |
| `tham-khao/tabCRM.md` | Mô tả các tab CRM |
| `tham-khao/permission.md` | Đặc tả phân quyền |
| `tham-khao/relationship.md` | Quan hệ giữa các bảng |
| `tham-khao/HUONG-DAN-SU-DUNG-VA-TAI-KHOAN-TEST.md` | Bản hướng dẫn đời đầu |
| `tham-khao/20261130.md` | Ghi chú họp / yêu cầu |
| `tham-khao/đặc tả kĩ thuật và triển khai quản lý tài sản số.docx` | Đặc tả tài sản số, bản Word |

## Tài liệu ở ngoài thư mục này

| File | Nội dung |
|---|---|
| [../README.md](../README.md) | Cài nhanh trên máy mới, lệnh hay dùng |
| [../MONGODB.md](../MONGODB.md) | Kiến trúc collection, quy ước dữ liệu, nợ kỹ thuật |
| [../backend/tests/BAO-CAO-KIEM-THU.md](../backend/tests/BAO-CAO-KIEM-THU.md) | Báo cáo kiểm thử: tốc độ, chịu tải, cân bằng việc, các điểm cần lưu ý |
