# Lịch công việc

## Dùng để làm gì

Lịch dùng chung: họp, việc cần làm, mốc bảo trì thiết bị, hạn bản quyền. Mỗi sự
kiện có thể gắn người tham dự, nhắc hẹn, và **liên kết tới một bản ghi khác**
trong hệ thống (thẻ Kanban, cơ hội CRM, khách hàng, lịch bảo trì, bản quyền).

Dữ liệu mẫu có 260 sự kiện trên 9 danh mục.

## Ai dùng được

Mọi người đã đăng nhập. Người tạo sửa và xoá được sự kiện của mình.

## Thao tác

### Xem lịch — `/calendar`

`GET /api/calendar/events`. Lọc theo danh mục bằng cách bật/tắt checkbox ở panel
bên trái; xem theo tháng / tuần / ngày / danh sách.

### Tạo sự kiện

`POST /api/calendar/events`. Các trường:

| Trường | Ý nghĩa |
|---|---|
| `title` | Tên sự kiện |
| `start`, `end` | Thời gian bắt đầu / kết thúc |
| `allDay` | Sự kiện cả ngày |
| `categoryId` | Danh mục, lấy từ `GET /api/calendar/categories` |
| `location` | Địa điểm |
| `description` | Mô tả |
| `attendees[]` | Người tham dự |
| `reminders[]` | Nhắc hẹn |
| `recurrenceRule` | Lặp lại |
| `relatedType`, `relatedId` | Liên kết tới bản ghi khác |

### Sửa / xoá sự kiện

`PUT /api/calendar/events/:id` · `DELETE /api/calendar/events/:id`.

### Chọn người tham dự

`GET /api/calendar/attendees` trả danh sách nhân sự để chọn.

Trạng thái trả lời của từng người — `attendees[].status`:

| Giá trị | Nghĩa |
|---|---|
| `PENDING` | Chưa trả lời |
| `ACCEPTED` | Nhận tham dự |
| `DECLINED` | Từ chối |
| `TENTATIVE` | Chưa chắc |

### Lặp lại

`recurrenceRule`: `NONE` · `DAILY` · `WEEKLY` · `MONTHLY` · `YEARLY`.

### Nhắc hẹn

`reminders[]`, mỗi phần tử có:

| Trường | Giá trị |
|---|---|
| `channel` | `IN_APP` · `EMAIL` · `CHAT` |
| `minutesBefore` | Nhắc trước bao nhiêu phút |
| `status` | `PENDING` · `SENT` · `FAILED` |

### Liên kết sự kiện với bản ghi khác

`GET /api/calendar/related-options` trả về các bản ghi có thể gắn, theo
`relatedType`:

| Giá trị | Gắn với |
|---|---|
| `NONE` | Không gắn |
| `KANBAN_CARD` | Một thẻ công việc |
| `CRM_DEAL` | Một cơ hội bán hàng |
| `CRM_CUSTOMER` | Một khách hàng |
| `ASSET_MAINTENANCE` | Một lần bảo trì thiết bị |
| `LICENSE` | Một bản quyền |

Dùng để mở sự kiện rồi nhảy thẳng sang bản ghi gốc.

### Quản lý danh mục

| Việc | Endpoint |
|---|---|
| Xem danh mục | `GET /api/calendar/categories` |
| Thêm danh mục | `POST /api/calendar/categories` |

Mỗi danh mục có tên và màu; màu dùng để tô sự kiện trên lịch.

## API

| Method | Endpoint | Việc |
|---|---|---|
| GET | `/api/calendar/categories` | Danh mục |
| POST | `/api/calendar/categories` | Thêm danh mục |
| GET | `/api/calendar/attendees` | Danh sách người để chọn |
| GET | `/api/calendar/related-options` | Bản ghi có thể liên kết |
| GET | `/api/calendar/events` | Danh sách sự kiện |
| POST | `/api/calendar/events` | Tạo sự kiện |
| PUT | `/api/calendar/events/:id` | Sửa sự kiện |
| DELETE | `/api/calendar/events/:id` | Xoá sự kiện |

## Giới hạn hiện tại

- **`GET /api/calendar/events` không phân trang.** Với 260 sự kiện, mỗi lần gọi
  trả về khoảng **374 KB**. Thêm vài nghìn sự kiện nữa là trang lịch sẽ chậm rõ.
  Cần thêm tham số khoảng thời gian (`from` / `to`) trước khi dữ liệu lớn.
- **Nhắc hẹn chưa được gửi thật.** `reminders[].status` có đủ ba trạng thái nhưng
  không có job nào quét và gửi, nên mọi nhắc hẹn nằm mãi ở `PENDING`. Không có
  email, không có tin chat, không có thông báo trong app.
- **Lặp lại chưa sinh thực thể con.** `recurrenceRule` được lưu nhưng hệ thống
  không tạo các lần xuất hiện tiếp theo, nên sự kiện `WEEKLY` chỉ hiện đúng một
  lần ở ngày gốc.
- **Người tham dự không được thông báo.** Thêm ai vào sự kiện thì họ không nhận
  gì cả, và không có chỗ nào để họ bấm nhận/từ chối, nên `status` thực tế luôn là
  `PENDING`.
- **Không chặn trùng lịch.** Hai sự kiện cùng giờ cùng người vẫn tạo được.
- **Không nối với Kanban hai chiều.** Gắn sự kiện vào thẻ Kanban được, nhưng mở
  thẻ Kanban không thấy sự kiện nào gắn vào nó.
