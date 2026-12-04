# Tài khoản mẫu

Dữ liệu mẫu có **65 tài khoản**: 55 nhân sự nội bộ (`userType: INTERNAL`) và
10 người đại diện khách hàng (`userType: CUSTOMER`).

## Cách đăng nhập

Ô đăng nhập nhận **một trong ba thứ**:

| Nhập được | Ví dụ |
|---|---|
| Email công ty | `admin@datvietso.vn` |
| Tên đăng nhập | `admin` |
| Mã nhân sự | `DVS-001` |

Mật khẩu: **`123456`** cho mọi tài khoản. Hệ thống cũng nhận ngày sinh dạng
`YYYYMMDD` của nhân sự đó.

| Tình huống | Kết quả |
|---|---|
| Không nhập email/mã | **400** — *"Vui lòng nhập Email công ty hoặc Mã nhân sự!"* |
| Không nhập mật khẩu | **400** — *"Vui lòng nhập Mật khẩu!"* |
| Không có tài khoản | **401** |
| Sai mật khẩu | **401** |
| Tài khoản `INACTIVE` | **403** — *"Tài khoản này đang bị khóa hoặc ngưng hoạt động"* |

> **Cảnh báo bảo mật — đọc trước khi đưa cho khách.**
> Mật khẩu `123456` mở được **mọi** tài khoản, bỏ qua hoàn toàn `passwordHash`.
> Mật khẩu so sánh dạng plaintext, không băm. Token `dvs_token_<id>_<timestamp>`
> **không có chữ ký** — sửa chuỗi id trong token là đăng nhập thành người khác.
> Ba điểm này được giữ nguyên để khớp hành vi bản cũ. **Phải sửa trước khi chạy
> thật.** Xem [chuc-nang/01-dang-nhap-tai-khoan.md](chuc-nang/01-dang-nhap-tai-khoan.md).

## Tài khoản nên dùng để thử

Bốn tài khoản này đủ để xem hết hệ thống:

| Mục đích | Đăng nhập | Vai trò | Thấy gì |
|---|---|---|---|
| Xem tất cả | `admin` | `SUPER_ADMIN` | Toàn bộ, kể cả xem mã key thật |
| Nghiệp vụ IT | `duy.tran` | `IT_MEMBER` | Việc cấp key được giao cho mình |
| Nghiệp vụ nhân sự | `lan.hr` | `HR_MANAGER` | Nhân sự, offboarding |
| Góc nhìn khách hàng | `kh.hongphat` | `CUSTOMER` | Chỉ kênh hỗ trợ của mình — **không** thấy gì nội bộ |

Tài khoản `kh.hongphat` là cái quan trọng nhất để kiểm tra cách ly dữ liệu: đăng
nhập bằng nó rồi thử mở trang tài sản, nhân sự, CRM — phải không vào được.

## Tài khoản quản trị & quản lý

| Vai trò | Mã | Đăng nhập | Họ tên | Phòng ban | Chức vụ | Nhãn | Phạm vi dữ liệu |
|---|---|---|---|---|---|---|---|
| `SUPER_ADMIN` | DVS-001 | `admin` | Nguyễn Quản Trị | Ban Giám Đốc | Tổng Giám Đốc | BGD, LEAD | `ALL` |
| `ADMIN` | DVS-101 | `son.mai` | Mai Quốc Sơn | Khối Kỹ Thuật & Công Nghệ | Giám Đốc Công Nghệ | TECH, LEAD | `ALL` |
| `HR_MANAGER` | DVS-004 | `lan.hr` | Phạm Ngọc Lan | Phòng Hành Chính & Nhân Sự | Trưởng Phòng Nhân Sự | HR, LEAD | `ALL` |

## Trưởng phòng — `DEPT_MANAGER` (6 người)

Phạm vi dữ liệu `DEPARTMENT`: chỉ thấy dữ liệu phòng mình.

