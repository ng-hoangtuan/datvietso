# Hướng dẫn cài đặt & cấu hình server

Dành cho người cài hệ thống lên một máy — máy cá nhân để chạy thử, hoặc một máy
trong mạng nội bộ của khách để các máy khác trong cùng VLAN mở trình duyệt là
dùng được.

Mục 1-5 là phần cài, mục 6-9 là phần đưa vào chạy ổn định trên máy khách,
mục 10 là bảng tra cấu hình.

**Máy người dùng không cần cài gì cả** — không Node, không npm, không cấu hình.
Chỉ cần trình duyệt và một URL. Toàn bộ phần cài đặt nằm trên một máy duy nhất,
gọi là *máy server* trong tài liệu này.

Về mặt code **không phải sửa IP ở bất cứ đâu**: frontend gọi API cùng origin với
trang đang mở, nên máy nào mở bằng địa chỉ gì thì request đi về đúng địa chỉ đó.
Việc duy nhất liên quan tới mạng mà code không làm được là **mở firewall** — mục 4.

---

## Tóm tắt: 6 bước

| | Bước | Mất bao lâu |
|---|---|---|
| 1 | Cài Node 18+ và Docker Desktop | 15 phút |
| 2 | Lấy source, `npm install`, `npm run setup` | 10 phút |
| 3 | Dựng database và nạp dữ liệu | 5 phút |
| 4 | **Mở firewall** cho cổng 5000 | 2 phút |
| 5 | Build frontend rồi chạy `npm start` | 3 phút |
| 6 | Cố định IP, chống máy ngủ, tự khởi động lại | 15 phút |

Bước 4 và 6 là phần hay bị bỏ qua, và cũng là phần gây ra gần hết các vụ "máy
khác không vào được".

---

## 1. Chuẩn bị máy server

### Node 18 trở lên

```powershell
node --version
```

Phải là v18, v20, v22 hoặc mới hơn. Node cũ sẽ hỏng với lỗi khó đoán
(`SyntaxError: Unexpected token import`) — đó là Node không hiểu cú pháp ESM,
không phải lỗi code. Cài bản LTS tại <https://nodejs.org> hoặc:

```powershell
winget install OpenJS.NodeJS.LTS
```

Cài xong **đóng terminal mở lại** rồi kiểm tra lại.

### Docker Desktop

MongoDB chạy trong container. Tải tại <https://docker.com/products/docker-desktop>.

Trong Docker Desktop → Settings → General, bật **Start Docker Desktop when you
log in**. Không bật thì sau mỗi lần reboot database không lên, backend chạy được
nhưng dừng ngay với `MongoServerSelectionError`.

---

## 2. Lấy source và cài thư viện

```powershell
git clone https://github.com/ng-hoangtuan/datvietso.git
```

Cài thư viện cho **cả hai** thư mục — lệnh ở thư mục này không cài cho thư mục kia:

```powershell
cd datvietso\backend; npm install
```

```powershell
cd ..\frontend\typescript-version; npm install
```

> Quên thư mục `backend` là gặp `'nodemon' is not recognized`.

### Tạo file cấu hình

`backend/.env` **không nằm trong git** vì chứa khoá bí mật, nên clone về là không
có và backend dừng ngay với `Thiếu MONGO_URI trong .env`:

```powershell
cd ..\..\backend; npm run setup
```

Lệnh này chép từ `.env.example` và tự sinh `ASSET_SECRET_KEY`. Chạy lại nhiều lần
vô hại — đã có `.env` thì không ghi đè, chỉ điền nốt phần còn trống.

Kết quả là `backend/.env`:

```
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/datvietso?replicaSet=rs0&directConnection=true
MONGO_DB=datvietso
ASSET_SECRET_KEY=<64 ký tự hex tự sinh>
DEMO_MODE=false
GATE_PASSWORD=
```

> **`ASSET_SECRET_KEY` là khoá mã hoá key bản quyền và mật khẩu tài khoản dùng
> chung.** Đổi hoặc mất khoá = mọi dữ liệu đã mã hoá không đọc lại được. Trên máy
> server của khách, **sao lưu `backend/.env` ra nơi an toàn ngay sau bước này**.

