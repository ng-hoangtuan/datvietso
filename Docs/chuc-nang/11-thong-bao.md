# Thông báo & số chưa đọc

## Dùng để làm gì

Khay thông báo ở góc phải header, gộp hai nguồn vào một chỗ:

| Nhóm | Nội dung |
|---|---|
| **Bảo hành** | Thiết bị sắp hết hạn bảo hành + bản quyền phần mềm sắp hết hạn |
| **Trò chuyện** | Tin nhắn chưa đọc theo từng phòng |

Kèm badge số trên sidebar ở các mục Bảo hành, Bản quyền và Trò chuyện.

## Ai dùng được

Mọi người đã đăng nhập. Mỗi người thấy số của riêng mình.

## Thao tác

### Mở khay thông báo

Bấm hình chuông trên header. Khay chia hai nhóm, mỗi nhóm có tiêu đề và nút
**Đọc hết** riêng.

### Bấm vào một thông báo

| Loại | Việc xảy ra |
|---|---|
| Cảnh báo bảo hành | Đánh dấu đã đọc cảnh báo đó, rồi mở trang tương ứng |
| Phòng chat | Đánh dấu đã đọc phòng đó, rồi mở phòng |

### Đọc hết nhóm Bảo hành

`POST /api/assets/warranty/read` với `{ all: true }`. Server lấy **danh sách
cảnh báo đang sống ngay lúc đó** rồi ghi toàn bộ id vào `users.warrantyReadIds`.

### Đọc hết nhóm Trò chuyện

`POST /api/chat/conversations/read-all`. Dời `lastReadAt` của mình ở mọi phòng
mình là thành viên, **và** ghi `users.chatReadAllAt`. Socket phát
`all_conversations_read` nên mọi tab đang mở của người đó về 0 ngay.

### Đánh dấu đọc một cảnh báo bảo hành

`POST /api/assets/warranty/read` với `{ ids: [...] }` hoặc `{ id: ... }`.
Thiếu cả hai thì nhận **400** — *"Cần truyền ids (mảng) hoặc all: true"*.

## Cách tính số chưa đọc

### Bảo hành

Cảnh báo **không phải bản ghi trong database** — chúng được **tính ra** từ ngày
hết hạn mỗi lần gọi API. Vì vậy ban đầu phân hệ này không có khái niệm "đã đọc"
nào cả.

Trạng thái đọc được thêm vào bằng `users.warrantyReadIds` — một mảng id cảnh báo
mà người đó đã xem. `GET /api/assets/warranty/summary` trả về cả hai bộ số:

| Trường | Nghĩa |
|---|---|
| `hardwareCount`, `softwareCount`, `totalWarrantyCount` | Tổng cảnh báo (giữ lại cho code cũ) |
| `unreadHardwareCount`, `unreadSoftwareCount`, `unreadWarrantyCount` | Số chưa đọc — dùng cho badge |

Hệ quả cần biết: cảnh báo được tính từ ngày hết hạn, nên một thiết bị **vào lại
vùng cảnh báo** (ví dụ sửa `startDate`) sẽ sinh id mới và lại hiện chưa đọc.

### Trò chuyện

Mốc đã đọc lấy **cái muộn nhất trong ba nguồn**:

| Nguồn | Dùng khi |
|---|---|
| `conversations.members[].lastReadAt` | Phòng mình là thành viên |
| `users.chatReadMarks[<convId>]` | Phòng mình xem được mà không là thành viên |
| `users.chatReadAllAt` | Sau khi bấm *Đọc hết* |

> **Vì sao cần ba nguồn.** Tập phòng một người *xem được* rộng hơn tập phòng người
> đó *là thành viên*. Admin thấy toàn bộ kênh hỗ trợ khách hàng mà không có bản
> ghi trong `members[]`. Lúc đầu mốc đọc chỉ nằm ở `members[].lastReadAt`, nên ở
> những phòng đó không có gì để dời: `countUnread` nhận `null` và đếm **toàn bộ**
> tin nhắn, `POST /conversations/:id/read` trả **404**, socket `mark_read` không
> ghi được gì. Thực tế: 384 tin chưa đọc của admin đến **hết** từ các kênh đó,
> nên số không bao giờ giảm.
>
> Cách sửa là thêm hai nguồn trên, **không** tự thêm người gọi vào `members[]` —
> vì làm vậy là âm thầm sửa thành phần nhóm và khách hàng trong kênh sẽ thấy
> admin xuất hiện.

Xem thêm [08-tro-chuyen.md](08-tro-chuyen.md) mục *Ai thấy phòng nào*.

## Cách badge được cập nhật

Có **hai đường** đẩy số, cần cả hai:

| Đường | Cơ chế | Dùng cho |
|---|---|---|
| Định kỳ | `setInterval` 45 giây trong `DefaultLayoutWithVerticalNav.vue` gọi lại `fetchAll()` | Cảnh báo bảo hành, đồng bộ lại khi lệch |
| Tức thì | `watch(totalUnread)` trong `useChatStore` đẩy sang `useNotificationCenterStore.syncChatRooms()` | Tin nhắn — đọc xong là giảm ngay |

> **Vì sao cần đường tức thì.** Badge trước đây chỉ đọc ảnh chụp HTTP 45 giây một
> lần và không có gì làm nó mất hiệu lực, nên đọc tin xong vẫn phải chờ tới nửa
> phút — và nếu mốc đọc không ghi được (xem trên) thì chờ mãi cũng không giảm.

Vòng phụ thuộc giữa các store (`useChatStore` → `useNotificationCenterStore` →
`useAuthStore` → `useChatStore`) được cắt bằng `import()` động ngay trong hàm
watch, không import ở đầu file.

Badge trên sidebar nằm ở `NavItems.vue` (các dòng 133, 146, 153, 160).

## API

| Method | Endpoint | Việc |
|---|---|---|
| GET | `/api/assets/warranty/summary` | Tổng hợp cảnh báo + số chưa đọc |
| POST | `/api/assets/warranty/read` | Đánh dấu đọc cảnh báo (`ids` hoặc `all: true`) |
| POST | `/api/chat/conversations/:id/read` | Đọc một phòng |
| POST | `/api/chat/conversations/read-all` | Đọc hết chat |

## Giới hạn hiện tại

- **Chỉ có hai nguồn thông báo.** Không có thông báo cho: yêu cầu cấp bản quyền
  chuyển bước, thẻ Kanban quá hạn, sự kiện lịch sắp diễn ra, tài sản chờ xác
  nhận. Những việc đó phải tự mở trang xem.
- **Không có thông báo ra ngoài app.** Không email, không SMS, không push. Ai
  không mở app thì không biết gì.
- **Không có collection `notifications`.** Thông báo được tính lại mỗi lần gọi,
  nên không có lịch sử thông báo, không xem lại được cái đã đọc từ lâu.
- **Nhịp 45 giây ghi cứng** trong component, chưa đưa ra cấu hình.
- **Cảnh báo bảo hành không realtime.** Hạn vừa chạm ngưỡng thì phải chờ tới lần
  gọi định kỳ kế tiếp mới hiện.