| Mã | Đăng nhập | Họ tên | Phòng ban | Chức vụ | Nhãn |
|---|---|---|---|---|---|
| DVS-003 | `hoa.sales` | Lê Thị Mai Hoa | Khối Kinh Doanh & CRM | Trưởng Phòng Kinh Doanh | SALES, LEAD |
| DVS-102 | `tri.vo` | Võ Hữu Trí | Khối Kỹ Thuật & Công Nghệ | Trưởng Phòng Kỹ Thuật | TECH, LEAD |
| DVS-119 | `lam.le` | Lê Tiến Lâm | Phòng Kiểm Thử & Chất Lượng | Trưởng Nhóm Kiểm Thử | QA, LEAD |
| DVS-124 | `hoa.do` | Đỗ Thanh Hoa | Khối Kinh Doanh & CRM | Trưởng Phòng Kinh Doanh | SALES, LEAD |
| DVS-137 | `long.ho` | Hồ Quốc Long | Phòng Marketing & Truyền Thông | Trưởng Phòng Marketing | MKT, LEAD |
| DVS-148 | `lam.huynh81` | Huỳnh Xuân Lâm | Phòng Tài Chính & Kế Toán | Giám Đốc Tài Chính | ACC, LEAD |

## Nhân sự IT (7 người)

Đây là nhóm thực hiện nghiệp vụ cấp key bản quyền.

| Vai trò | Mã | Đăng nhập | Họ tên | Phạm vi | Trạng thái |
|---|---|---|---|---|---|
| `IT_LEAD` | DVS-002 | `tuan.dev` | Trần Anh Tuấn | `DEPARTMENT` | ACTIVE |
| `IT_LEAD` | DVS-113 | `dung.dinh` | Đinh Hồng Dung | `DEPARTMENT` | ACTIVE |
| `IT_MEMBER` | DVS-114 | `duy.tran` | Trần Văn Duy | `ASSIGNED` | ACTIVE |
| `IT_MEMBER` | DVS-115 | `son.do` | Đỗ Gia Sơn | `ASSIGNED` | ACTIVE |
| `IT_MEMBER` | DVS-116 | `hien.ta` | Tạ Thu Hiền | `ASSIGNED` | **INACTIVE** |
| `IT_MEMBER` | DVS-117 | `binh.vo` | Võ Quốc Bình | `ASSIGNED` | ACTIVE |
| `IT_MEMBER` | DVS-118 | `tung.huynh` | Huỳnh Tiến Tùng | `ASSIGNED` | ACTIVE |

Email của `tuan.dev` là `tuan.tech@datvietso.vn` — **không** theo quy tắc
`<username>@datvietso.vn` như những người khác. Những người còn lại lấy email
bằng cách ghép `<username>@datvietso.vn`.

Cả 7 người đều ở *Phòng Hạ Tầng & Vận Hành IT*, nhãn `IT`.

> Lưu ý nghiệp vụ: bộ kiểm thử thấy **3 trong 7** người IT chưa nhận việc cấp key
> nào — hệ thống không tự chia đều việc.

## Nhân viên — `EMPLOYEE` (39 người)

Phạm vi dữ liệu `ASSIGNED`: chỉ thấy bản ghi được gán cho mình.

Vài người để thử:

| Mã | Đăng nhập | Họ tên | Phòng ban | Chức vụ |
|---|---|---|---|---|
| DVS-103 | `dung.le` | Lê Anh Dũng | Khối Kỹ Thuật & Công Nghệ | Kỹ Sư Phần Mềm Cao Cấp |
| DVS-104 | `anh.dinh` | Đinh Ngọc Ánh | Khối Kỹ Thuật & Công Nghệ | Kỹ Sư Phần Mềm Cao Cấp |
| DVS-105 | `trang.dang` | Đặng Thị Trang | Khối Kỹ Thuật & Công Nghệ | Kỹ Sư Phần Mềm Cao Cấp |
| DVS-107 | `khanh.do` | Đỗ Anh Khánh | Khối Kỹ Thuật & Công Nghệ | Kỹ Sư Phần Mềm |

Danh sách đủ: mở `/employees` bằng tài khoản `admin`, hoặc
`GET /api/employees`.

## Khách hàng — `CUSTOMER` (10 người)