> Trong mạng nội bộ cứ để `GATE_PASSWORD` trống. Nó là lớp mật khẩu đặt trước cả
> trang đăng nhập, chỉ cần khi mở hệ thống ra Internet.

---

## 3. Dựng database

Từ thư mục gốc của source:

```powershell
docker compose up -d
```

Đợi khoảng 20 giây cho MongoDB tự khởi tạo replica set `rs0`, rồi nạp dữ liệu:

```powershell
cd backend; npm run seed:all
```

Kiểm tra database đã lên:

```powershell
docker compose ps
```

Cột `STATUS` của `dvs-mongo` phải là `Up` và `(healthy)`.

> MongoDB chỉ lắng nghe ở `127.0.0.1` — database **không** lộ ra mạng, chỉ backend
> trên cùng máy nói chuyện được. Đây là chủ ý. **Đừng mở cổng 27017 ra VLAN.**

---

## 4. Mở firewall — bắt buộc

Đây là chỗ hay làm mất thời gian nhất. Code đã bind đúng `0.0.0.0` (mọi card
mạng), nhưng Windows Firewall loại gói tin ở tầng driver, **trước khi** Node nhìn
thấy. Node không biết có ai gọi tới, nên không đoạn code nào trong app phản ứng
được — thêm rule firewall là việc của quản trị máy và cần quyền Administrator.

**Dấu hiệu nhận biết:** từ chính máy server mở `http://localhost:5000` thì được,
mà máy khác trong cùng VLAN gõ `http://<IP máy server>:5000` thì treo rồi báo
không kết nối được. Gói tin từ máy khác bị chặn, còn gói tin tự máy gọi vào chính
nó đi qua loopback nên không bị lọc — nên **đừng dùng phép thử từ chính máy
server để kết luận firewall đã thông**.

Mọi lệnh dưới đây cần **PowerShell mở bằng Run as Administrator**. Mở bằng cửa sổ
thường thì chúng im lặng không làm gì.

### 4.1. Xem có rule nào đang chặn `node.exe`

```powershell
Get-NetFirewallRule -Direction Inbound | Where-Object { $_.DisplayName -match 'node' -and $_.Action -eq 'Block' } | Select-Object DisplayName, Profile, Enabled
```

Trình cài Node hay tạo sẵn hai rule Block (một TCP, một UDP) nếu lần đầu chạy
server có người bấm **Cancel** ở hộp thoại *"Windows Defender Firewall has blocked
some features of Node.js"*.

### 4.2. Có thì phải xoá

```powershell
Get-NetFirewallRule -DisplayName 'Node.js JavaScript Runtime' | Where-Object Action -eq 'Block' | Remove-NetFirewallRule
```

> **Không thể bù bằng rule Allow.** Windows Firewall không xét theo thứ tự tạo —
> rule Block luôn thắng rule Allow, dù Allow tạo sau. Đây là lý do nhiều người
> thêm rule Allow rồi vẫn không vào được và ngồi gỡ hàng giờ.

### 4.3. Mở cổng 5000

```powershell
New-NetFirewallRule -DisplayName 'DatVietSo 5000' -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow -Profile Any -RemoteAddress LocalSubnet
```

`-RemoteAddress LocalSubnet` giới hạn chỉ máy trong cùng mạng nội bộ, không mở ra
Internet. `-Profile Any` để đúng với mọi hạng mạng — xem lưu ý dưới.

> **Đừng dùng `-Profile Private` một mình.** Windows gán mỗi mạng một hạng
> (Public / Private / Domain), và mạng Wi-Fi mặc định thường là **Public**, nên
> rule chỉ cho Private sẽ không có tác dụng. Xem hạng mạng hiện tại:
>
> ```powershell
> Get-NetConnectionProfile | Select-Object InterfaceAlias, NetworkCategory
> ```

### 4.4. Nếu chạy chế độ dev hai cổng

Mở thêm 5173 y hệt. Cách chạy ở mục 5 chỉ cần cổng 5000.

```powershell
New-NetFirewallRule -DisplayName 'DatVietSo 5173' -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow -Profile Any -RemoteAddress LocalSubnet
```

---

## 5. Chạy hệ thống — một cổng duy nhất

Build frontend trước:

```powershell
cd frontend\typescript-version; npm run build
```

Rồi chạy backend:

```powershell
cd ..\..\backend; npm start
```

