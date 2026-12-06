# Bảng công việc (Kanban)

## Dùng để làm gì

Bảng kéo-thả theo cột để theo dõi việc: mỗi bảng có nhiều cột, mỗi cột chứa các
thẻ công việc có người phụ trách, hạn hoàn thành, mức ưu tiên, nhãn và checklist.

Dữ liệu mẫu có 6 bảng / 280 thẻ.

> **Đọc mục Giới hạn trước khi dùng.** Phân hệ này có dữ liệu và giao diện nhưng
> **chưa có API riêng** — xem bên dưới.

## Ai dùng được

Theo vai trò trong từng bảng — `kanbanBoards.members[].role`:

| Vai trò | Làm được |
|---|---|
| `OWNER` | Toàn quyền, kể cả xoá bảng |
| `ADMIN` | Quản lý cột, thẻ, thành viên |
| `MEMBER` | Tạo và sửa thẻ |
| `VIEWER` | Chỉ xem |

## Cấu trúc dữ liệu

### Bảng — `kanbanBoards`

| Trường | Ý nghĩa |
|---|---|
| `name` | Tên bảng |
| `description` | Mô tả |
| `members[]` | Thành viên, mỗi người kèm `role` |
| `columns[]` | Các cột |
| `columns[].wipLimit` | Giới hạn số thẻ trong cột |

### Thẻ — `kanbanCards`

| Trường | Ý nghĩa |
|---|---|
| `title` | Tên việc |
| `description` | Mô tả |
| `boardId`, `columnId` | Thuộc bảng nào, cột nào |
| `assignees[]` | Người phụ trách |
| `dueDate` | Hạn hoàn thành |
| `priority` | `LOW` · `MEDIUM` · `HIGH` · `URGENT` |
| `labels[]` | Nhãn |
| `checklist[]` | Việc con |
| `order` | Thứ tự trong cột |

## Thao tác

Trên giao diện `/kanban`: tạo bảng, thêm cột, kéo thẻ giữa các cột, mở thẻ để
sửa chi tiết, gán người, đặt hạn và mức ưu tiên, tích việc con trong checklist.

Thẻ Kanban gắn được vào sự kiện lịch — xem
[09-lich-cong-viec.md](09-lich-cong-viec.md) mục *Liên kết sự kiện với bản ghi
khác*, `relatedType: KANBAN_CARD`.

## API

**Chưa có.** `GET /api/kanban/boards` trả về **404** — không có router nào được
mount ở `/api/kanban`.

Dữ liệu Kanban hiện chỉ đọc được gián tiếp qua hai endpoint của phân hệ khác:

| Endpoint | Trả về gì về Kanban |
|---|---|
| `GET /api/users/:id/profile` | Các thẻ của người đó |
| `GET /api/calendar/related-options` | Danh sách thẻ để gắn vào sự kiện |

Muốn dùng Kanban đầy đủ thì phải viết router `backend/routes/kanban.js` và mount
vào `server.js`. Collection, schema và dữ liệu mẫu đã có sẵn.

## Những gì dữ liệu mẫu cho thấy

Số liệu từ bộ kiểm thử, đáng lưu ý vì cho thấy vấn đề nghiệp vụ thật:

| Chỉ số | Giá trị |
|---|---|
| Cột vượt `wipLimit` | **14** cột |
| Thẻ quá hạn | **122** thẻ, trải trên 36 người |
| Độ lệch khối lượng việc (CV) | 0,84 |
| Hệ số Gini phân bổ việc | 0,45 |

Nghĩa là việc chia rất không đều và quá hạn nhiều — nhưng hệ thống **không cảnh
báo gì cả**.

## Giới hạn hiện tại

- **Không có API.** Đây là giới hạn lớn nhất: phân hệ không gọi được từ bên
  ngoài, không tích hợp được, không kiểm thử tự động được.
- **`wipLimit` chỉ là một con số lưu trong database.** Không có chỗ nào kiểm tra
  nó, nên 14 cột đang vượt giới hạn mà không có cảnh báo hay chặn.
- **Thẻ quá hạn không sinh thông báo.** 122 thẻ quá hạn, không ai được nhắc.
- **Không có lịch sử thay đổi thẻ.** Thẻ bị kéo sang cột khác hay đổi người phụ
  trách thì không lưu vết — khác với phân hệ tài sản, nơi mọi thay đổi vào
  `assetAuditLogs`.
- **Không nối ngược với lịch.** Sự kiện gắn được vào thẻ, nhưng thẻ không biết
  sự kiện nào gắn vào nó.
- **Không có bình luận trên thẻ.**
