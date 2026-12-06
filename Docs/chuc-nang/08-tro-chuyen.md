# Trò chuyện

## Dùng để làm gì

Nhắn tin nội bộ thời gian thực: chat 1-1, nhóm, kênh phòng ban, và kênh hỗ trợ
khách hàng. Gửi được ảnh, video, tệp, vị trí; thả cảm xúc; nhắc tên; ghim phòng.

Chạy trên Socket.IO **dùng chung cổng với API** (mặc định 5000), nên không cần mở
thêm cổng nào.

## Ai dùng được

Mọi người đã đăng nhập. Phòng nào thấy được thì phụ thuộc vai trò và nhãn phòng
ban — xem mục *Ai thấy phòng nào*.

Quản lý nhãn phòng ban cần quyền `chat.manage_tag`.

## Năm loại kênh

`conversations.channelType`:

| Loại | Nghĩa | Dữ liệu mẫu |
|---|---|---|
| `general` | Kênh chung toàn công ty | 1 |
| `department` | Kênh phòng ban, lọc theo nhãn | 9 |
| `customer_support` | Kênh hỗ trợ một khách hàng | 10 |
| `direct` | Chat 1-1 | 66 |
| `group` | Nhóm tự tạo | 8 |

## Ai thấy phòng nào

Đây là phần dễ nhầm nhất, nên ghi rõ:

| Người dùng | Thấy được |
|---|---|
| `SUPER_ADMIN`, `ADMIN` | **Toàn bộ** kênh phòng ban, kênh chung, kênh hỗ trợ khách hàng, cộng các phòng mình là thành viên |
| Vai trò IT (`IT`, `IT_LEAD`, `IT_MEMBER`, hoặc có nhãn `IT`/`TECH`) | Kênh phòng ban có nhãn khớp nhãn của mình, kênh chung, nhóm, chat 1-1 |
| Nhân sự khác | Kênh phòng ban có nhãn khớp nhãn của mình, kênh chung, nhóm, chat 1-1, kênh hỗ trợ khách hàng |
| `CUSTOMER` | **Chỉ** kênh hỗ trợ khách hàng của mình và chat 1-1 — cách ly hoàn toàn khỏi kênh nội bộ |

Hai điểm quan trọng:

**Admin được tự thêm vào kênh phòng ban.** Mỗi lần admin mở danh sách phòng, hệ
thống tự đẩy họ vào `members[]` của mọi kênh `department` và `general` mà họ chưa
có mặt. Cố ý, để admin luôn đọc được.

**Admin thấy kênh hỗ trợ khách hàng mà KHÔNG phải thành viên.** Đây là nguồn của
một lỗi đã sửa: ở những phòng đó không có `members[].lastReadAt` nào để dời, nên
badge chưa đọc không bao giờ giảm được. Xem [11-thong-bao.md](11-thong-bao.md).

**Người ngoài không đọc được chat riêng.** `CUSTOMER` cố đọc phòng riêng của hai
người khác nhận **403**. `SUPER_ADMIN` nhận 200 — đúng chính sách, không phải lỗi.

## Thao tác

### Mở danh sách phòng

`GET /api/chat/conversations?userId=...`. Mỗi phòng trả kèm **snapshot tin nhắn
cuối** nên danh sách không phải truy vấn thêm, và kèm `unreadCount` / `mentionCount`
tính bằng **một** aggregate cho toàn bộ phòng.

### Đọc tin nhắn

`GET /api/chat/messages/:conversationId` — có phân trang, tôn trọng `limit`.

### Chính sách lịch sử tin nhắn

`conversations.historyPolicy`:

| Giá trị | Người mới vào nhóm thấy |
|---|---|
| `ALL` | Toàn bộ tin nhắn từ đầu |
| `FROM_JOINED` | Chỉ tin từ lúc họ vào |

### Gửi tin nhắn

Qua Socket.IO, không qua HTTP. Loại tin — `messages.type`:

| Loại | Nghĩa |
|---|---|
| `text` | Tin thường |
| `media` | Ảnh / video |
| `file` | Tệp đính kèm |
| `location` | Toạ độ GPS |
| `system` | Tin do server sinh (tạo nhóm, thêm/xoá thành viên, đổi vai trò, đổi tên nhóm) — render giữa khung chat, không phải bong bóng của ai |

### Gửi tệp

`POST /api/upload` trước (cần đăng nhập, tối đa 25 MB/tệp), lấy `url` trả về rồi
gửi kèm tin nhắn. URL là **đường dẫn tương đối** (`/uploads/<file>`) nên máy nào
mở trang bằng địa chỉ gì cũng tải được.

Server tính sẵn `attachmentKind` (`image` · `video` · `file` · `link`) để panel
Bộ sưu tập lọc nhanh.

### Xem kho tệp của một phòng

`GET /api/chat/conversations/:id/attachments`.

### Tạo nhóm

`POST /api/chat/groups`. Điều kiện:

| Vi phạm | Mã |
|---|---|
| Nhóm dưới 3 thành viên | **400** |
| Thiếu tên nhóm | **400** |
| Một thành viên thiếu tên | **400** kèm *"Thành viên thứ N thiếu tên"* |

Thành viên trùng bị loại trước khi ghi. Người tạo được gắn vai trò quản trị nhóm.
Tạo nhóm sinh một tin `system`.