Backend tự phát hiện `dist/` và phục vụ luôn frontend, nên **chỉ có một cổng**
cần mở ra mạng. Log khởi động in ra đủ mọi địa chỉ máy khác gõ được:

```
Server is running on port 5000
  Local:   http://localhost:5000
  Network: http://192.168.4.214:5000
  MongoDB: Đã kết nối cơ sở dữ liệu
  Frontend: phục vụ từ dist/ — chỉ cần mở MỘT cổng ra ngoài
```

Thấy dòng `Frontend: chưa build` nghĩa là bước `npm run build` chưa chạy hoặc
chạy ở thư mục khác.

### Dùng `npm start`, đừng `npm run dev`

| | `npm start` | `npm run dev` |
|---|---|---|
| Tiến trình | 1 (node) | 2 (nodemon + vite) |
| Cổng phải mở | 5000 | 5000 và 5173 |
| Sửa file | không ảnh hưởng | tự restart, ngắt người đang dùng |
| Bundle | đã nén | chưa nén, tải chậm hơn |

### Sau khi build lại frontend

`npm start` đọc `dist/` theo từng request nên **không cần** khởi động lại backend
sau khi build lại, trừ khi trước đó `dist/` chưa tồn tại — lúc đó phải restart để
backend nhận ra là đã có frontend.

---

## 6. Để máy server chạy ổn định lâu dài

### 6.1. Cố định IP hoặc dùng tên máy

Nếu VLAN cấp IP động, địa chỉ máy server có thể đổi sau khi reboot và người dùng
phải được thông báo URL mới. Hai cách:

- **Nhờ IT khách đặt IP tĩnh** (hoặc DHCP reservation theo MAC) cho máy server.
  Cách này chắc nhất.
- **Dùng tên máy thay vì IP** — Windows phân giải tên trong mạng nội bộ, nên URL
  sống qua việc đổi IP:

```powershell
hostname
```

Giả sử ra `DESKTOP-RP3G9AF` thì URL phát cho người dùng là
`http://DESKTOP-RP3G9AF:5000`. Thử trên một máy khác trước khi phát rộng — có
mạng chặn phân giải tên nội bộ, lúc đó phải dùng IP.

### 6.2. Chống máy ngủ

Windows sleep hay hibernate là cả hệ thống tắt theo. Đặt không bao giờ ngủ khi
cắm điện:

```powershell
powercfg /change standby-timeout-ac 0
```

```powershell
powercfg /change hibernate-timeout-ac 0
```

Màn hình thì tắt được, không ảnh hưởng gì:

```powershell
powercfg /change monitor-timeout-ac 10
```

### 6.3. Tự khởi động lại khi crash hoặc reboot

Chạy tay bằng `npm start` thì server tắt khi đóng cửa sổ terminal, và không tự
lên lại sau khi máy reboot. Dùng `pm2`:

```powershell
npm install -g pm2 pm2-windows-startup
```

```powershell
cd backend; pm2 start server.js --name datvietso
```

```powershell
pm2 save; pm2-startup install
```

Sau đó xem trạng thái và log bằng:

```powershell
pm2 status
```

```powershell
pm2 logs datvietso --lines 50
```

> Phần `pm2` này **chưa được kiểm chứng trên máy thật** trong dự án — hãy thử và
> xác nhận nó sống qua một lần reboot trước khi giao máy cho khách. Nếu khách có
> quy trình riêng (Windows Service, Task Scheduler, NSSM) thì dùng theo họ.

---

## 7. Kiểm tra sau khi cài

Chạy **trên một máy khác**, không phải trên máy server — kiểm tra từ chính máy
server sẽ qua loopback và không chứng minh được firewall đã thông.

| Thử | Mong đợi |
|---|---|
| Mở `http://<IP máy server>:5000` | Ra trang đăng nhập |
| Đăng nhập `DVS-001` / `123456` | Vào được dashboard |
| Mở menu Trò chuyện, gửi một tin | Tin hiện ngay, không cần F5 (Socket.IO đã thông) |
| Gửi một ảnh trong chat | Ảnh hiện được (upload và `/uploads` đã thông) |
| Mở trên máy thứ hai, gửi tin qua lại | Hai bên thấy tin của nhau tức thì |

