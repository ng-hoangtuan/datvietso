# Báo cáo làm giàu dữ liệu & kiểm thử hệ thống DatVietSo

| | |
|---|---|
| Ngày chạy | 2026-12-04 |
| Nhánh | `test/ip` |
| Máy chủ | `http://localhost:5000` |
| Cơ sở dữ liệu | MongoDB 7, replica set `rs0` (1 node, Docker) |
| Dữ liệu | **12.812 bản ghi / 36 collection** |
| Phép kiểm thử | **614** — 595 đạt / **0 lỗi** / 19 lưu ý |
| Tỷ lệ đạt | **100 %** |
| Thời gian chạy | 59,5 giây |
| Lần kiểm thử đầu | 594 phép — 564 đạt / 8 lỗi / 22 lưu ý (98,6 %) |
| Đợt sửa gần nhất | 3 việc theo phản hồi người dùng — xem mục 0b |

---

## 0. Bản sửa sau kiểm thử

Lần kiểm thử đầu tìm ra 8 lỗi. **Cả 8 đã xử lý xong**: 7 lỗi sửa trong mã nguồn,
1 lỗi hoá ra là lỗi của chính bộ kiểm thử. Lần chạy hiện tại **0 lỗi**.

Sửa theo hai đợt: đợt một là nhóm bảo mật và toàn vẹn dữ liệu (L1–L4, L7), đợt
hai là ba lỗi còn lại (L5, L6, L8).

| Lỗi | Trạng thái | Đã làm | Kiểm chứng lại |
|---|---|---|---|
| **L1** Một key xuất được cho nhiều khách cùng lúc | ✅ đã sửa | Đưa điều kiện trạng thái vào **filter** của `updateOne` + kiểm `matchedCount`, ở cả hai đường xuất key | 5 lệnh đồng thời → **1 × 200 + 4 × 409**, 0 lỗi 500 (bộ 07.4 đạt) |
| **L2** CRM ẩn danh được quyền SUPER_ADMIN | ✅ đã sửa | Bỏ nhánh rơi về SUPER_ADMIN trong `routes/crm.js` và `routes/calendar.js` | 5 endpoint CRM + lịch đều trả **401** khi ẩn danh (bộ 04 sạch lỗi) |
| **L3** 9 endpoint nhạy cảm không đòi đăng nhập | ✅ đã sửa | Thêm `requireActor` vào `middleware/auth.js`, gắn cho 5 router trong `server.js`; bịt 3 chỗ frontend gọi trần | 14/14 endpoint trả **401** khi ẩn danh (bộ 02.6 đạt) |
| **L4** Đọc được tin nhắn riêng của hai người khác | ⚠️ **không phải lỗi hệ thống** | Sửa bộ kiểm thử — giải thích bên dưới | Người ngoài thật (CUSTOMER) nhận **403**; SUPER_ADMIN nhận 200 theo đúng chính sách |
| **L7** `customerId` rác trả 500 | ✅ đã sửa | Dùng `AssetError` để route trả đúng 400 / 404 | Bộ 03 sạch lỗi |
| **L5** Xoay vòng phân bổ đầu mối đứng tại chỗ | ✅ đã sửa | Tăng `lastIndex` ngay trong bộ nhớ, ghi database một lần ở cuối bằng `$inc` theo số lượt | Quy tắc trọng số 3/2/1 chia **9:6:3** đúng tỷ lệ; số người nhận việc mỗi quy tắc từ 1 lên 2–3 (bộ 08.1 đạt) |
| **L6** `PATCH status` ngoài enum trả 500 | ✅ đã sửa | Kiểm giá trị thuộc `ACTIVE/INACTIVE/SUSPENDED` trước khi ghi; thêm kiểm `matchedCount` | `SIEU_NHAN` → **400**, id không tồn tại → **404**, `INACTIVE` → 200 |
| **L8** Thành viên nhóm thiếu tên trả 500 | ✅ đã sửa | Kiểm `members[].name` và `createdBy.name`, trả 400 kèm vị trí phần tử sai | "Thành viên thứ 2 thiếu tên" → **400**; đủ tên → 201 |

### L4 là lỗi của bộ kiểm thử, không phải của hệ thống

`routes/chat.js:375` **đã có** chốt thành viên:

```js
if (!me && !isSysAdmin && conv.channelType !== 'general') {
  return res.status(403).json({ error: 'Bạn không phải thành viên của cuộc trò chuyện này!' });
}
```

Phép kiểm thử chọn "người ngoài" bằng truy vấn *người ACTIVE đầu tiên không
thuộc phòng* — và người đó đúng là tài khoản **SUPER_ADMIN** (Nguyễn Quản Trị,
bản ghi đầu theo thứ tự tự nhiên của collection). Quản trị đọc được mọi phòng là
**chính sách có chủ ý** (`isSysAdmin`, dòng 365), nên phép kiểm thử báo lỗi oan.

Kiểm chứng trực tiếp trên đúng cuộc trò chuyện riêng đó:

| Người gọi | Vai trò | Kết quả |
|---|---|---|
| Lý Hữu Long (Hồng Phát) | CUSTOMER | **HTTP 403** |
| Nguyễn Quản Trị | SUPER_ADMIN | HTTP 200, 25 tin |

Đã sửa bộ kiểm thử: loại `SUPER_ADMIN` / `ADMIN` khỏi truy vấn chọn người ngoài,
và thêm một phép kiểm thử ghi nhận mặt còn lại của chính sách (quản trị **có**
quyền đọc), để lần sau ai siết quyền sẽ thấy ngay mình vừa đổi chính sách gì.

### L5 — xoay vòng phân bổ đầu mối, trước và sau

Đây là lỗi duy nhất làm **sai cách chia việc**, nên đáng xem số liệu đối chiếu.
Mỗi quy tắc khai sẵn thành viên kèm trọng số; cột "chia cụ thể" là một lượt chạy
trên cùng 146 đầu mối.

| Quy tắc | Trọng số | Trước — số người nhận | Sau — số người nhận |
|---|---|---|---|
| Miền Nam — TP.HCM | 3/2/1 | **1** — Hoa: 18 | **3** — Hoa: 9, Hoa: 6, Vinh: 3 |
| Miền Bắc — Hà Nội | 2/2 | **1** — Vinh: 12 | **2** — Vinh: 6, Nam: 6 |
| Miền Trung — Đà Nẵng | 1/1 | **1** — Hùng: 22 | **2** — Hùng: 11, Bình: 11 |
| Doanh nghiệp trên 500 nhân sự | 1/1 | **1** — Hoa: 26 | **2** — Hoa: 12, Nam: 11 |
| Tiếp cận cấp Giám đốc | 2/1 | 2 — Hoa: 33, Hoa: 15 | 2 — Hoa: 25, Hoa: 19 |

Quy tắc đầu chia **9 : 6 : 3** — đúng tỷ lệ 3 : 2 : 1 đã khai.

Thêm hai cải thiện đi kèm, không phải mục tiêu ban đầu:

| | Trước | Sau |
|---|---|---|
| Thời gian một lượt phân bổ 146 đầu mối | 1.911 ms (13,1 ms/đầu mối) | **1.003 ms** (6,9 ms/đầu mối) |
| Số người cùng nhận việc | 7 | **9** |
| CV / Gini | 0,67 / 0,34 | **0,64 / 0,30** |

Nhanh gấp đôi vì ghi database một lần cho mỗi quy tắc (khoảng 5 lệnh) thay vì
`$inc` sau từng đầu mối (146 lệnh).

