/**
 * Client Socket.IO tối giản, viết trực tiếp trên WebSocket có sẵn của Node.
 *
 * Vì sao không dùng socket.io-client: backend chỉ có socket.io (phía server),
 * thêm một dependency chỉ để chạy test là nợ kỹ thuật không cần thiết. Giao
 * thức Engine.IO v4 trên WebSocket đủ đơn giản để nói trực tiếp:
 *
 *   server -> "0{sid,pingInterval,...}"   mở kết nối
 *   client -> "40"                        vào namespace "/"
 *   server -> "40{sid}"                   namespace đã nhận
 *   client -> "42[\"ten_su_kien\",data]"  gửi sự kiện
 *   server -> "42[\"ten_su_kien\",data]"  nhận sự kiện
 *   server -> "2"  /  client -> "3"       ping / pong giữ kết nối
 */
const { HOST, PORT } = require('./http');

class Sio {
  constructor(url) {
    this.url = url || `ws://${HOST}:${PORT}/socket.io/?EIO=4&transport=websocket`;
    this.ws = null;
    this.handlers = new Map();
    this.anyHandlers = [];
    this.connected = false;
    this.sid = null;
    this.log = [];
  }

  /** Mở kết nối và đợi tới khi vào được namespace. */
  connect(timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Hết thời gian chờ kết nối socket')), timeoutMs);
      this.ws = new WebSocket(this.url);

      this.ws.addEventListener('message', (ev) => {
        const raw = String(ev.data);
        this.log.push(raw.slice(0, 120));

        if (raw.startsWith('0')) {            // OPEN
          try { this.sid = JSON.parse(raw.slice(1)).sid; } catch (e) { /* bỏ qua */ }
          this.ws.send('40');

          return;
        }
        if (raw.startsWith('40')) {           // CONNECT namespace
          this.connected = true;
          clearTimeout(timer);
          resolve(this);

          return;
        }
        if (raw === '2') { this.ws.send('3'); return; }   // PING -> PONG

        if (raw.startsWith('42')) {           // EVENT
          let parsed;
          try { parsed = JSON.parse(raw.slice(2)); } catch (e) { return; }
          const [name, ...args] = parsed;
          const at = Date.now();
          for (const h of this.handlers.get(name) || []) h(...args);
          for (const h of this.anyHandlers) h(name, args[0], at);
        }
      });

      this.ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Không mở được WebSocket tới ' + this.url));
      });
      this.ws.addEventListener('close', () => { this.connected = false; });
    });
  }

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, []);
    this.handlers.get(event).push(fn);

    return this;
  }

  onAny(fn) { this.anyHandlers.push(fn); return this; }

  emit(event, data) {
    if (!this.ws || this.ws.readyState !== 1) throw new Error('Socket chưa mở');
    this.ws.send(`42${JSON.stringify(data === undefined ? [event] : [event, data])}`);

    return this;
  }

  /** Đợi một sự kiện, trả về { data, ms } hoặc null nếu quá hạn. */
  once(event, timeoutMs = 5000, filter = null) {
    return new Promise((resolve) => {
      const t0 = process.hrtime.bigint();
      const timer = setTimeout(() => resolve(null), timeoutMs);
      const fn = (data) => {
        if (filter && !filter(data)) return;
        clearTimeout(timer);
        const list = this.handlers.get(event) || [];
        const i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
        resolve({ data, ms: Number(process.hrtime.bigint() - t0) / 1e6 });
      };
      this.on(event, fn);
    });
  }

  close() {
    try { if (this.ws) this.ws.close(); } catch (e) { /* bỏ qua */ }
    this.connected = false;
  }
}

/** Mở kết nối và đăng ký user_online, như trình duyệt thật vẫn làm. */
async function connectAs(userId, timeoutMs = 8000) {
  const s = new Sio();
  await s.connect(timeoutMs);
  s.emit('user_online', String(userId));

  return s;
}

module.exports = { Sio, connectAs };
