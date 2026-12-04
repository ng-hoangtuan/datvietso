# datvietso

Hệ thống quản trị nội bộ: Chat realtime, Quản lý tài sản, Kanban, Lịch, CRM.

Vue 3 (Materio Vuetify) · Node.js/Express · MongoDB · Socket.IO

## Cài trên máy mới

### 1. Node 18 trở lên — kiểm tra TRƯỚC

```bash
node --version
```

Phải là **v18, v20, v22 hoặc mới hơn**. Node cũ hơn sẽ hỏng với lỗi khó đoán:

```
vite.js:2
import { performance } from 'node:perf_hooks'
^^^^^^
SyntaxError: Unexpected token import
```

Lỗi đó **không phải do code**, mà do Node không hiểu cú pháp ESM. Thấy
`bootstrap_node.js` hay `vm.js` trong stack trace là chắc chắn Node quá cũ.

Cài bản mới: <https://nodejs.org> (chọn LTS), hoặc:

```bash
winget install OpenJS.NodeJS.LTS
```

Cài xong **đóng terminal mở lại** rồi kiểm tra lại `node --version`.

### 2. Docker Desktop

MongoDB chạy trong container. Tải tại <https://docker.com/products/docker-desktop>.

### 3. Cài thư viện — HAI thư mục riêng

```bash
cd backend; npm install
```

```bash
cd frontend/typescript-version; npm install
```

> Quên thư mục `backend` là gặp `'nodemon' is not recognized`. Lệnh `npm install`
> ở thư mục này không cài cho thư mục kia.

### 4. Tạo file cấu hình

`backend/.env` **không nằm trong git** (chứa khoá bí mật), nên clone về là không
có và backend dừng ngay với `Thiếu MONGO_URI trong .env`. Một lệnh là xong:

```bash
cd backend; npm run setup
```

Lệnh này chép từ `.env.example` và tự sinh `ASSET_SECRET_KEY`. Chạy lại nhiều
lần vô hại — đã có `.env` thì nó không ghi đè, chỉ điền nốt phần còn trống.

Kết quả là `backend/.env` với:

```
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/datvietso?replicaSet=rs0&directConnection=true
MONGO_DB=datvietso
ASSET_SECRET_KEY=<64 ký tự hex tự sinh>
```

> Mỗi máy một khoá riêng. Khoá khác nhau thì không giải mã được dữ liệu đã mã
> hoá trên máy kia — bình thường, vì mỗi máy có database riêng. Đừng xoá hay đổi
> khoá trên máy đã có dữ liệu thật: mọi key bản quyền đã lưu sẽ không đọc lại được.

### 5. Dựng database

```bash
docker compose up -d
```

Đợi khoảng 20 giây cho MongoDB tự khởi tạo replica set, rồi:

```bash
cd backend; npm run seed:all
```

> Hoặc chạy ngay từ thư mục gốc: `npm run seed`. Lệnh này sẽ tạo/cập nhật toàn bộ collection, validator, index và nạp đầy đủ dữ liệu mẫu: Người dùng, Phòng ban, Chat realtime, Tài sản & Bản quyền, CRM Khách hàng & Deals, Bảng Kanban điều phối và Lịch làm việc.

### 6. Chạy

Hai cửa sổ terminal riêng:

```bash
cd backend; npm run dev
```

```bash
cd frontend/typescript-version; npm run dev
```

Mở <http://localhost:5173>. Đăng nhập `DVS-001`, mật khẩu `123456`.

## Chạy trên máy server của khách (mạng LAN / VLAN)

**Không cần cấu hình IP ở bất cứ đâu.** Frontend gọi API **cùng origin với trang
đang mở**, nên máy nào mở bằng địa chỉ gì thì request đi về đúng địa chỉ đó.

### Cách khuyến nghị: một cổng duy nhất

```bash
cd frontend/typescript-version; npm run build
```

```bash
cd backend; npm start
```