### Quản lý nhóm

| Việc | Endpoint |
|---|---|
| Đổi tên nhóm | `PUT /api/chat/groups/:id` |
| Thêm thành viên | `POST /api/chat/groups/:id/members` |
| Đổi vai trò thành viên | `PUT /api/chat/groups/:id/role` |
| Xoá thành viên | `DELETE /api/chat/groups/:id/members/:userId` |
| Tự rời nhóm | `POST /api/chat/groups/:id/leave` |
| Xoá phòng | `DELETE /api/chat/conversations/:id` |
| Đổi cấu hình phòng | `PUT /api/chat/conversations/:id/settings` |

Vai trò trong nhóm — `conversations.members[].role`: `owner` · `admin` · `member`.
Người ngoài nhóm **không** đổi được tên nhóm.

### Ghim phòng

`POST /api/chat/conversations/:id/pin` với `{ pinned: true | false }`. Ghim là
theo từng người, lưu trong `conversations.pinnedBy[]`.

### Đánh dấu đã đọc

| Việc | Cách |
|---|---|
| Một phòng | `POST /api/chat/conversations/:id/read`, hoặc socket `mark_read` |
| Tất cả | `POST /api/chat/conversations/read-all` |

Mốc đã đọc lấy **cái muộn nhất trong ba nguồn**:

| Nguồn | Dùng khi |
|---|---|
| `conversations.members[].lastReadAt` | Phòng mình là thành viên |
| `users.chatReadMarks[<convId>]` | Phòng mình xem được mà không là thành viên |
| `users.chatReadAllAt` | Sau khi bấm *Đọc hết* |

Hai nguồn sau cần có vì tập phòng xem được rộng hơn tập phòng có bản ghi thành
viên. Hệ thống **không** tự thêm người gọi vào `members[]`, vì như vậy là âm thầm
sửa thành phần nhóm và khách hàng trong kênh đó sẽ nhìn thấy.

### Thả cảm xúc

`POST /api/chat/messages/:id/reactions`.

### Chat 1-1 với một người

`POST /api/chat/direct`. Danh bạ: `GET /api/chat/contacts`.

### Mở kênh hỗ trợ cho một khách hàng

`POST /api/chat/customer-support`.

### Nhãn phòng ban

| Việc | Endpoint | Quyền |
|---|---|---|
| Xem danh mục nhãn | `GET /api/chat/tags` | — |
| Thêm nhãn | `POST /api/chat/tags` | `chat.manage_tag` |
| Gắn / gỡ nhãn cho một người | `PUT /api/chat/users/:userId/tags` | `chat.manage_tag` |

Nhãn quyết định ai thấy kênh phòng ban nào. Dữ liệu mẫu có 10 nhãn.
Gỡ nhãn của ai thì socket phát `channel_access_revoked` và họ bị đẩy khỏi kênh
ngay, không cần tải lại trang.

## Sự kiện Socket.IO

Sự kiện client gửi lên:

| Sự kiện | Việc |
|---|---|
| `mark_read` | Đánh dấu đã đọc một phòng |

Sự kiện server phát xuống:

| Sự kiện | Khi nào |
|---|---|
| `receive_message` | Có tin nhắn mới |
| `message_deleted` | Tin bị thu hồi |
| `conversation_read` | Tab/thiết bị khác của mình đã đọc một phòng |
| `all_conversations_read` | Mình vừa bấm *Đọc hết* ở đâu đó |
| `conversation_deleted` | Phòng bị xoá |
| `group_created` | Mình được thêm vào nhóm mới |
| `direct_chat_created` | Có người mở chat 1-1 với mình |
| `mention_notification` | Có người nhắc tên mình |
| `channel_access_revoked` | Mình bị gỡ nhãn, mất quyền vào kênh |
| `user_tags_updated` | Nhãn của mình thay đổi |

Mỗi người được tự động vào room `user_<userId>` khi kết nối, nên thông báo riêng
đến đúng mọi tab của người đó.

## Hiệu năng đã đo

| Chỉ số | Giá trị |
|---|---|
| p95 vòng gửi - nhận | 37,9 ms |
| Thông lượng | 291 tin/giây |
| 25 kết nối mở đồng thời | 114 ms |
| Chống giả danh, chống nghe lén | Đạt |

## Giới hạn hiện tại

- **Thứ tự tin nhắn trong database không luôn khớp thứ tự gửi** khi gửi dồn dập.
  Bộ kiểm thử gửi 12 tin liên tiếp và nhận về thứ tự `0,2,3,1,4,8,10,9,6,7,5,11`.
  Hiển thị sắp theo `createdAt` nên người dùng ít thấy, nhưng đây là điểm cần
  biết nếu làm tính năng phụ thuộc thứ tự chính xác.
- **Tin nhắn thu hồi không xoá bản ghi**, chỉ đặt `deletedAt` và không trả nội
  dung gốc ra API nữa.
- **Không có tìm kiếm trong tin nhắn.**
- **Không có thông báo đẩy ra ngoài app** (email, điện thoại). Ai không mở app
  thì không biết có tin.
- **Không có mã hoá đầu-cuối.** Tin nhắn lưu dạng thô trong database, ai đọc được
  database là đọc được tin.
