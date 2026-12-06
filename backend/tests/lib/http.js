/**
 * Client HTTP có đo thời gian, dùng cho toàn bộ bộ kiểm thử.
 *
 * Dùng `http` lõi chứ không phải fetch() để:
 *   - đo được thời gian thật từ lúc gửi tới lúc nhận xong body
 *   - tái dùng kết nối qua Agent keepAlive, nếu không thì mỗi request tốn thêm
 *     một lần bắt tay TCP và số đo hiệu năng sẽ toàn là chi phí mở kết nối
 */
const http = require('http');
const os = require('os');
const { gateToken, COOKIE } = require('../../middleware/gate');
const { signJwt } = require('../../services/authCrypto');

function localIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !String(net.address).startsWith('169.254')) return net.address;
    }
  }

  return '127.0.0.1';
}

const HOST = process.env.TEST_HOST || '127.0.0.1';
const PORT = Number(process.env.TEST_PORT || process.env.PORT || 5000);
const BASE = `http://${HOST}:${PORT}`;

// Agent riêng, nhiều socket: bộ test đồng thời cần mở song song thật, nếu để
// maxSockets mặc định thì request xếp hàng và số đo "đồng thời" là giả.
const agent = new http.Agent({ keepAlive: true, maxSockets: 256, maxFreeSockets: 64 });

/** Cookie cổng vào, nếu .env có GATE_PASSWORD. Không in mật khẩu ra đâu cả. */
function gateCookie() {
  const pw = String(process.env.GATE_PASSWORD || '').trim();

  return pw ? `${COOKIE}=${gateToken(pw)}` : null;
}

/**
 * Gửi một request.
 * @returns {Promise<{status:number, data:any, raw:string, ms:number, headers:object}>}
 */
function request(path, options = {}) {
  const method = options.method || 'GET';
  const headers = { ...(options.headers || {}) };
  let body = options.body;

  if (body !== undefined && body !== null && typeof body === 'object') {
    body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const gc = gateCookie();
  if (gc) headers.cookie = headers.cookie ? `${headers.cookie}; ${gc}` : gc;

  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const req = http.request(
      `${BASE}${path}`,
      { method, headers, agent, timeout: options.timeout || 30000 },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const ms = Number(process.hrtime.bigint() - t0) / 1e6;
          const raw = Buffer.concat(chunks).toString('utf8');
          let data = raw;
          try { data = JSON.parse(raw); } catch (e) { /* để nguyên chuỗi */ }
          resolve({ status: res.statusCode, data, raw, ms, headers: res.headers, bytes: Buffer.byteLength(raw) });
        });
      },
    );
    req.on('error', (err) => {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      resolve({ status: 0, data: null, raw: '', ms, error: err.message, headers: {}, bytes: 0 });
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    if (body !== undefined && body !== null) req.write(body);
    req.end();
  });
}

const get = (p, o = {}) => request(p, { ...o, method: 'GET' });
const post = (p, body, o = {}) => request(p, { ...o, method: 'POST', body });
const put = (p, body, o = {}) => request(p, { ...o, method: 'PUT', body });
const patch = (p, body, o = {}) => request(p, { ...o, method: 'PATCH', body });
const del = (p, o = {}) => request(p, { ...o, method: 'DELETE' });

/** Token JWT HS256 ký thật cho kiểm thử. */
const tokenFor = (userId) => signJwt({ sub: String(userId) });

/** Đợi backend sẵn sàng. */
async function waitReady(tries = 20, delayMs = 500) {
  for (let i = 0; i < tries; i++) {
    const r = await get('/api/config');
    if (r.status === 200) return r.data;
    await new Promise((s) => setTimeout(s, delayMs));
  }

  return null;
}

/** Thống kê độ trễ: trung bình, trung vị, p95, p99, min, max. */
function stats(samples) {
  const xs = samples.filter((x) => typeof x === 'number' && Number.isFinite(x)).slice().sort((a, b) => a - b);
  if (!xs.length) return { n: 0, avg: 0, p50: 0, p90: 0, p95: 0, p99: 0, min: 0, max: 0 };
  const at = (q) => xs[Math.min(xs.length - 1, Math.max(0, Math.ceil(q * xs.length) - 1))];

  return {
    n: xs.length,
    avg: xs.reduce((a, b) => a + b, 0) / xs.length,
    p50: at(0.5), p90: at(0.9), p95: at(0.95), p99: at(0.99),
    min: xs[0], max: xs[xs.length - 1],
  };
}

const ms = (v) => `${Number(v).toFixed(1)}ms`;

module.exports = {
  BASE, HOST, PORT, localIp, request, get, post, put, patch, del,
  tokenFor, waitReady, stats, ms, agent, gateCookie,
};