Backend tự phục vụ `dist/`, nên chỉ có **một cổng** (mặc định 5000) cần mở.
Lúc khởi động nó in ra đủ mọi địa chỉ máy khác gõ được:

```
Local:   http://localhost:5000
Network: http://192.168.4.214:5000
```

Máy khác trong mạng mở `http://<IP máy server>:5000` là xong. Đổi `PORT` trong
`backend/.env` cũng không phải sửa gì thêm.

### Cách còn lại: chạy dev hai cổng

```bash
cd backend; npm run dev
```

```bash
cd frontend/typescript-version; npm run dev
```

Máy khác mở `http://<IP máy server>:5173`. Vite chuyển tiếp `/api`, `/uploads`
và `/socket.io` sang backend (đọc `PORT` từ `backend/.env`), nên trình duyệt
vẫn chỉ thấy một origin. **Sửa `vite.config.ts` thì phải khởi động lại vite**,
HMR không nạp lại file cấu hình.

### Phải mở firewall trên máy server

Đây là chỗ hay làm mất thời gian nhất: code bind đúng `0.0.0.0` rồi nhưng
Windows Firewall chặn gói tin trước khi Node nhìn thấy, nên máy khác không vào
được. Code không sửa được chuyện này — thêm rule firewall là việc của quản trị
máy, cần quyền Administrator.

Dấu hiệu: từ chính máy server mở `http://localhost:5000` thì được, mà máy khác
trong cùng mạng gõ `http://<IP máy server>:5000` thì treo rồi báo không kết nối
được. Gói tin từ máy khác bị chặn, còn gói tin tự máy gọi vào chính nó đi qua
loopback nên không bị lọc.

Mọi lệnh dưới đây cần **PowerShell mở bằng Run as Administrator**.

Bước 1 — xem có rule nào đang **chặn** `node.exe` không. Trình cài Node hay tạo
sẵn hai rule Block (TCP và UDP) nếu lúc nào đó bấm "Cancel" ở hộp thoại
"Windows Defender Firewall has blocked some features":

```powershell
Get-NetFirewallRule -Direction Inbound | Where-Object { $_.DisplayName -match 'node' -and $_.Action -eq 'Block' } | Select-Object DisplayName, Profile, Enabled
```

Bước 2 — có thì phải xoá, **không thể bù bằng rule Allow**: trong Windows
Firewall rule Block luôn thắng rule Allow, dù Allow tạo sau:

```powershell
Get-NetFirewallRule -DisplayName 'Node.js JavaScript Runtime' | Where-Object Action -eq 'Block' | Remove-NetFirewallRule
```

Bước 3 — mở đúng cổng cần dùng. `-Profile Any` + `-RemoteAddress LocalSubnet`
cho phép mọi máy trong cùng mạng nội bộ, nhưng không mở ra Internet:

```powershell
New-NetFirewallRule -DisplayName 'DatVietSo 5000' -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow -Profile Any -RemoteAddress LocalSubnet
```

> **Đừng dùng `-Profile Private` một mình.** Windows gán mỗi mạng một hạng
> (Public / Private / Domain), và mạng Wi-Fi mặc định thường là **Public** —
> rule chỉ cho Private sẽ không có tác dụng. Xem hạng mạng hiện tại:
>
> ```powershell
> Get-NetConnectionProfile | Select-Object InterfaceAlias, NetworkCategory
> ```

Chạy dev hai cổng thì mở thêm 5173 y hệt. Cách một cổng chỉ cần mở 5000.

### Chỉ đặt `VITE_API_URL` khi backend ở TÊN MIỀN KHÁC

Ví dụ frontend ở `app.datvietso.vn` còn API ở `api.datvietso.vn`. Trong mạng
LAN thì **để trống** — đặt vào là mất tính "không cần cấu hình". Khi đặt giá
trị, phải bật `credentials: 'include'` cho mọi lệnh `fetch` nếu dùng
`GATE_PASSWORD`, vì cookie cổng vào không tự gửi kèm request khác origin.

## Gặp lỗi