Không có `employee`, không có mã nhân sự, không có nhãn. Phạm vi `ASSIGNED`.

| Đăng nhập | Email | Người đại diện | Công ty |
|---|---|---|---|
| `kh.hongphat` | kh.hongphat@hongphat.vn | Lý Hữu Long | Hồng Phát |
| `kh.haidang` | kh.haidang@haidang.vn | Trần Thanh Oanh | Hải Đăng |
| `kh.songhong` | kh.songhong@songhong.vn | Hoàng Phương Hoa | Sông Hồng |
| `kh.tanhiepthanh` | kh.tanhiepthanh@tanhiepthanh.vn | Hồ Gia Nghĩa | Tân Hiệp Thành |
| `kh.daiviettien` | kh.daiviettien@daiviettien.vn | Phan Gia Khang | Đại Việt Tiến |
| `kh.vinhquang` | kh.vinhquang@vinhquang.vn | Hồ Hoàng Lâm | Vinh Quang |
| `kh.quangminh` | kh.quangminh@quangminh.vn | Tạ Quốc Bình | Quang Minh |
| `kh.tienphat` | kh.tienphat@tienphat.vn | Mai Hữu Hùng | Tiến Phát |
| `kh.thanhdat` | kh.thanhdat@thanhdat.vn | Bùi Minh Vinh | Thành Đạt |
| `kh.datmoi` | kh.datmoi@datmoi.vn | Đinh Hồng Trang | Đất Mới |

Email khách hàng dùng tên miền riêng của công ty họ, **không** phải
`@datvietso.vn`.

Mỗi khách hàng có một kênh hỗ trợ riêng trong Trò chuyện — tổng 10 kênh
`customer_support`.

## Tài khoản bị khoá — để thử lỗi 403

| Mã | Đăng nhập | Họ tên | Vai trò |
|---|---|---|---|
| DVS-112 | `nhu.ta` | Tạ Bảo Như | `EMPLOYEE` |
| DVS-116 | `hien.ta` | Tạ Thu Hiền | `IT_MEMBER` |

Đăng nhập hai tài khoản này phải nhận **403**, không phải 401.

## Phân bổ nhân sự theo phòng ban

| Phòng ban | Số người |
|---|---|
| Khối Kinh Doanh & CRM | 14 |
| Khối Kỹ Thuật & Công Nghệ | 12 |
| Phòng Hạ Tầng & Vận Hành IT | 7 |
| Phòng Dịch Vụ Khách Hàng | 5 |
| Phòng Kiểm Thử & Chất Lượng | 5 |
| Phòng Marketing & Truyền Thông | 4 |
| Phòng Tài Chính & Kế Toán | 4 |
| Phòng Hành Chính & Nhân Sự | 3 |
| Ban Giám Đốc | 1 |

## Nhãn phòng ban

Nhãn quyết định ai thấy kênh chat phòng ban nào:

`BGD` · `TECH` · `IT` · `SALES` · `MKT` · `QA` · `HR` · `ACC` · `CS` · `LEAD`

`LEAD` là nhãn phụ gắn thêm cho người quản lý, không phải một phòng ban.

## Tạo lại dữ liệu mẫu

```powershell
cd C:\Users\PC\Desktop\datvietso\backend; npm run seed:all
```

```powershell
cd C:\Users\PC\Desktop\datvietso\backend; npm run enrich
```

`seed:all` tạo lại từ đầu (xoá dữ liệu cũ). `enrich` thêm dữ liệu nghiệp vụ
(giao dịch CRM, yêu cầu bản quyền, tin nhắn, sự kiện lịch) lên dữ liệu đã có.

Chi tiết: [cai-dat-server.md](cai-dat-server.md).

## API liên quan

| Method | Endpoint | Việc |
|---|---|---|
| POST | `/api/auth/login` | Đăng nhập |
| GET | `/api/auth/me` | Thông tin người đang đăng nhập |
| POST | `/api/auth/change-password` | Đổi mật khẩu |
| GET | `/api/auth/demo-accounts` | Danh sách tài khoản thử — **tắt khi `DEMO_MODE=true`** |