Mức lệch vẫn vượt ngưỡng (lưu ý #13) nhưng giờ là **do cấu hình trọng số**, không
phải do thuật toán: một nhân sự xuất hiện trong 3 quy tắc với trọng số cao. Đó là
việc của người cấu hình quy tắc, không phải của mã nguồn.

### Các file đã đổi

| File | Thay đổi |
|---|---|
| `services/poolLicense.js` | `availableKeyFilter()` + `keyTakenError()`; chốt nguyên tử ở `allocateKeyToRequest` và `directDispatch`; `AssetError` cho `createLicenseRequest` |
| `middleware/auth.js` | thêm `actorIdFromRequest()` và `requireActor()` |
| `server.js` | gắn `actorGuard` cho `/api/assets`, `/api/assignments`, `/api/employees`, `/api/chat`, `/api/users` |
| `routes/crm.js` | bỏ nhánh rơi về SUPER_ADMIN |
| `routes/calendar.js` | bỏ nhánh rơi về admin, nhận thêm `x-user-id` / `actorId` / `userId` |
| `stores/useChatStore.ts` | chèn `authHeader()` tại hàm `request()` dùng chung |
| `EmployeeAssetLookup.vue`, `HandoverDrawer.vue` | gửi `authHeader()` khi gọi `/api/chat/contacts` |
| `routes/crm.js` | xoay vòng `lastIndex` trong bộ nhớ, ghi database một lần ở cuối (L5) |
| `routes/users.js` | kiểm enum `status` + `matchedCount` cho `PATCH /:id/status` (L6) |
| `routes/chat.js` | kiểm `members[].name` và `createdBy.name` khi tạo nhóm (L8) |
| `tests/05-api-chat-calendar.js` | sửa cách chọn người ngoài; cập nhật kỳ vọng mã lỗi khi ẩn danh |
| `scripts/enrich/assets.js` | 3 tài sản kho key mới; cấp key từ hàng đợi key trống; đồng bộ `keyPool[].status` theo trạng thái yêu cầu (V3) |
| `routes/assets.js` | tách `buildWarrantyAlerts()`; `GET /warranty/summary` trả thêm `isRead` + số chưa đọc; thêm `POST /warranty/read` (V1, V2) |
| `routes/chat.js` | tách `resolveVisibility()`; mốc đã đọc lấy cái muộn nhất của 3 nguồn; thêm `POST /conversations/read-all`; `/:id/read` xử lý được phòng xem được mà không là thành viên (V1, V2) |
| `server.js` | socket `mark_read` ghi `users.chatReadMarks` khi người gọi không có bản ghi thành viên (V1) |
| `stores/useNotificationCenterStore.ts` | badge đếm theo số CHƯA đọc; `syncChatRooms`, `markWarrantyRead`, `markAllWarrantyRead`, `markAllChatRead`; mọi lệnh gọi kèm `authHeader()` (V1, V2) |
| `stores/useChatStore.ts` | `watch(totalUnread)` đẩy sang trung tâm thông báo; nghe socket `all_conversations_read` (V1) |
| `DefaultLayoutWithVerticalNav.vue` | 2 nút "Đọc hết"; bấm một thông báo bảo hành là đánh dấu đã đọc (V1, V2) |

> Số ở mục 6–9 (tốc độ, tải đồng thời, cân bằng việc, thời gian thực) là của
> **lần chạy đầu**. Đã chạy lại sau khi sửa: bộ 06 và 07 vẫn **0 lỗi**, độ trễ
> không xấu đi — thêm một lượt tra `users` cho mỗi request không nhận ra được
> trên nền nhiễu; p95 của báo cáo phân tích CRM ở mức 100 đồng thời còn 3.237 ms.

---

## 0b. Ba việc sửa theo phản hồi người dùng

Sau khi dùng thử, người dùng báo ba việc. Cả ba đã xử lý xong và có phép kiểm
thử đi kèm (bộ 03 và bộ 05, tổng số phép kiểm thử tăng 596 → 614).

| | Người dùng báo | Nguyên nhân thật | Đã làm |
|---|---|---|---|
| **V1** | Đọc tin nhắn rồi mà số chưa đọc ở tab Trò chuyện và ở thông báo header không giảm; bảo hành cũng vậy | Hai việc khác nhau — xem hai mục dưới | Trò chuyện: mốc đã đọc có thêm hai nguồn + badge tự trừ tại chỗ. Bảo hành: thêm hẳn khái niệm "đã đọc" |
| **V2** | Thiếu nút "đọc hết" cho bảo hành và trò chuyện | — | `POST /api/assets/warranty/read {all:true}` và `POST /api/chat/conversations/read-all`, hai nút trong khay thông báo |
| **V3** | Bấm "xem mã key" ở quản lý bảo hành báo không có key trong pool | Lỗi của chính script làm giàu dữ liệu: 90/94 yêu cầu bản quyền trỏ tới `keyId` không tồn tại | Sửa script, nạp lại — 90/90 yêu cầu tra được key thật |

### V1 — trò chuyện: con số không giảm vì hai lý do chồng nhau

**Lý do 1 — badge và dữ liệu thật là hai nguồn khác nhau.** Badge đọc từ
`useNotificationCenterStore`, vốn chỉ là ảnh chụp HTTP mỗi 45 giây và không có
gì làm nó mất hiệu lực khi người dùng mở một phòng. `useChatStore` giữ một số
`totalUnread` sống nhưng không ai dùng tới. Đã nối hai bên: `watch(totalUnread)`
trong `useChatStore` đẩy thẳng sang trung tâm thông báo, nên badge rơi ngay lúc
mở phòng thay vì chờ hết nhịp 45 giây.

**Lý do 2 — và đây mới là phần nặng.** Mốc đã đọc trước đây chỉ nằm ở
`conversations.members[].lastReadAt`. Nhưng tập phòng một người **xem được**
rộng hơn tập phòng họ **có tên trong `members[]`**: quản trị viên xem được cả 10
kênh hỗ trợ khách hàng mà không phải thành viên kênh nào. Ở những phòng đó không
có `lastReadAt` nào để dời, nên:

- `countUnread` nhận `lastReadAt = null` → đếm **toàn bộ** tin nhắn là chưa đọc;
- `POST /conversations/:id/read` trả **404** ("bạn không phải thành viên");
- socket `mark_read` lặng lẽ không ghi gì.

Đo trên tài khoản quản trị: **384/384 tin chưa đọc đều đến từ các kênh hỗ trợ
khách hàng** — tức là con số đó chưa bao giờ có cách nào giảm.

Nay mốc đã đọc lấy **cái muộn nhất trong ba nguồn**:

| Nguồn | Dùng khi |
|---|---|
| `conversations.members[].lastReadAt` | phòng mình là thành viên (giữ nguyên như cũ) |
| `users.chatReadMarks[<convId>]` | phòng mình xem được mà không là thành viên |
| `users.chatReadAllAt` | nút "Đọc hết" |

Không tự thêm người gọi vào `members[]`, vì như vậy là âm thầm sửa thành phần
nhóm — một việc người dùng không yêu cầu và khách hàng ở kênh đó sẽ nhìn thấy.

Kiểm chứng: quản trị viên đọc một kênh hỗ trợ khách hàng → **200** (trước là
404), tổng chưa đọc **384 → 345**, đúng 39 tin của phòng đó, và giữ nguyên sau
khi tải lại trang.

### V1 — bảo hành: trước đây không hề có khái niệm "đã đọc"

`GET /api/assets/warranty/summary` **tính ra** cảnh báo từ ngày hết hạn chứ
không đọc bản ghi thông báo nào. Không có trạng thái nào để đánh dấu, nên badge
bảo hành **về nguyên tắc không bao giờ giảm được** — không phải lỗi hiển thị.

Đã thêm trạng thái đã đọc lưu ở `users.warrantyReadIds`:

- `GET /warranty/summary` trả thêm `isRead` cho từng cảnh báo và
  `unreadHardwareCount` / `unreadSoftwareCount` / `unreadWarrantyCount`.
  Ba trường `hardwareCount` / `softwareCount` / `totalWarrantyCount` giữ nguyên.
- `POST /warranty/read` nhận `{ ids: [...] }` hoặc `{ all: true }`.
- Nhánh `all` **ghi thay** cả mảng thay vì cộng thêm, nên nó dọn luôn id của
  cảnh báo đã hết hiệu lực — mảng không phình to theo thời gian.
- Badge đếm theo số **chưa đọc**; đã đọc rồi thì cảnh báo vẫn còn trong danh
  sách bên trang Tài sản, chỉ không kêu nữa.

Kiểm chứng: 67 cảnh báo → đọc 1 còn 66 → "Đọc hết" còn 0, giữ nguyên sau khi
tải lại; `warrantyReadIds` đúng 67 phần tử.

### V2 — hai nút "Đọc hết"

Nằm trong khay thông báo trên header, ngay dưới hàng lọc: **Đọc hết bảo hành**
và **Đọc hết trò chuyện**, tự mờ đi khi nhóm đó không còn gì chưa đọc. Bấm vào
một dòng cảnh báo bảo hành cũng là đánh dấu đã đọc dòng đó.

Hai lệnh đều trừ badge ngay tại chỗ rồi mới gọi API; nếu API lỗi thì lần
`fetchAll()` kế tiếp dựng lại đúng số thật. Cả hai phát socket về
`user_<id>` để tab khác của cùng người dùng cũng tắt badge theo.

### V3 — kho key trống là lỗi của script làm giàu dữ liệu

Đúng như người dùng đoán. Script `scripts/enrich/assets.js` sinh yêu cầu bản
quyền với `allocatedKeyId` trỏ tới key **không tồn tại trong `keyPool`** của tài
sản tương ứng, nên `revealRequestKey` tra không ra và báo "không có key trong
pool". **90/94 yêu cầu** rơi vào tình trạng này.

Nguyên nhân phụ: một spec dùng `cycle: 'annual'` trong khi enum của
`db/schema.js` là `'yearly'`, nên bản ghi bị validator chặn — tài sản kho key
chỉ vào được 4 thay vì 5.

Đã sửa: thêm 3 tài sản kho key (Office LTSC 2021 — 45 ghế, Windows Server 2022 —
25 ghế, AutoCAD LT 2024 — 20 ghế), cấp key từ một hàng đợi key trống dùng chung
nên không key nào cấp cho hai yêu cầu, và đồng bộ `keyPool[].status` theo trạng
thái yêu cầu sau khi gán xong.

Kiểm chứng sau khi nạp lại: **5 tài sản kho key / 160 key**, **90/90** yêu cầu
tra được key thật, **0** key bị dùng chung, **90/90** chuỗi che đúng định dạng,
**0** key đã cấp mà không có khách hàng. Thử trực tiếp 5 yêu cầu: đều trả key
thật; yêu cầu chưa cấp key → **409**; người không có quyền → **403**.

---

## 1. Kết luận ngắn

Dữ liệu đã đủ dày cho mọi phân hệ (nhân sự, tài sản, bản quyền, CRM, chat, lịch, Kanban) và mọi truy vấn nóng đều đi qua index — **không còn truy vấn nào quét cả collection**.

Về **tốc độ**: hệ thống nhanh ở mức một người dùng — cả 29 endpoint đo được đều có p95 dưới 64 ms, 23/29 dưới 30 ms. Ghi có transaction (bàn giao thiết bị) chỉ chậm hơn ghi thường ~1,5 lần.

Về **chịu tải**: không một request nào lỗi ở bất kỳ mức đồng thời nào (1 → 100). Nhưng hai endpoint trả cả bảng dữ liệu không phân trang (`/api/crm/deals`, `/api/crm/reports/analytics`) dồn hết vào một luồng Node và đẩy p95 lên 2,4 s và 4,2 s ở mức 100 đồng thời.

Về **cân bằng việc**: thương vụ, tài sản và bản quyền chia khá đều (Gini 0,11–0,21). Hai chỗ lệch thật: **thuật toán xoay vòng phân bổ đầu mối không hoạt động trong cùng một lượt chạy** (lỗi #8) và Kanban lệch 29 lần giữa người nhiều nhất và người ít nhất, không có chốt WIP nào chặn.

Về **thời gian thực**: Socket.IO rất tốt — p95 vòng tròn gửi-nhận 37,9 ms, 291 tin/giây, 25 kết nối mở trong 114 ms, chống giả danh và chống nghe lén đều chặt.

**8 lỗi** tìm được ở lần chạy đầu chia làm 3 nhóm:
- **2 lỗi bảo mật** — đọc được dữ liệu mà không cần đăng nhập (CRM ẩn danh có quyền SUPER_ADMIN; 9 endpoint không đòi đăng nhập).
- **1 lỗi tranh chấp dữ liệu** — một key bản quyền xuất được cho 5 khách cùng lúc.
- **4 lỗi chất lượng** — 3 chỗ trả HTTP 500 thay vì 400, và thuật toán xoay vòng phân bổ đầu mối đứng tại chỗ.
- **1 báo động giả** — "đọc tin nhắn riêng của hai người khác"; hệ thống chặn đúng, lỗi ở bộ kiểm thử.

**Cả 8 đã xử lý xong** — 7 sửa trong mã nguồn, 1 sửa ở bộ kiểm thử. Lần chạy hiện tại **0 lỗi**. Mục 0 ghi từng bản sửa kèm cách kiểm chứng lại; mục 4 giữ nguyên mô tả gốc kèm vị trí `file:dòng` và trạng thái.

---

## 2. Làm giàu dữ liệu

### 2.1 Quy trình

`scripts/seed_enrich.js` chạy 6 bước, mỗi bước là một module riêng trong `scripts/enrich/`:

| Bước | Module | Sinh ra |
|---|---|---|
| 1 | `hr.js` | 65 người dùng, 9 phòng ban, 19 vị trí, 5 vai trò, 23 bộ quyền cá nhân, 2.781 bản ghi chuyên cần, 160 đơn nghỉ phép |
| 2 | `assets.js` | 200 thiết bị vật lý, 25 tài sản số + kho key mã hoá, 120 phần cứng bảo hành, 656 phiếu bàn giao, 140 yêu cầu bản quyền, 120 lượt bảo trì, 961 nhật ký kiểm toán |
| 3 | `crm.js` | 320 đầu mối, 90 khách hàng, 323 người liên hệ, 210 thương vụ, 1.397 hoạt động, 325 bình luận, 22 sản phẩm + 132 đào tạo + 79 phản hồi, 6 quy tắc phân bổ, 8 báo cáo đã lưu, 3 pipeline |
| 4 | `chat.js` | 94 cuộc trò chuyện (riêng / nhóm / hỗ trợ khách hàng), 3.635 tin nhắn, 10 nhãn phòng ban |
| 5 | `work.js` | 6 bảng Kanban / 280 thẻ việc, 260 sự kiện lịch, 9 danh mục lịch |
| 6 | `indexes.js` | **31 index nghiệp vụ** cho 14 collection không khai báo trong `db/schema.js` |

Toàn bộ dùng PRNG có hạt giống (mulberry32) nên **chạy lại cho ra đúng bộ dữ liệu cũ**. Mọi collection đi qua `$jsonSchema` validator ở mức `strict` — lần chạy cuối **0 bản ghi bị validator từ chối**.

### 2.2 Những gì đã sửa trong lúc làm giàu

| Vấn đề | Nguyên nhân | Đã làm |
|---|---|---|
| 14 collection không có index nào ngoài `_id` → mọi truy vấn là COLLSCAN | `db/schema.js` chỉ khai báo index cho collection gốc, các collection `crm*` phụ và `hardwareAssets` thêm sau không được khai báo | Thêm `scripts/enrich/indexes.js` — 31 index, chạy **sau** khi dữ liệu vào để `createIndex` báo ngay nếu khoá unique trùng |
| Bình luận thương vụ trong seed không hiện trên giao diện | Seed ghi `content/userName/avatar`, route đọc `body/authorName/authorAvatar` | Sửa seed + di trú 325 bản ghi đang có |
| 1 tài khoản mẫu mở được bằng **mọi** mật khẩu | `passwordHash` còn giữ chuỗi mẫu `$2a$10$abcdef…` không phải hash thật | `hr.js` đặt lại thành `123456` như các tài khoản khác |

### 2.3 Chạy lại

```powershell
npm run enrich
```

```powershell
npm run enrich:big
```

(`enrich:big` = `--scale=3`, dữ liệu gấp ba cho thử tải.)

---

## 3. Bộ kiểm thử

### 3.1 Cấu trúc

9 bộ, 594 phép kiểm thử, dùng chung một kết nối MongoDB và một HTTP agent keepAlive (maxSockets 256) để số đo không bị chi phối bởi bắt tay TCP.

Cột "đầu → sau" là trước và sau bản sửa ở mục 0.

| Bộ | Nội dung | Nhóm | Đạt (đầu → sau) | Lỗi (đầu → sau) | Lưu ý | Giây |
|---|---|---|---|---|---|---|
| 01 | Toàn vẹn dữ liệu | 8 | 141 → 141 | 0 → **0** | 2 | 1,6 |
| 02 | API nền tảng — đăng nhập, nhân sự, phân quyền | 6 | 75 → 78 | 2 → **0** | 2 | 1,4 |
| 03 | API quản lý tài sản | 7 | 95 → 96 | 1 → **0** | 2 | 2,1 |
| 04 | API CRM | 10 | 92 → 94 | 1 → **0** | 1 | 2,1 |
| 05 | API trò chuyện, lịch, Kanban | 6 | 81 → 85 | 2 → **0** | 2 | 1,4 |
| 06 | Tốc độ xử lý & phản hồi | 4 | 12 → 12 | 0 → **0** | 1 | 10,8 |
| 07 | Tải đồng thời | 5 | 26 → 27 | 1 → **0** | 2 | 32,7 |
| 08 | Cân bằng khối lượng công việc | 7 | 14 → 15 | 1 → **0** | 7 | 1,9 |
| 09 | Thời gian thực (Socket.IO) | 6 | 28 → 28 | 0 → **0** | 1 | 7,6 |
| | **TỔNG** | **60** | 564 → **576** | 8 → **0** | **20** | **61,7** |

Hai file dùng chung:
- `tests/lib/sio.js` — client Socket.IO tối giản viết trên `WebSocket` có sẵn của Node (giao thức Engine.IO v4), **không thêm dependency nào**.
- `tests/lib/cleanup.js` — dọn dẹp theo tầng. Cần thiết vì nhiều nghiệp vụ ghi lan sang collection khác mà lời gọi API không nói ra: một lệnh `assign-member` cho yêu cầu bản quyền tạo thêm một thẻ Kanban và một sự kiện lịch (`services/poolLicense.js:430-487`). Không có file này thì bộ 01 báo bản ghi mồ côi ở lần chạy sau.

### 3.2 Cách chạy

Cần `npm run dev` ở một cửa sổ khác trước.

```powershell
npm test
```

```powershell
npm run test:fast
```

```powershell
npm run test:api
```

```powershell
npm run test:perf
```

```powershell
npm run test:balance
```

```powershell
npm run test:realtime
```

Chạy lẻ từng bộ: `node tests/run.js 3 5`. Cuối mỗi lần chạy, runner in lại **toàn bộ** mục lỗi và lưu ý nên không phải cuộn lên đọc.

---

## 4. Tám lỗi cần xử lý

Xếp theo mức nghiêm trọng, không theo số thứ tự của runner. Mô tả giữ nguyên như
lần phát hiện; trạng thái hiện tại ghi ngay cạnh tiêu đề, chi tiết bản sửa ở
**mục 0**.

### L1 — Một key bản quyền xuất được cho nhiều khách cùng lúc ✅ ĐÃ SỬA

- **Bộ 07.4** · `services/poolLicense.js:536-548`
- 5 lệnh `allocate-key` chạy đồng thời trên **cùng một key** → **cả 5 đều trả HTTP 200**.

Lệnh cập nhật lọc theo `{ _id: aId, 'keyPool.keyId': kId }` — **không có điều kiện nào về trạng thái key**. Cả 5 lệnh cùng khớp, cùng ghi, lệnh sau ghi đè lệnh trước, và 5 khách hàng đều nhận được cùng một key.

Đối chiếu: `assignPhysical` làm đúng — nó lọc `status: 'available'` nên 10 lệnh bàn giao đồng thời cho **đúng 1** lệnh thành công (bộ 07.3 đạt).

Hướng sửa — thêm chốt trạng thái vào filter rồi kiểm `matchedCount`:

```js
const r = await assetsColl.updateOne(
  { _id: aId, keyPool: { $elemMatch: { keyId: kId, status: 'Available' } } },
  { $set: { 'keyPool.$.status': 'Assigned', /* … */ } },
  { session },
);
if (r.matchedCount === 0) throw new AssetError(409, 'Key này vừa được xuất cho yêu cầu khác');
```

> Đây là lỗi duy nhất làm **sai dữ liệu nghiệp vụ**, không chỉ sai mã trả về. Nên xử lý trước tiên.

### L2 — Gọi API CRM mà không đăng nhập thì được quyền SUPER_ADMIN ✅ ĐÃ SỬA

- **Bộ 04.10** · `routes/crm.js:50-78`
- `GET /api/crm/deals` không kèm token → **HTTP 200, trả đủ 161 thương vụ**.

Hàm `auth()` khi không tìm thấy token thì rơi về `usersColl.findOne({ role: 'SUPER_ADMIN' }) || usersColl.findOne({})`. Nghĩa là khách ẩn danh được gán danh tính tài khoản quản trị cao nhất. Token trỏ tới user không tồn tại cũng rơi về đúng chỗ đó (lưu ý #9).

Ảnh hưởng: `/api/crm/leads`, `/api/crm/deals`, `/api/crm/accounts`, `/api/crm/reports/analytics`, `/api/crm/settings` — toàn bộ danh sách khách hàng, thương vụ và giá trị pipeline (163,4 tỷ) đọc được không cần đăng nhập. `routes/calendar.js:34` dùng cùng một kiểu rơi về.

Hướng sửa: bỏ nhánh rơi về, trả 401 khi không giải được token. Nếu cần giữ chế độ demo thì đặt sau một biến môi trường (`ALLOW_ANON_CRM`) mặc định tắt.

### L3 — 9 endpoint nhạy cảm không đòi đăng nhập ✅ ĐÃ SỬA

- **Bộ 02.6** · `middleware/auth.js` (có `requireAuth` nhưng chỉ `routes/permission.js` dùng)

| Endpoint | Không token |
|---|---|
| `GET /api/users` | 200 |
| `GET /api/users/stats` | 200 |
| `GET /api/assets/physical` | 200 |
| `GET /api/assets/digital` | 200 |
| `GET /api/assets/audit-logs` | 200 |
| `GET /api/assignments` | 200 |
| `GET /api/chat/contacts` | 200 |
| `GET /api/calendar/events` | 200 |
| `GET /api/chat/conversations` | 400 (thiếu tham số, không phải bị chặn) |

Hệ thống đang có **ba quy ước xác thực khác nhau** cùng tồn tại: `requireAuth` qua header Bearer (chỉ `routes/permission.js`), `actorId` trong body/query (`routes/employees.js`, `routes/assets.js`), và rơi về SUPER_ADMIN (`routes/crm.js`, `routes/calendar.js`). `routes/users.js` và `routes/chat.js` không có quy ước nào.

Hướng sửa: gắn `requireAuth` ở tầng `server.js` cho cả cụm `/api`, trừ `/api/auth/login` và `/api/config`; rồi gỡ dần `actorId` sang `req.user`.

### L4 — Đọc được tin nhắn riêng của hai người khác ⚠️ BÁO ĐỘNG GIẢ

> **Kết luận này SAI.** Hệ thống chặn đúng; lỗi nằm ở bộ kiểm thử — xem mục 0.
> Phần dưới giữ lại để thấy vì sao phép kiểm thử kết luận sai.

- **Bộ 05.2** · `routes/chat.js` — `GET /api/chat/messages/:conversationId`
- Một người dùng **không** trong `members` gọi endpoint này → HTTP 200, **đọc được đủ 25 tin** của một cuộc trò chuyện riêng.

Route không kiểm người gọi có trong danh sách thành viên. Biết `conversationId` là đọc được toàn bộ hội thoại.

Đáng chú ý: **tầng Socket.IO làm đúng** — bộ 09.3 xác nhận người ngoài phòng dù tự `join_room` cũng không nhận được tin và không gửi được tin vào phòng. Chỉ tầng REST bị hở.

Hướng sửa: trước khi trả tin, kiểm `conversations.members` có chứa người gọi; không có thì 403.

### L5 — Thuật toán xoay vòng phân bổ đầu mối đứng tại chỗ trong cùng một lượt chạy ✅ ĐÃ SỬA

- **Bộ 08.1** · `routes/crm.js:568`

| Quy tắc | Đầu mối khớp | Trọng số | Số người nhận | Chia thực tế |
|---|---|---|---|---|
| Miền Nam — TP.HCM & vùng lân cận | 18 | 3/2/1 | **1** | Hoa: 18 |
| Miền Bắc — Hà Nội | 12 | 2/2 | **1** | Vinh: 12 |
| Miền Trung — Đà Nẵng | 22 | 1/1 | **1** | Hùng: 22 |
| Doanh nghiệp lớn trên 500 nhân sự | 35 | 1/1 | **1** | Hoa: 26 |
| Tiếp cận cấp Giám đốc | 68 | 2/1 | 2 | Hoa: 33, Hoa: 15 |

**4/5 quy tắc dồn toàn bộ đầu mối khớp vào đúng một người**, dù quy tắc khai báo 2–3 thành viên có trọng số.

Nguyên nhân: vòng lặp đọc `r.lastIndex` từ bản ghi quy tắc **đã nạp sẵn trong bộ nhớ** từ đầu lượt chạy, rồi mới `$inc` xuống database:

```js
const pick = expanded[(r.lastIndex || 0) % expanded.length];
// …$inc lastIndex trong DB, nhưng r.lastIndex trong bộ nhớ không đổi
```

Nên trong suốt một lượt chạy, `r.lastIndex` giữ nguyên giá trị cũ và chỉ số xoay vòng không nhích. Giữa **các lượt chạy khác nhau** thì có tiến (6 lượt liên tiếp: Hoa → Hoa → Hoa → Hoa → Hoa → Vinh) — đúng theo thiết kế nhưng vô dụng khi phân bổ hàng loạt.

Hướng sửa: tăng biến cục bộ ngay khi dùng, chỉ ghi DB một lần ở cuối:

```js
const idx = (r.lastIndex || 0);
const pick = expanded[idx % expanded.length];
r.lastIndex = idx + 1;              // tăng ngay trong bộ nhớ
// cuối lượt: $set lastIndex: r.lastIndex
```

Kết quả hiện tại: 146 đầu mối / 7 người, CV 0,67, Gini 0,34 — người nhiều nhất (49) gấp **4,9 lần** người ít nhất (10).

### L6 — Trạng thái người dùng ngoài enum trả HTTP 500 ✅ ĐÃ SỬA

- **Bộ 02.3** · `routes/users.js` — `PATCH /api/users/:id/status`
- Gửi giá trị không thuộc enum → **500**, đúng ra phải 400.

Route không kiểm giá trị; `$jsonSchema` validator của MongoDB chặn (mã lỗi 121) và lỗi đó nổi lên thành 500. Giao diện không hiện được lý do.

Hướng sửa: kiểm giá trị thuộc danh sách cho phép trước khi ghi, trả 400 kèm tên trường.

### L7 — `customerId` rác khi tạo yêu cầu bản quyền trả HTTP 500 ✅ ĐÃ SỬA

- **Bộ 03.5** · `services/poolLicense.js`
- `POST /api/assets/license-requests` với `customerId` không hợp lệ → **500**, đúng ra 400 (sai định dạng) hoặc 404 (không tìm thấy).

Service ném `Error` thường thay vì `AssetError` nên tầng route không biết đây là lỗi nhập liệu.

Hướng sửa: `throw new AssetError(404, 'Không tìm thấy khách hàng')`. Cùng loại với lưu ý #7 (chặn xem key trả 500 thay vì 403).

### L8 — Thành viên nhóm thiếu tên trả HTTP 500 ✅ ĐÃ SỬA

- **Bộ 05.3** · `routes/chat.js` — `POST /api/chat/groups`
- Một phần tử `members[]` thiếu `name` → **500 `{"error":"Document failed validation"}`**.

Route map `userName: m.name` rồi ghi thẳng; validator MongoDB chặn vì `userName` rỗng.

Hướng sửa: kiểm `members[].name` và `createdBy.name` trước khi ghi, trả 400 nêu rõ phần tử nào thiếu.

---

## 5. Hai mươi hai điểm cần lưu ý

Nhóm theo chủ đề.

### 5.1 Bảo mật (4 — nay còn 2)

| # | Điểm | Trạng thái | Chi tiết |
|---|---|---|---|
| 3 | Token không có chữ ký | ⬜ còn | `dvs_token_<userId>_<timestamp>` — sửa chuỗi là đăng nhập thành người khác. Đã ghi trong README mục "Cảnh báo bảo mật", nợ kỹ thuật đã biết. **Bản sửa ở mục 0 không chạm tới điều này**: `requireActor` chỉ bảo đảm "có một người dùng thật đứng sau request", đưa 9 endpoint kia lên đúng mức bảo mật của phần còn lại, không phải chặn giả mạo. |
| 7 | Chặn xem key trả 500 thay vì 403 | ⬜ còn | `{"error":"Bạn không có quyền xem Key của yêu cầu này!"}` — vẫn bị chặn, nhưng mã sai nên giao diện không hiện được lý do. Cùng loại với **L7** đã sửa. |
| 5 | 5 endpoint CRM trả 200 khi chưa đăng nhập | ✅ hết | Cùng gốc với **L2**, đã sửa. |
| 9 | Token trỏ tới user không tồn tại → 200 | ✅ hết | Cùng gốc với **L2** — nay trả 401. |

### 5.2 Phân quyền & vai trò (2)

| # | Điểm | Chi tiết |
|---|---|---|
| 6 | **IT_LEAD không tạo được thiết bị** | `routes/assets.js:97` đặt `IT_ROLES = ['SUPER_ADMIN','ADMIN']` — thiếu `IT_LEAD` và `IT_MEMBER`, nên trưởng nhóm IT bị chặn khỏi chính nghiệp vụ IT. HTTP 403. |
| 16 | Nhóm dự phòng phân bổ đầu mối gồm tài khoản quản trị | Nguyễn Quản Trị (SUPER_ADMIN) và Mai Quốc Sơn (ADMIN) đang nhận đầu mối như nhân viên kinh doanh — nhóm dự phòng lọc theo **vai trò** chứ không theo phòng ban hay năng lực. |

### 5.3 Thiếu API / thiếu phân trang (4)

| # | Điểm | Chi tiết |
|---|---|---|
| 10 | **Kanban chưa có API riêng** | `GET /api/kanban/boards` → 404. `server.js` không mount route nào cho Kanban. 280 thẻ việc chỉ đọc được gián tiếp qua `GET /api/users/:id/profile` và `GET /api/calendar/related-options`. |
| 8 | `GET /crm/deals` không phân trang | `routes/crm.js:601` gọi `find(filter).sort({updatedAt:-1}).toArray()` không giới hạn — trả thẳng 161 thương vụ (**368 KB**) mỗi lần mở bảng Kanban CRM. |
| 12 | Ba phản hồi lớn không có tham số phân trang | `/api/calendar/events` 374 KB · `/api/crm/deals` 366 KB · `/api/crm/leads` 295 KB. |
| 2 | `crmSettings` chỉ có index `_id` | 1 bản ghi nên COLLSCAN vô hại hiện tại, nhưng mọi truy vấn trên nó là quét toàn bộ. |

### 5.4 Chất lượng dữ liệu (2)

| # | Điểm | Chi tiết |
|---|---|---|
| 4 | `POST /users` bỏ qua `employeeCode` do client gửi | Gửi `KT-6585299`, hệ thống lưu `DVS066`. Mã sinh theo **số lượng** user (`DVS${count+1}`) nên **trùng mã sau khi xoá người**. |
| 22 | Thứ tự `createdAt` của tin nhắn không giữ đúng thứ tự gửi | Loạt 60 tin liên tiếp nhận về theo thứ tự `0,2,6,5,1,8,3,9,7,11,4,10…` — không mất tin, không nhân đôi, nhưng sắp xếp theo `createdAt` sẽ hiện sai thứ tự. Cần thêm số thứ tự tăng dần trong phòng. |

### 5.5 Chịu tải (2)

| # | Điểm | Chi tiết |
|---|---|---|
| 13 | `/api/crm/reports/analytics` p95 = 4.171 ms ở mức 100 đồng thời | Endpoint trả cả bảng dữ liệu nên tải đồng thời dồn vào một luồng Node. |
| 14 | 3 lệnh `run-assign` song song gán lặp | 146 đầu mối nhưng 3 lệnh báo đã gán **438 lượt** — cùng một đầu mối bị gán nhiều lần, lượt sau ghi đè lượt trước. Cần khoá theo quy tắc hoặc lọc `assignedTo: null` ngay trong lệnh `updateOne`. |

### 5.6 Cân bằng khối lượng công việc (8)

| # | Điểm | Chi tiết |
|---|---|---|
| 15 | Đầu mối sau một lượt phân bổ lệch | ~~CV 0,67 / Gini 0,34~~ → nay **CV 0,64 / Gini 0,30**, người nhiều nhất gấp 4,6 lần. Sau khi sửa **L5** mức lệch còn lại là **do cấu hình trọng số** (một nhân sự có mặt trong 3 quy tắc với trọng số cao), không phải do thuật toán. |
| 17 | Thẻ Kanban lệch mạnh | CV 0,84 (ngưỡng 0,6), Gini 0,45 — **29 thẻ so với 1 thẻ**, gấp 29 lần. |
| 18 | 7 người gánh hơn gấp đôi trung bình việc chưa xong | Trung bình 7,3 việc/người. Quá tải: Lê Thị Mai Hoa 26, Đỗ Thanh Hoa 24, Lê Anh Dũng 16, Huỳnh Xuân Lâm 16, Võ Hữu Trí 16, Đỗ Minh Vinh 15, Hồ Quốc Long 15. |
| 19 | **122 thẻ đã quá hạn** trên 36 người | Hệ thống không có cơ chế nhắc hay đẩy việc quá hạn sang người khác, nên tải cũ cứ cộng dồn vào người đang quá tải. Nặng nhất: Hoa 11/29, Hoa 11/29, Long 8/18, Trí 8/19. |
| 11 | **14 cột Kanban vượt giới hạn WIP** | Ví dụ "Chờ đối soát" 21 thẻ / giới hạn 4; "Mới tiếp nhận" 20/10; "Đang xử lý" 16/6. Hệ thống **không có chốt nào** chặn vượt WIP — `wipLimit` chỉ là số để hiển thị. |
| 1 | (bộ 01) 14 cột vượt WIP | Cùng phát hiện, nhìn từ tầng dữ liệu. |
| 20 | 3/7 nhân viên IT chưa nhận việc bản quyền nào | Trần Anh Tuấn (IT_LEAD), Đinh Hồng Dung (IT_LEAD), Tạ Thu Hiền (IT_MEMBER). Liên quan tới lưu ý #6 — IT_LEAD bị chặn khỏi nghiệp vụ IT. |
| 21 | Một người giữ 24 tài sản | Đỗ Quốc Phúc — rủi ro khi offboarding, 24 phiếu phải thu hồi cùng lúc. |

> Lệch tải ở Kanban là **cố ý trong dữ liệu seed** để bộ 08 có cái mà đo. Phần cần sửa trong mã nguồn là **không có chốt WIP** và **không có cơ chế xử lý việc quá hạn**, không phải con số lệch.

---

## 6. Tốc độ xử lý & phản hồi (bộ 06)

Phương pháp: 3 lần làm nóng, 15 mẫu mỗi endpoint, HTTP agent keepAlive. Ngưỡng tính theo p95: **tốt ≤ 200 ms · được ≤ 800 ms · chậm ≤ 2.000 ms**.

### 6.1 Độ trễ 29 endpoint đọc (ms)

| Endpoint | KB | avg | p50 | p90 | p95 | max |
|---|---|---|---|---|---|---|
| Khách hàng CRM | 164,7 | 56,9 | 56,6 | 62,1 | **63,8** | 63,8 |
| Thương vụ CRM (toàn bộ) | 366,4 | 47,5 | 51,6 | 59,9 | **59,9** | 59,9 |
| Đầu mối CRM | 294,6 | 31,5 | 26,7 | 46,8 | **58,8** | 58,8 |
| Báo cáo phân tích CRM | 5,8 | 46,1 | 46,3 | 48,8 | **50,0** | 50,0 |
| Sự kiện lịch | 374,0 | 30,2 | 28,8 | 39,1 | **41,8** | 41,8 |
| Danh sách phòng chat | 48,7 | 27,4 | 27,1 | 30,2 | **31,9** | 31,9 |
| Chi tiết thương vụ | 32,8 | 17,5 | 16,5 | 25,8 | **28,4** | 28,4 |
| Thẻ thống kê nhân sự | 0,1 | 20,9 | 20,9 | 25,1 | **27,7** | 27,7 |
| Tin nhắn một phòng (30) | 15,7 | 15,0 | 14,3 | 16,8 | **25,3** | 25,3 |
| Yêu cầu bản quyền | 120,7 | 15,7 | 15,2 | 17,7 | **23,1** | 23,1 |
| Danh sách nhân sự (50) | 28,9 | 21,8 | 21,8 | 22,6 | **22,9** | 22,9 |
| Người liên hệ CRM | 192,5 | 17,7 | 17,5 | 20,0 | **20,7** | 20,7 |
| Ma trận phân quyền | 32,7 | 15,4 | 15,4 | 16,4 | **16,9** | 16,9 |
| Thẻ tổng quan tài sản | 0,3 | 8,9 | 8,3 | 9,7 | **16,6** | 16,6 |
| Kho thiết bị (200) | 111,4 | 13,8 | 13,9 | 15,1 | **15,6** | 15,6 |
| Danh bạ nội bộ | 18,9 | 10,0 | 9,2 | 14,3 | **14,7** | 14,7 |
| Hồ sơ 360° một nhân sự | 7,3 | 9,3 | 8,4 | 13,1 | **14,0** | 14,0 |
| Phần cứng & bảo hành | 62,7 | 12,4 | 12,2 | 13,5 | **13,9** | 13,9 |
| Tổng quan kho key | 7,0 | 9,3 | 8,8 | 11,6 | **13,1** | 13,1 |
| Chi tiết thiết bị + lịch sử | 3,0 | 10,4 | 10,4 | 11,2 | **12,6** | 12,6 |
| Phiếu bàn giao (100) | 65,1 | 8,0 | 8,0 | 8,6 | **11,7** | 11,7 |
| Cảnh báo hết bảo hành | 14,6 | 8,1 | 8,0 | 8,9 | **9,5** | 9,5 |
| Cấu hình CRM | 8,1 | 6,8 | 6,7 | 7,3 | **7,7** | 7,7 |
| Tài sản số | 56,4 | 6,6 | 6,5 | 7,1 | **7,5** | 7,5 |
| Kho thiết bị (50) | 28,0 | 6,3 | 6,3 | 7,0 | **7,2** | 7,2 |
| Nhật ký kiểm toán (50) | 13,1 | 4,8 | 4,8 | 5,3 | **6,0** | 6,0 |
| Quyền của tôi | 0,4 | 3,9 | 4,0 | 4,4 | **4,4** | 4,4 |
| Phiên đăng nhập (`auth/me`) | 0,3 | 4,0 | 3,9 | 4,3 | **4,4** | 4,4 |
| Cấu hình hệ thống | 0,0 | 0,5 | 0,4 | 0,6 | **1,1** | 1,1 |

Cả 29 endpoint xếp hạng **tốt**. Độ trễ ổn định — `max` không vượt 8 lần `p50` ở bất kỳ endpoint nào.

### 6.2 Chi phí đường truyền

| Endpoint | KB | p95 ms | KB/ms |
|---|---|---|---|
| Sự kiện lịch | 374,0 | 41,8 | 8,94 |
| Thương vụ CRM (toàn bộ) | 366,4 | 59,9 | 6,11 |
| Đầu mối CRM | 294,6 | 58,8 | 5,01 |
| Người liên hệ CRM | 192,5 | 20,7 | 9,29 |
| Khách hàng CRM | 164,7 | 63,8 | 2,58 |
| Yêu cầu bản quyền | 120,7 | 23,1 | 5,22 |
| Kho thiết bị (200) | 111,4 | 15,6 | 7,15 |
| Phiếu bàn giao (100) | 65,1 | 11,7 | 5,56 |

Không phản hồi nào vượt 500 KB. Nhưng ba endpoint lớn nhất **không nhận tham số phân trang** — trên mạng LAN 374 KB là 42 ms, qua 4G thì khác hẳn.

### 6.3 Kế hoạch truy vấn MongoDB (`explain("executionStats")`)

| Truy vấn | Collection | Kế hoạch | ms | Đọc | Trả | Đọc/Trả |
|---|---|---|---|---|---|---|
| users theo phòng ban | `users` | IXSCAN | 0 | 1 | 1 | 1,0 |
| users theo vai trò | `users` | IXSCAN | 1 | 39 | 38 | 1,0 |
| thiết bị theo trạng thái | `physicalAssets` | IXSCAN | 2 | 55 | 55 | 1,0 |
| phiếu còn hiệu lực của 1 người | `assetAssignments` | IXSCAN | 0 | 7 | 7 | 1,0 |
| tin nhắn 1 phòng | `messages` | IXSCAN | 1 | 160 | 160 | 1,0 |
| phòng chat của 1 người | `conversations` | IXSCAN | 0 | 12 | 12 | 1,0 |
| thương vụ đang mở | `crmDeals` | IXSCAN | 2 | 150 | 150 | 1,0 |
| đầu mối chưa phân bổ | `crmLeads` | IXSCAN | 3 | 162 | 146 | 1,1 |
| nhật ký theo hành động | `assetAuditLogs` | IXSCAN | 1 | 303 | 303 | 1,0 |
| sự kiện lịch trong tuần | `calendarEvents` | IXSCAN | 1 | 176 | 176 | 1,0 |
| thẻ việc của 1 người | `kanbanCards` | IXSCAN | 0 | 0 | 0 | — |

**Không truy vấn nào quét cả collection.** Tỷ lệ đọc/trả gần như 1,0 — index chọn đúng bản ghi, không đọc thừa.

### 6.4 Đường ghi

| Thao tác | Số lần | avg | p50 | p95 | max |
|---|---|---|---|---|---|
| `POST /crm/leads` | 10 | 16,1 ms | 14,1 ms | **24,6 ms** | 24,6 ms |
| `POST /assignments/physical` (có transaction) | 5 | 24,0 ms | — | **29,6 ms** | 29,6 ms |

Ghi có transaction chậm hơn ghi thường **~1,5 lần** — chi phí hợp lý cho replica-set transaction một node.

---

## 7. Tải đồng thời (bộ 07)

Mức đồng thời 1 / 5 / 10 / 25 / 50 / 100, mỗi mức chạy 2 vòng.

### 7.1 Đường cong chịu tải

**Đọc nhẹ — `/api/config`**

| Đồng thời | req/s | avg | p50 | p95 | max |
|---|---|---|---|---|---|
| 1 | 2.004 | 0,4 | 0,4 | 0,4 | 0,4 |
| 5 | **5.490** | 0,6 | 0,6 | 0,7 | 0,7 |
| 10 | 3.099 | 1,8 | 1,8 | 2,2 | 2,2 |
| 25 | 3.771 | 4,0 | 4,2 | 5,6 | 5,7 |
| 50 | 4.607 | 5,3 | 5,0 | 9,3 | 9,6 |
| 100 | 3.585 | 21,3 | 21,3 | 22,1 | 22,3 |

**Đọc trung bình — kho thiết bị 50 dòng**

| Đồng thời | req/s | avg | p50 | p95 | max |
|---|---|---|---|---|---|
| 1 | 153 | 6,2 | 6,2 | 6,2 | 6,2 |
| 5 | 275 | 13,7 | 13,8 | 17,6 | 17,6 |
| 10 | **278** | 25,8 | 26,1 | 35,2 | 35,2 |
| 25 | 255 | 63,4 | 67,6 | 95,8 | 97,0 |
| 50 | 232 | 133,2 | 129,5 | 204,4 | 213,8 |
| 100 | 219 | 273,6 | 281,3 | **436,0** | 452,3 |

**Đọc nặng — toàn bộ thương vụ CRM (368 KB/lần)**

| Đồng thời | req/s | avg | p50 | p95 | max |
|---|---|---|---|---|---|
| 1 | 23 | 41,7 | 41,7 | 41,7 | 41,7 |
| 5 | 39 | 106,3 | 120,2 | 125,6 | 125,6 |
| 10 | 38 | 191,8 | 182,0 | 257,1 | 257,1 |
| 25 | 37 | 481,7 | 490,1 | 663,0 | 665,8 |
| 50 | 38 | 911,5 | 959,2 | 1.271,6 | 1.300,9 |
| 100 | **40** | 1.682,8 | 1.787,8 | **2.426,7** | 2.485,7 |

**Tổng hợp — báo cáo phân tích CRM**

| Đồng thời | req/s | avg | p50 | p95 | max |
|---|---|---|---|---|---|
| 1 | 20 | 49,0 | 49,0 | 49,0 | 49,0 |
| 5 | **27** | 157,4 | 153,6 | 186,5 | 186,5 |
| 10 | 24 | 349,4 | 343,2 | 418,2 | 418,2 |
| 25 | 23 | 880,0 | 893,7 | 1.059,6 | 1.070,1 |
| 50 | 22 | 1.891,4 | 1.885,2 | 2.266,3 | 2.297,7 |
| 100 | 24 | 3.340,0 | 3.416,6 | **4.171,0** | 4.246,0 |

**Tổng hợp — danh sách phòng chat**

| Đồng thời | req/s | avg | p50 | p95 | max |
|---|---|---|---|---|---|
| 1 | 32 | 30,4 | 30,4 | 30,4 | 30,4 |
| 5 | 96 | 41,8 | 42,1 | 51,1 | 51,1 |
| 10 | 95 | 83,6 | 80,8 | 104,4 | 104,4 |
| 25 | 99 | 193,8 | 200,6 | 247,9 | 252,8 |
| 50 | **104** | 358,2 | 349,8 | 468,9 | 477,8 |
| 100 | 99 | 743,8 | 749,8 | **986,8** | 1.008,7 |

### 7.2 Thông lượng đỉnh

| Nhóm endpoint | Đỉnh | Tại mức | p95 @ 100 | p95 @ 1 |
|---|---|---|---|---|
| Đọc nhẹ — `/api/config` | **5.490 req/s** | 5 | 22 ms | 0,4 ms |
| Đọc trung bình — kho thiết bị 50 dòng | 278 req/s | 10 | 436 ms | 6,2 ms |
| Tổng hợp — danh sách phòng chat | 104 req/s | 50 | 987 ms | 30,4 ms |
| Đọc nặng — toàn bộ thương vụ CRM | 40 req/s | 100 | **2.427 ms** | 41,7 ms |
| Tổng hợp — báo cáo phân tích CRM | 27 req/s | 5 | **4.171 ms** | 49,0 ms |

**Không một request nào lỗi ở bất kỳ mức đồng thời nào.** Độ trễ tăng chậm hơn mức đồng thời ở cả 5 nhóm — hệ thống không sụp, chỉ xếp hàng.

Hai endpoint cuối bảng là nơi cần xử lý: cùng là endpoint không phân trang, cùng dồn vào một luồng Node. Thêm phân trang (hoặc `$facet` đếm riêng) sẽ kéo cả hai về mức của nhóm "đọc trung bình".

### 7.3 Trộn nhiều loại request (60 request song song, giống dùng thật)

Tổng 734 ms · 82 req/s · p95 727 ms · max 731 ms · **0 lỗi**.

| Endpoint trong hỗn hợp | Số lần | avg | p95 |
|---|---|---|---|
| `/api/users?limit=50` | 10 | 723,3 | 731,4 |
| `/api/chat/conversations?userId=…` | 10 | 691,7 | 715,9 |
| `/api/calendar/events` | 10 | 481,8 | 641,7 |
| `/api/crm/leads` | 10 | 478,0 | 626,2 |
| `/api/assets/stats` | 10 | 226,1 | 285,5 |
| `/api/assets/physical?limit=50` | 10 | 116,0 | 156,0 |

### 7.4 Tranh chấp ghi lên cùng một bản ghi

| Tình huống | Kết quả | Đánh giá |
|---|---|---|
| 10 người cùng nhận **một máy** | đúng **1** phiếu thành công, 0 lỗi 500, trạng thái máy khớp phiếu duy nhất | ✅ `assignPhysical` lọc `status:'available'` — đúng |
| 6 lệnh **thu hồi** cùng lúc | đúng **1** lệnh có tác dụng, 0 lỗi 500 | ✅ |
| 5 lệnh **xuất cùng một key** | **cả 5 trả 200** | ❌ lỗi **L1** |
| 3 lệnh **phân bổ đầu mối** song song | 3 × 200, nhưng 146 đầu mối bị gán **438 lượt** | ⚠️ lưu ý #14 |

Khoá lạc quan (optimistic locking) đã làm đúng ở bàn giao và thu hồi thiết bị. Chỉ đường xuất key bản quyền thiếu điều kiện trạng thái trong filter.

---

## 8. Cân bằng khối lượng công việc (bộ 08)

Hai chỉ số dùng chung: **CV** = độ lệch chuẩn / trung bình (0 = chia đều tuyệt đối) và **Gini** (0 = đều, 1 = một người gánh hết).

### 8.1 Tổng hợp

| Dòng việc | Số người | Tổng việc | CV | Gini | Ít nhất | Nhiều nhất | Đánh giá |
|---|---|---|---|---|---|---|---|
| Yêu cầu bản quyền / nhân viên IT | 4 | 110 | **0,21** | **0,11** | 21 | 37 | ✅ đều |
| Thương vụ / người phụ trách | 14 | 210 | **0,29** | **0,17** | 8 | 21 | ✅ đều |
| Tài sản đang giữ / nhân sự | 47 | 476 | **0,39** | **0,21** | 3 | 24 | ✅ đều |
| Kênh hỗ trợ KH / người trực | 9 | 20 | 0,55 | 0,30 | 1 | 4 | ✅ đều (mẫu nhỏ) |
| Đầu mối sau 1 lượt phân bổ | 7 | 146 | **0,67** | 0,34 | 10 | 49 | ⚠️ lệch |
| Thẻ Kanban / người nhận | 42 | 414 | **0,84** | **0,45** | 1 | 29 | ⚠️ lệch mạnh |

Không dòng việc nào có Gini vượt 0,5.

### 8.2 Thương vụ — tốt nhất trong các dòng việc

210 thương vụ / 14 người · trung bình 15,0 · CV 0,29 · Gini 0,17.

Đo thêm **theo giá trị** chứ không chỉ theo số lượng: tổng pipeline **163,4 tỷ**, CV theo giá trị 0,26, Gini 0,15 — nghĩa là không ai được ưu ái dồn các thương vụ lớn.

Cao nhất: Hồ Quốc Bình 21, Mai Văn Khánh 21, Trần Thu Như 20. Thấp nhất: Đỗ Thanh Hoa 8, Đỗ Anh Nam 9, Mai Ngọc Tâm 11.

### 8.3 Kanban — chỗ lệch nhất

414 thẻ / 42 người · trung bình 9,9 · **CV 0,84 · Gini 0,45** · cao nhất 29, thấp nhất 1 (**gấp 29 lần**).

Giờ công ước lượng: tổng 5.148 h, CV 0,86, cao nhất **394 h**, thấp nhất 2 h.

Việc **chưa xong**: trung bình 7,3 việc/người, nhưng 7 người đang gánh hơn gấp đôi (Hoa 26, Hoa 24, Dũng 16, Lâm 16, Trí 16, Vinh 15, Long 15).

Việc **quá hạn**: **122 thẻ trên 36 người**.

| Người | Việc quá hạn | Tổng việc |
|---|---|---|
| Đỗ Thanh Hoa | 11 | 29 |
| Lê Thị Mai Hoa | 11 | 29 |
| Hồ Quốc Long | 8 | 18 |
| Võ Hữu Trí | 8 | 19 |
| Phạm Bảo Hiền | 7 | 17 |
| Đỗ Minh Vinh | 7 | 20 |
| Lê Anh Dũng | 7 | 18 |
| Huỳnh Hoàng Lâm | 7 | 19 |

Hai thiếu sót trong mã nguồn mà con số này phơi ra: `wipLimit` của cột Kanban chỉ là số để hiển thị (**14 cột đang vượt**, không có chốt nào chặn), và không có cơ chế nhắc hay đẩy việc quá hạn — nên tải cũ cứ cộng dồn vào đúng người đang quá tải.

### 8.4 Yêu cầu bản quyền — đều nhưng hẹp

110 việc / 4 người · CV 0,21 · Gini 0,11 — chia đều nhất trong các dòng việc. Nhưng **3/7 nhân viên IT chưa nhận việc nào**: Trần Anh Tuấn (IT_LEAD), Đinh Hồng Dung (IT_LEAD), Tạ Thu Hiền (IT_MEMBER). Liên quan trực tiếp tới lưu ý #6 — `IT_ROLES` không có `IT_LEAD`, nên trưởng nhóm IT bị chặn khỏi nghiệp vụ IT.

Việc bản quyền còn đang mở: 45, nhiều nhất một người 19.

### 8.5 Tài sản đang giữ

476 tài sản / 47 người · CV 0,39 · Gini 0,21 · **47/53 nhân sự nội bộ (89 %)** đang giữ tài sản.

Cao nhất Đỗ Quốc Phúc **24 tài sản** — rủi ro khi offboarding, 24 phiếu phải thu hồi cùng lúc.

### 8.6 Phân bổ đầu mối

Chi tiết ở lỗi **L5**. Một lượt phân bổ 146 đầu mối hết **1.911 ms** (13,1 ms mỗi đầu mối) — tốc độ tốt, nhưng thuật toán chia sai.

> CV và Gini chỉ đo mức phân tán, **không xét năng lực hay cấp bậc**. Một trưởng phòng gánh ít thẻ hơn nhân viên là bình thường. Dữ liệu seed cũng đặt lệch tải có chủ ý ở Kanban để bộ kiểm thử có cái mà đo.

---

## 9. Thời gian thực — Socket.IO (bộ 09)

29 phép kiểm thử, 28 đạt, 1 lưu ý. Client viết trên `WebSocket` có sẵn của Node (giao thức Engine.IO v4), không thêm dependency.

### 9.1 Độ trễ vòng tròn gửi → nhận

| Phép đo | Giá trị |
|---|---|
| Số mẫu | 12 |
| Trung bình | **22,1 ms** |
| p50 | 20,1 ms |
| p90 | 24,6 ms |
| p95 | **37,9 ms** |
| Nhanh nhất | 18,9 ms |
| Chậm nhất | 37,9 ms |

Cả 12 tin đều tới người nhận, mỗi tin có **đúng một** bản ghi trong database, snapshot `lastMessage` của phòng cập nhật theo tin cuối.

### 9.2 Tải thời gian thực

| Phép đo | Kết quả |
|---|---|
| 60 tin gửi liên tiếp | 206 ms — **291 tin/giây**, không mất, không nhân đôi |
| 25 kết nối mở đồng thời | 114 ms — **4,6 ms mỗi kết nối** |
| Độ trễ khi đang có 28 kết nối | avg 21,5 ms · p95 27,1 ms · max 27,1 ms |

Độ trễ **không xấu đi** khi có 28 kết nối mở so với 1 kết nối (21,5 ms vs 22,1 ms).

### 9.3 Bảo mật tầng realtime — chặt

| Phép thử | Kết quả |
|---|---|
| Gửi tin dưới danh nghĩa người khác | ✅ bị chặn, **không** ghi vào database |
| Người ngoài phòng tự `join_room` rồi chờ tin | ✅ **không** nhận được tin |
| Người ngoài phòng gửi tin vào phòng | ✅ bị chặn |
| Người khác xoá tin của mình | ✅ bị chặn |
| Người gửi xoá tin của chính mình | ✅ xoá mềm thành công |

> Tầng Socket.IO kiểm quyền đúng ở cả 5 tình huống. Chính vì vậy lỗi **L4** đáng chú ý: cùng một dữ liệu, tầng REST không kiểm gì.

### 9.4 Các tính năng phụ

Mentions do **server** tự phân tích (không tin client) và lưu đúng `userId`; thông báo nhắc tên chỉ rõ phòng nào; sự kiện "đang gõ"/"ngừng gõ" tới đúng người trong phòng; đánh dấu đã đọc phản hồi về cho chính người đọc và ghi mốc vào bản ghi thành viên; danh sách người online gửi ngay khi vào (0,6 ms).

### 9.5 Lưu ý duy nhất

Thứ tự `createdAt` không giữ đúng thứ tự gửi trong loạt 60 tin (`0,2,6,5,1,8,3,9,7,11,4,10…`). Không mất tin, nhưng sắp xếp theo `createdAt` sẽ hiện sai thứ tự. Cần thêm một số thứ tự tăng dần trong phạm vi phòng (`seq`) và sắp xếp theo nó.

---

## 10. Đề xuất thứ tự xử lý

| Ưu tiên | Việc | Vị trí | Công sức |
|---|---|---|---|
| ~~1~~ ✅ | Thêm chốt trạng thái vào filter xuất key + kiểm `matchedCount` | `services/poolLicense.js` | **đã làm** |
| ~~2~~ ✅ | Bỏ nhánh rơi về SUPER_ADMIN khi không có token | `routes/crm.js`, `routes/calendar.js` | **đã làm** |
| ~~3~~ ⚠️ | Kiểm thành viên trước khi trả tin nhắn | `routes/chat.js:375` | **đã có sẵn** — báo động giả |
| ~~4~~ ✅ | Chặn request ẩn danh trên 5 router | `middleware/auth.js`, `server.js` | **đã làm** |
| ~~5~~ ✅ | Sửa xoay vòng: tăng `lastIndex` trong bộ nhớ, ghi DB một lần ở cuối | `routes/crm.js` | **đã làm** |
| ~~8~~ ✅ | Ba chỗ 500 → 400/404 | `routes/users.js`, `routes/chat.js`, `services/poolLicense.js` | **đã làm** |
| **6** | Lọc `assignedTo: null` ngay trong `updateOne` của `run-assign` | `routes/crm.js:539-588` | nhỏ — đổi hành vi, cần quyết định |
| **7** | Thêm `IT_LEAD`, `IT_MEMBER` vào `IT_ROLES` | `routes/assets.js:97` | 1 dòng |
| **8b** | Chặn xem key: 500 → 403 | `routes/assets.js` | nhỏ |
| **9** | Phân trang cho `/crm/deals`, `/crm/leads`, `/calendar/events` | `routes/crm.js:601`, `routes/calendar.js` | trung bình — kéo theo frontend |
| **10** | `employeeCode` sinh theo chuỗi đếm riêng, không theo `count+1` | `routes/users.js` | nhỏ |
| **11** | Mount route cho Kanban | `server.js` + route mới | lớn |
| **12** | Chốt WIP khi kéo thẻ + cơ chế nhắc việc quá hạn | Kanban | lớn |
| **13** | Thêm `seq` cho tin nhắn, sắp xếp theo `seq` | `services/chat.js` | nhỏ |
| **14** | Chữ ký cho token (JWT) | `middleware/auth.js` | lớn — nợ đã biết |

Sáu việc đã làm (**1, 2, 3, 4, 5, 8**) — xem mục 0. Việc **6** cố ý để lại: lọc
`assignedTo: null` ngay trong lệnh ghi sẽ khiến chạy lại `run-assign` không phân
bổ lại những đầu mối đã có người, tức là **đổi hành vi nghiệp vụ** chứ không chỉ
sửa lỗi — cần người quyết định xem chạy lại nên giữ nguyên người phụ trách cũ hay
phân bổ lại từ đầu.

---

## 11. Phụ lục — các bất biến đã kiểm

Những điều kiện này được kiểm ở **tầng dữ liệu** (bộ 01) và **tầng API** (bộ 03), cả hai đều đạt:

**Tài sản**
- Mỗi thiết bị `assigned` có **đúng một** phiếu bàn giao còn hiệu lực.
- Mỗi thiết bị `available` **không** có phiếu nào còn hiệu lực.
- `currentHolderName` trên thiết bị khớp với người trên phiếu còn hiệu lực.
- Số lượng key trong kho = key `Available` + key `Assigned`; không key nào bị nhân bản.
- Key bản quyền lưu dưới dạng `{ct, iv, tag}` — AES-256-GCM, không lưu bản rõ.

**Bản quyền**
- Vòng đời 5 bước / 5 trạng thái đi đúng thứ tự, không nhảy bước.
- Mỗi lần phân công sinh **đúng một** thẻ Kanban và **đúng một** sự kiện lịch.

**Nhân sự**
- Offboarding thu hồi hết tài sản vật lý đang giữ.
- Tài khoản bị khoá không đăng nhập được.
- Cửa sổ sửa phần cứng 3 ngày hoạt động đúng (quản trị luôn sửa được).

**CRM**
- Chuyển đổi đầu mối sinh **đúng một** khách hàng + **đúng một** thương vụ + liên hệ đi kèm.
- Phạm vi xem thương vụ theo FR-03.1 đúng với từng vai trò.
- 7 giai đoạn pipeline chuyển đúng chiều.

**Chat**
- Snapshot `lastMessage` của phòng khớp tin nhắn cuối.
- 6 loại cảm xúc (`like/love/haha/wow/sad/angry`) ghi đúng.
- Tin nhắn hệ thống sinh đúng khi tạo nhóm, đổi tên, thêm/bớt thành viên.

---

*Báo cáo sinh từ lần chạy `node tests/run.js` ngày 2026-12-04 trên nhánh `test/ip`.
Lần chạy đầu: 594 phép — 564 đạt / 8 lỗi / 22 lưu ý (98,6 %).
Sau các bản sửa ở mục 0: 596 phép — 576 đạt / **0 lỗi** / 20 lưu ý (100 %).*