| Lỗi | Nguyên nhân |
|---|---|
| `SyntaxError: Unexpected token import` | Node cũ hơn 18 — bước 1 |
| `'nodemon' is not recognized` | Chưa `npm install` trong `backend` — bước 3 |
| `Thiếu MONGO_URI trong .env` | Chưa chạy `npm run setup` trong `backend` — bước 4 |
| `MongoServerSelectionError` | Docker chưa chạy, hoặc chưa `docker compose up -d` |
| `Thiếu ASSET_SECRET_KEY` | Chưa chạy `npm run setup` — bước 4 |
| `EADDRINUSE: port 5000` | Còn tiến trình cũ: `netstat -ano \| findstr :5000` rồi `taskkill /PID <pid> /F` |
| Trang trắng, không có dữ liệu | Backend chưa chạy |
| Máy khác trong LAN không vào được | Windows Firewall đang chặn `node.exe` — xem mục "Chạy trên máy server của khách" |
| LAN vào được trang nhưng API lỗi / chat không realtime | Đang chạy dev mà chưa khởi động lại vite sau khi sửa `vite.config.ts` |

## Tài liệu

| File | Nội dung |
|---|---|
| [Docs/README.md](Docs/README.md) | **Mục lục toàn bộ tài liệu** — bắt đầu từ đây |
| [Docs/chuc-nang/](Docs/chuc-nang/) | Mô tả từng chức năng và các thao tác, mỗi chức năng một file |
| [Docs/cai-dat-server.md](Docs/cai-dat-server.md) | **Cài đặt & cấu hình server** — firewall, IP tĩnh, tự khởi động lại, bảng tra biến `.env` |
| [Docs/tai-khoan-mau.md](Docs/tai-khoan-mau.md) | Tài khoản mẫu để đăng nhập thử |
| [Docs/huong-dan-su-dung-quan-ly-tai-san.md](Docs/huong-dan-su-dung-quan-ly-tai-san.md) | Hướng dẫn thao tác phân hệ tài sản |
| [MONGODB.md](MONGODB.md) | Kiến trúc collection, quy ước dữ liệu, nợ kỹ thuật |
| [backend/tests/BAO-CAO-KIEM-THU.md](backend/tests/BAO-CAO-KIEM-THU.md) | Báo cáo kiểm thử: tốc độ, chịu tải, cân bằng việc, các điểm cần lưu ý |
| [Docs/tham-khao/](Docs/tham-khao/) | Đặc tả gốc và tài liệu tham khảo của khách |

## Lệnh hay dùng

| Lệnh | Tác dụng |
|---|---|
| `npm run setup` | Tạo `.env` và sinh khoá mã hoá (máy mới) |
| `npm run seed:all` | **Xoá sạch & nạp toàn bộ dữ liệu mẫu chuẩn** (Users, Chat, Assets, CRM, Kanban, Calendar) |
| `npm run migrate` | Cập nhật schema, giữ nguyên dữ liệu |
| `npm run migrate:fresh` | **Xoá sạch** rồi tạo lại và nạp dữ liệu mẫu cơ bản |
| `npm run seed` | Nạp dữ liệu mẫu vào collection đang trống |
| `npm run seed:chat` | Nạp lại riêng dữ liệu chat |

## Cảnh báo bảo mật

Tầng đăng nhập hiện là **bản tạm, chưa dùng thật được**:

1. Mật khẩu `123456` mở được mọi tài khoản
2. So mật khẩu dạng plaintext, chưa dùng bcrypt
3. Token `dvs_token_<id>_<timestamp>` **không có chữ ký** — sửa chuỗi là đăng
   nhập thành người khác

Chỉ chạy trong mạng nội bộ tin cậy. Muốn mở ra ngoài thì phải đặt `DEMO_MODE=true`
và `GATE_PASSWORD` trong `backend/.env` — xem
[Docs/cai-dat-server.md](Docs/cai-dat-server.md) mục 10.
Chi tiết ở [MONGODB.md](MONGODB.md) mục 7.
