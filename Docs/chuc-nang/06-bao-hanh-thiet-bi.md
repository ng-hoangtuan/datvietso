# Bảo hành thiết bị

## Dùng để làm gì

Theo dõi hạn bảo hành của thiết bị đã bán hoặc đã mua, để biết món nào sắp hết
hạn mà xử lý trước. Hệ thống **tự tính** ngày hết hạn từ ngày bắt đầu và số tháng
bảo hành, không nhập tay ngày hết hạn.

Đây là phân hệ riêng (`hardwareAssets`), **không phải** tab thiết bị vật lý của
quản lý tài sản. Khác nhau ở mục đích: tài sản vật lý theo dõi *ai đang giữ máy*,
bảo hành theo dõi *máy còn hạn bảo hành đến bao giờ*.

## Ai dùng được

| Thao tác | Vai trò |
|---|---|
| Xem danh sách, xuất Excel | Mọi người đã đăng nhập |
| Thêm bản ghi | Mọi người đã đăng nhập |
| Sửa / xoá **trong 3 ngày** kể từ lúc tạo | Người tạo |
| Sửa / xoá **sau 3 ngày** | `SUPER_ADMIN`, `ADMIN` |

## Thao tác

### Xem danh sách — `/assets/hardware`

`GET /api/assets/hardware`, lọc theo trạng thái và tìm theo tên/mã. Mỗi dòng trả
kèm cờ `canEdit` cho biết dòng đó còn trong hạn sửa 3 ngày hay không, nên giao
diện mờ nút sẵn chứ không để bấm rồi mới báo lỗi.

### Thêm bản ghi

`POST /api/assets/hardware`. Các trường chính:

| Trường | Ý nghĩa |
|---|---|
| `name` | Tên thiết bị |
| `productCode` | Mã sản phẩm |
| `supplier` | Nhà cung cấp |
| `startDate` | Ngày bắt đầu bảo hành |
| `warrantyPeriodMonths` | Số tháng bảo hành |
| `endDate` | **Server tự tính** = `startDate` + `warrantyPeriodMonths` |

Không gửi `endDate` lên — nó được tính lại mỗi khi `startDate` hoặc
`warrantyPeriodMonths` đổi.

### Sửa — và quy tắc 3 ngày

`PUT /api/assets/hardware/:id`.

Bản ghi **tự khoá sau 3 ngày** kể từ lúc tạo. Quá hạn mà không phải admin thì
nhận **403** với thông báo *"Đã quá 3 ngày kể từ khi tạo. Bản ghi đã bị khóa
không thể sửa!"*.

Mục đích: dữ liệu bảo hành là căn cứ đối chiếu với nhà cung cấp, nên không để ai
sửa lùi ngày sau khi đã chốt. Admin vẫn sửa được để xử lý sai sót thật.

### Xoá

`DELETE /api/assets/hardware/:id`. Cùng quy tắc 3 ngày.

### Nhập từ Excel

`POST /api/assets/hardware/import`. Dùng khi tiếp nhận một lô thiết bị.

### Xuất Excel

`GET /api/assets/hardware/export`. Trên giao diện là nút tải file, mở bằng
`window.open` nên không cần xử lý blob.

### Xem cảnh báo sắp hết hạn

`GET /api/assets/hardware/alerts` — những thiết bị có `endDate` trong **30 ngày**
tới hoặc đã quá hạn.

### Khay thông báo trên header

`GET /api/assets/warranty/summary` gộp cảnh báo bảo hành thiết bị **và** bản
quyền phần mềm sắp hết hạn, dùng cho badge ở sidebar và khay thông báo.

Chi tiết cách đánh dấu đã đọc và nút *Đọc hết*: [11-thong-bao.md](11-thong-bao.md).

## Cách tính mức độ cảnh báo

| Tình trạng | Mức | Hiển thị |
|---|---|---|
| Đã quá hạn | `error` | *Đã quá hạn bảo hành N ngày* |
| Còn ≤ 30 ngày | `warning` | *Còn N ngày hết hạn bảo hành* |

Với bản quyền phần mềm, mốc gắt hơn: còn ≤ 7 ngày đã là `error`.

Ngưỡng 30 ngày đang **ghi cứng trong code** (`routes/assets.js`), chưa đưa ra
cấu hình.

## API

| Method | Endpoint | Việc |
|---|---|---|
| GET | `/api/assets/hardware` | Danh sách, kèm cờ `canEdit` |
| POST | `/api/assets/hardware` | Thêm bản ghi |
| PUT | `/api/assets/hardware/:id` | Sửa (quy tắc 3 ngày) |
| DELETE | `/api/assets/hardware/:id` | Xoá (quy tắc 3 ngày) |
| POST | `/api/assets/hardware/import` | Nhập từ Excel |
| GET | `/api/assets/hardware/export` | Xuất Excel |
| GET | `/api/assets/hardware/alerts` | Cảnh báo sắp hết hạn |
| GET | `/api/assets/warranty/summary` | Tổng hợp cho khay thông báo |
| POST | `/api/assets/warranty/read` | Đánh dấu đã đọc cảnh báo |

## Tự động hằng ngày

Cron trong `jobs/assetMonitor.js` chạy **08:00** mỗi ngày quét hạn bảo hành và
hạn bản quyền.

## Giới hạn hiện tại

- **Ngưỡng 30 ngày ghi cứng**, không cấu hình được theo loại thiết bị hay nhà
  cung cấp.
- **Không gửi email hay tin nhắn** khi sắp hết hạn — cảnh báo chỉ hiện trong app,
  ai không mở app thì không biết.
- **Không có hồ sơ yêu cầu bảo hành.** Hệ thống chỉ theo dõi *hạn*, không theo
  dõi *lần gửi bảo hành*: gửi đi ngày nào, nhận về ngày nào, sửa gì. Muốn ghi
  việc đó thì dùng `assetMaintenances` của phân hệ tài sản, nhưng hai bên không
  liên kết với nhau.
- **Không nối với tài sản vật lý.** Một chiếc laptop có thể tồn tại ở cả
  `physicalAssets` và `hardwareAssets` mà hệ thống không biết đó là cùng một máy.
- **Quy tắc 3 ngày tính từ `createdAt`**, nên nhập một lô cũ vào hệ thống thì cả
  lô vẫn có 3 ngày để sửa kể từ lúc nhập, không phải từ ngày mua.
