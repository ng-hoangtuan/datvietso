/**
 * Tầng mật mã xác thực cho Đất Việt Số (Stage 2 Security) — 100% dùng `node:crypto` lõi.
 *
 *   1. Mật khẩu: băm bằng `scrypt` (N=16384, r=8, p=1, salt ngẫu nhiên 16 byte, key 64 byte),
 *      so sánh bằng `crypto.timingSafeEqual` chống timing attack.
 *      Định dạng lưu DB: `scrypt$<saltHex>$<hashHex>`.
 *   2. Phiên đăng nhập: JWT chuẩn RFC 7519 ký `HMAC-SHA256` (`HS256`), có `iat` & `exp`.
 *      Sửa bất kỳ 1 ký tự nào trong token đều bị từ chối ngay (401).
 *   3. Cookie phiên: `dvs_session` gắn cờ `HttpOnly; SameSite=Lax` (và tự gắn `Secure`
 *      khi đứng sau HTTPS / `COOKIE_SECURE=true`) để chống XSS đánh cắp token.
 */
const crypto = require('crypto');

const SESSION_COOKIE = 'dvs_session';
const DEFAULT_EXPIRES_SEC = Number(process.env.JWT_EXPIRES_HOURS || 12) * 3600;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const DUMMY_LEGACY_HASH = '$2a$10$abcdefghijklmnopqrstuv';

function b64urlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function b64urlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64');
}

/** Lấy khóa ký JWT từ JWT_SECRET (ưu tiên) hoặc dẫn xuất từ ASSET_SECRET_KEY. */
function getJwtSecret() {
  const explicit = String(process.env.JWT_SECRET || '').trim();
  if (explicit.length >= 32) return explicit;

  const assetKey = String(process.env.ASSET_SECRET_KEY || '').trim();
  if (assetKey.length >= 16) {
    return crypto.createHash('sha256').update(`dvs-jwt-signing:${assetKey}`).digest('hex');
  }
  throw new Error('Thiếu JWT_SECRET (hoặc ASSET_SECRET_KEY) trong backend/.env — chạy `npm run setup`');
}

function safeEqualBuf(a, b) {
  if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b) || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// 1. Mật khẩu (scrypt)
// ---------------------------------------------------------------------------
function isScryptHash(stored) {
  return typeof stored === 'string' && stored.startsWith('scrypt$');
}

function isDummyLegacyHash(stored) {
  return stored === DUMMY_LEGACY_HASH;
}

function hashPassword(plain) {
  const pw = String(plain || '');
  if (!pw) throw new Error('Mật khẩu không được để trống');
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pw, salt, 64, SCRYPT_PARAMS).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Kiểm tra mật khẩu nhập vào với chuỗi lưu trong DB.
 * Trả về `{ valid: boolean, needsUpgrade: boolean }`.
 */
function verifyPassword(plain, stored) {
  if (!plain || !stored || typeof stored !== 'string') {
    return { valid: false, needsUpgrade: false };
  }
  if (isDummyLegacyHash(stored)) {
    return { valid: false, needsUpgrade: true };
  }

  if (isScryptHash(stored)) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, expectedHex] = parts;
    try {
      const actual = crypto.scryptSync(String(plain), salt, 64, SCRYPT_PARAMS);
      const expected = Buffer.from(expectedHex, 'hex');
      return { valid: safeEqualBuf(actual, expected), needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Hỗ trợ nâng cấp mượt cho tài khoản plaintext cũ chưa chạy migration
  const ok = safeEqualBuf(Buffer.from(String(plain), 'utf8'), Buffer.from(stored, 'utf8'));
  return { valid: ok, needsUpgrade: ok };
}

// ---------------------------------------------------------------------------
// 2. Signed JWT (HS256)
// ---------------------------------------------------------------------------
function signJwt(payload, expiresInSec = DEFAULT_EXPIRES_SEC) {
  const now = Math.floor(Date.now() / 1000);
  const headerB64 = b64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const bodyB64 = b64urlEncode(JSON.stringify({
    ...payload,
    iat: now,
    exp: now + expiresInSec,
  }));
  const signingInput = `${headerB64}.${bodyB64}`;
  const sig = crypto.createHmac('sha256', getJwtSecret()).update(signingInput).digest();
  return `${signingInput}.${b64urlEncode(sig)}`;
}

function verifyJwt(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;

  const [headerB64, bodyB64, sigB64] = parts;
  try {
    const header = JSON.parse(b64urlDecode(headerB64).toString('utf8'));
    if (header.alg !== 'HS256') return null;

    const expectedSig = crypto
      .createHmac('sha256', getJwtSecret())
      .update(`${headerB64}.${bodyB64}`)
      .digest();
    const actualSig = b64urlDecode(sigB64);
    if (!safeEqualBuf(actualSig, expectedSig)) return null;

    const payload = JSON.parse(b64urlDecode(bodyB64).toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp <= now) return null;

    return payload;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 3. HttpOnly Session Cookie
// ---------------------------------------------------------------------------
function shouldUseSecureCookie(req) {
  if (String(process.env.COOKIE_SECURE || '').toLowerCase() === 'true') return true;
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return !!(req?.secure || proto === 'https');
}

function readCookie(req, name) {
  const raw = req?.headers?.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function setSessionCookie(res, req, token, maxAgeSec = DEFAULT_EXPIRES_SEC) {
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (shouldUseSecureCookie(req)) attrs.push('Secure');
  res.append('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res, req) {
  const attrs = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (shouldUseSecureCookie(req)) attrs.push('Secure');
  res.append('Set-Cookie', attrs.join('; '));
}

function readSessionCookie(req) {
  return readCookie(req, SESSION_COOKIE);
}

module.exports = {
  SESSION_COOKIE,
  DUMMY_LEGACY_HASH,
  isScryptHash,
  isDummyLegacyHash,
  hashPassword,
  verifyPassword,
  signJwt,
  verifyJwt,
  setSessionCookie,
  clearSessionCookie,
  readSessionCookie,
};
