/**
 * Lớp bảo mật tầng HTTP (Stage 1 Hardening) — không dùng dependency ngoài.
 *
 * Gồm:
 *   1. securityHeaders(): gắn bộ HTTP Security Headers chuẩn (tự kích hoạt HSTS
 *      khi đứng sau Reverse Proxy HTTPS / Caddy / Nginx).
 *   2. createRateLimiter(): chống brute-force đăng nhập, spam upload, dò key.
 *   3. parseAllowedOrigins() + corsOriginChecker(): kiểm soát CORS whitelist.
 *   4. isSafeUploadFilename(): chặn upload file HTML/SVG/JS/EXE chống Stored XSS.
 */
const path = require('path');

/** Các phần mở rộng tệp được phép tải lên hệ thống. */
const SAFE_UPLOAD_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.txt', '.csv', '.md', '.rtf', '.odt', '.ods',
  '.zip', '.rar', '.7z',
  '.mp4', '.webm', '.mp3', '.wav', '.m4a',
]);

/** Các đuôi tuyệt đối cấm vì có thể thực thi mã hoặc Stored XSS. */
const BLOCKED_UPLOAD_EXTS = new Set([
  '.html', '.htm', '.xhtml', '.svg', '.svgz',
  '.js', '.mjs', '.cjs', '.ts', '.jsx', '.tsx',
  '.exe', '.msi', '.bat', '.cmd', '.ps1', '.sh', '.vbs', '.dll',
  '.php', '.phtml', '.jsp', '.asp', '.aspx',
]);

const INLINE_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico']);

function isSafeUploadFilename(filename) {
  const ext = path.extname(String(filename || '')).toLowerCase();
  if (!ext || BLOCKED_UPLOAD_EXTS.has(ext)) return false;
  return SAFE_UPLOAD_EXTS.has(ext);
}

function isInlineImage(filePath) {
  return INLINE_IMAGE_EXTS.has(path.extname(String(filePath || '')).toLowerCase());
}

/**
 * Middleware gắn HTTP Security Headers chuẩn OWASP.
 * HSTS chỉ bật khi request thực sự đi qua HTTPS (trực tiếp hoặc sau Reverse Proxy)
 * để không làm kẹt trình duyệt khi đang chạy HTTP nội bộ trong giai đoạn chưa gắn domain.
 */
function securityHeaders() {
  return function applySecurityHeaders(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');

    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (req.secure || forwardedProto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    next();
  };
}

/**
 * Đọc danh sách ALLOWED_ORIGINS từ .env (phân cách bằng dấu phẩy).
 * Nếu bỏ trống -> trả null (cho phép cùng origin / LAN trong giai đoạn chưa gắn domain).
 */
function parseAllowedOrigins() {
  const raw = String(process.env.ALLOWED_ORIGINS || '').trim();
  if (!raw) return null;
  const set = new Set(
    raw.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean),
  );
  return set.size > 0 ? set : null;
}

function createCorsOriginHandler() {
  const allowed = parseAllowedOrigins();
  if (!allowed) return true; // Mạng nội bộ / chưa khai ALLOWED_ORIGINS

  return function checkOrigin(origin, callback) {
    // Request không có Origin (curl, mobile, same-origin server-side) vẫn hợp lệ
    if (!origin) return callback(null, true);
    const normalized = String(origin).replace(/\/+$/, '');
    if (allowed.has(normalized)) return callback(null, true);
    return callback(new Error(`Origin không nằm trong danh sách cho phép: ${origin}`));
  };
}

/**
 * Bộ giới hạn tần suất (Rate Limiter) gọn nhẹ trong RAM, có tự dọn rác định kỳ.
 *
 * @param {object} opts
 * @param {number} opts.windowMs   khung thời gian (ms)
 * @param {number} opts.max        số lượt tối đa trong khung
 * @param {string} [opts.message]  thông báo lỗi trả về khi vượt ngưỡng
 * @param {(req: any) => string} [opts.keyGenerator]
 * @param {boolean} [opts.skipSuccessfulRequests=false]
 */
function createRateLimiter(opts) {
  const windowMs = Number(opts.windowMs || 15 * 60 * 1000);
  const max = Number(opts.max || 60);
  const message = opts.message || 'Quá nhiều yêu cầu, vui lòng thử lại sau ít phút.';
  const keyGenerator = opts.keyGenerator || ((req) => String(req.ip || req.socket?.remoteAddress || 'unknown'));
  const skipSuccessfulRequests = !!opts.skipSuccessfulRequests;

  const hits = new Map(); // key -> { count, resetAt }

  // Tự dọn các key đã hết hạn mỗi 5 phút; .unref() để không cản graceful shutdown
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits.entries()) {
      if (v.resetAt <= now) hits.delete(k);
    }
  }, Math.min(windowMs, 5 * 60 * 1000));
  if (typeof sweep.unref === 'function') sweep.unref();

  const middleware = function rateLimitMiddleware(req, res, next) {
    const key = keyGenerator(req);
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    if (entry.count >= max) {
      const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: message,
        retryAfterSeconds: retrySec,
      });
    }

    if (!skipSuccessfulRequests) {
      entry.count += 1;
      return next();
    }

    // Chỉ tính các request thất bại (4xx/5xx) — phù hợp cho /api/auth/login
    res.on('finish', () => {
      if (res.statusCode >= 400) {
        entry.count += 1;
      } else {
        hits.delete(key);
      }
    });
    return next();
  };

  middleware.reset = () => hits.clear();
  return middleware;
}

module.exports = {
  securityHeaders,
  createRateLimiter,
  parseAllowedOrigins,
  createCorsOriginHandler,
  isSafeUploadFilename,
  isInlineImage,
  SAFE_UPLOAD_EXTS,
};