Bước gửi ảnh và gửi tin realtime là quan trọng nhất: chúng dùng đường khác với
API thường (`/uploads` và WebSocket), nên vào được trang chủ chưa chứng minh được
cả hệ thống thông.

Kiểm tra nhanh từ dòng lệnh của máy khác:

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" http://<IP máy server>:5000/api/config
```

Ra `200` là backend thông. Ra `000` hoặc treo là firewall hoặc đường mạng.

---

## 8. Gặp lỗi

| Hiện tượng | Nguyên nhân thường gặp |
|---|---|
| Máy server vào được, máy khác không | Firewall — mục 4. Kiểm cả rule Block |
| Máy cùng VLAN vào được, VLAN khác không | Định tuyến giữa VLAN, việc của thiết bị mạng khách |
| `MongoServerSelectionError` | Docker chưa chạy, hoặc chưa `docker compose up -d` |
| `Thiếu MONGO_URI trong .env` | Chưa chạy `npm run setup` — mục 2 |
| `Thiếu ASSET_SECRET_KEY` | Chưa chạy `npm run setup` — mục 2 |
| `EADDRINUSE: port 5000` | Còn tiến trình cũ: `netstat -ano \| findstr :5000` rồi `taskkill /PID <pid> /F` |
| Log in `Frontend: chưa build` | Chưa `npm run build` ở `frontend/typescript-version` |
| Trang trắng, không có dữ liệu | Chưa `npm run seed:all` — mục 3 |
| Chat không realtime, phải F5 mới thấy tin | Đang chạy dev mà vite chưa khởi động lại sau khi sửa `vite.config.ts` |
| Mọi API trả 401 kèm `gate: true` | `GATE_PASSWORD` đang có giá trị — để trống trong mạng nội bộ |
| URL theo tên máy không ra, theo IP thì được | Mạng chặn phân giải tên nội bộ, dùng IP và đặt IP tĩnh |

---

## 9. Cảnh báo bảo mật trước khi giao máy

Tầng đăng nhập hiện là **bản tạm, chưa dùng thật được**:

- Token có dạng `dvs_token_<userId>_<timestamp>` và **chưa có chữ ký** — sửa chuỗi
  là đăng nhập thành người khác.
- Mật khẩu mặc định của mọi tài khoản mẫu là `123456`.

Nghĩa là **đừng mở hệ thống này ra Internet**, và trong mạng nội bộ chỉ nên dùng
với nhóm người đã tin được. Trước khi dùng thật cần ký token (JWT) và buộc đổi
mật khẩu lần đầu. Xem mục "Cảnh báo bảo mật" trong `README.md` và mục 4 của
`backend/tests/BAO-CAO-KIEM-THU.md`.

---

## 10. Tra cứu cấu hình

### Toàn bộ biến trong `backend/.env`

| Biến | Bắt buộc | Mặc định | Việc |
|---|---|---|---|
| `MONGO_URI` | **Có** | — | Chuỗi kết nối MongoDB. Thiếu thì backend dừng ngay với `Thiếu MONGO_URI trong .env` |
| `ASSET_SECRET_KEY` | **Có** | — | Khoá AES-256-GCM (64 ký tự hex) mã hoá key bản quyền và mật khẩu tài khoản dùng chung. `npm run setup` tự sinh |
| `MONGO_DB` | Không | `datvietso` | Tên database |
| `PORT` | Không | `5000` | Cổng backend phục vụ API, Socket.IO, `/uploads` và trang web |
| `DEMO_MODE` | Không | `false` | `true` tắt hai endpoint không nên mở ra Internet: `/api/auth/demo-accounts` (trả cả mật khẩu mặc định) và endpoint giải mã key bản quyền |
| `GATE_PASSWORD` | Không | trống | Mã truy cập đặt **trước** trang đăng nhập. Để trống = tắt. Chỉ cần khi mở ra Internet |
| `PUBLIC_URL` | Không | trống | Tiền tố cho URL tệp tải lên. Để trống thì URL là đường dẫn tương đối `/uploads/<file>` — **đúng cho mạng LAN**, đừng điền |
| `MAX_UPLOAD_MB` | Không | `25` | Giới hạn dung lượng một tệp tải lên |
| `ASSET_CRON_HOUR` | Không | `8` | Giờ chạy cron quét hạn bảo hành / bản quyền |

Bốn biến chỉ dùng cho bộ kiểm thử, không cần đặt khi chạy thật:
`TEST_HOST` · `TEST_PORT` · `PERF_SAMPLES` / `PERF_WARMUP` (số lần đo hiệu năng) ·
`CONC_LEVELS` / `CONC_ROUNDS` (mức và số vòng kiểm tra đồng thời).

### Biến của frontend

Đặt trong `frontend/typescript-version/.env` nếu cần:

| Biến | Mặc định | Việc |
|---|---|---|
| `VITE_API_URL` | trống | Địa chỉ backend. **Để trống** thì frontend gọi API cùng origin với trang đang mở — đây là lý do không phải sửa IP. Chỉ điền khi backend nằm ở máy khác |
| `VITE_BACKEND_PORT` | đọc từ `backend/.env` | Cổng để vite proxy trỏ sang khi chạy chế độ dev. Tự đọc `PORT` trong `backend/.env`, không cần đặt |

> Điền `VITE_API_URL` một địa chỉ cố định là **làm hỏng** khả năng chạy đa máy:
> mọi máy sẽ gọi về đúng địa chỉ đó thay vì địa chỉ chúng đang mở.

### Các cổng hệ thống dùng

| Cổng | Tiến trình | Lắng nghe ở | Mở ra VLAN? |
|---|---|---|---|
| **5000** | backend Node (`npm start`) | `0.0.0.0` | **Có** — cổng duy nhất cần mở |
| 5173 | vite dev server (`npm run dev`) | `0.0.0.0` | Chỉ khi chạy chế độ dev |
| 27017 | MongoDB trong Docker | `127.0.0.1` | **Không** — đừng mở |

Cổng 5000 gánh hết: API (`/api/*`), Socket.IO (`/socket.io/`), tệp tải lên
(`/uploads/*`) và trang web (`dist/`). Vì vậy chạy `npm start` thì chỉ phải mở
một cổng.

Xem cổng nào đang bị chiếm:

```powershell
netstat -ano | findstr ":5000 :5173"
```

### Các lệnh npm

Chạy trong `backend/`:

| Lệnh | Việc |
|---|---|
| `npm run setup` | Tạo `backend/.env` từ `.env.example`, tự sinh `ASSET_SECRET_KEY`. Chạy lại vô hại |
| `npm start` | Chạy backend ở chế độ phục vụ — **dùng cái này trên máy khách** |
| `npm run dev` | Chạy backend có tự khởi động lại khi sửa code |
| `npm run migrate` | Cập nhật schema và index |
| `npm run seed:all` | Nạp lại dữ liệu mẫu từ đầu (xoá dữ liệu cũ) |
| `npm run enrich` | Thêm dữ liệu nghiệp vụ lên dữ liệu đã có |
| `npm test` | Chạy bộ kiểm thử |

Chạy ở thư mục gốc:

| Lệnh | Việc |
|---|---|
| `npm run setup` | Cài thư viện cho cả backend và frontend |
| `npm run seed` · `npm run migrate` | Gọi lệnh tương ứng của backend |
| `npm run migrate:fresh` | Dựng lại database từ đầu |
| `npm run dev:backend` · `npm run dev:frontend` | Chạy từng phần ở chế độ dev |

Build frontend — chạy trong `frontend/typescript-version/`:

```powershell
npm run build
```

Kết quả ra `frontend/typescript-version/dist/`, backend tự phục vụ thư mục này.

---

## Tài liệu liên quan

| File | Nội dung |
|---|---|
| `README.md` | Cài trên máy mới, lệnh hay dùng |
| `MONGODB.md` | Kiến trúc collection, quy ước dữ liệu, nợ kỹ thuật |
| `backend/tests/BAO-CAO-KIEM-THU.md` | Báo cáo kiểm thử, tốc độ, chịu tải, các điểm cần lưu ý |
| `Docs/README.md` | Mục lục toàn bộ tài liệu |
| `Docs/chuc-nang/` | Mô tả từng chức năng và các thao tác, mỗi chức năng một file |
| `Docs/tai-khoan-mau.md` | Tài khoản mẫu để đăng nhập thử |
| `Docs/huong-dan-su-dung-quan-ly-tai-san.md` | Hướng dẫn thao tác phân hệ tài sản |
