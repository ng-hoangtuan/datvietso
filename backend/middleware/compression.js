/**
 * Middleware nén HTTP (Brotli `br` ưu tiên, fallback `gzip`) dùng hoàn toàn
 * module `zlib` lõi của Node.js — không cần cài thêm dependency ngoài.
 *
 * Nguyên tắc an toàn cho Express 5 + SPA + API:
 *   - Chỉ nén phản hồi có dữ liệu văn bản / JSON / JS / CSS / SVG (>= threshold).
 *   - Bỏ qua file đã nén sẵn (ảnh, video, PDF, XLSX, ZIP) và SSE (`text/event-stream`).
 *   - Bỏ qua HEAD / 204 / 304, hoặc khi client không gửi `Accept-Encoding`
 *     (giữ tương thích tuyệt đối với các script test dùng http.request thô).
 *   - Luôn gắn `Vary: Accept-Encoding` để cache/proxy không trả nhầm bản nén.
 *   - Dùng Brotli quality 4 / Gzip level 6 để cân bằng tối ưu giữa tỷ lệ nén
 *     (~75-85% cho JSON/JS/CSS) và CPU của tiến trình Node.js đơn luồng.
 */
const zlib = require('zlib');

const COMPRESSIBLE_RE = /^(text\/|application\/(json|javascript|ecmascript|xml|xhtml\+xml|wasm|vnd\.api\+json)|image\/svg\+xml)/i;
const NO_TRANSFORM_RE = /(?:^|,)\s*no-transform\s*(?:,|$)/i;

/** Chọn thuật toán nén phù hợp nhất từ header `Accept-Encoding`. */
function negotiateEncoding(header) {
  if (!header) return null;
  const raw = String(header).toLowerCase();

  const qualityOf = (enc) => {
    const m = raw.match(new RegExp(`(?:^|,|\\s)${enc}(?:\\s*;\\s*q\\s*=\\s*([0-9.]+))?`));
    if (!m) return 0;
    if (m[1] === undefined) return 1;
    const q = Number(m[1]);
    return Number.isFinite(q) ? q : 0;
  };

  const brQ = qualityOf('br');
  const gzipQ = qualityOf('gzip');
  if (brQ > 0 && brQ >= gzipQ) return 'br';
  if (gzipQ > 0) return 'gzip';
  if (brQ > 0) return 'br';
  return null;
}

/** Thêm `Accept-Encoding` vào header `Vary` mà không lặp giá trị cũ. */
function appendVary(res) {
  const existing = res.getHeader('Vary');
  if (!existing) {
    res.setHeader('Vary', 'Accept-Encoding');
    return;
  }
  const str = Array.isArray(existing) ? existing.join(', ') : String(existing);
  if (!/\baccept-encoding\b/i.test(str)) {
    res.setHeader('Vary', `${str}, Accept-Encoding`);
  }
}

function isCompressible(res) {
  const status = res.statusCode;
  if (status < 200 || status === 204 || status === 205 || status === 304) return false;
  if (res.getHeader('Content-Encoding')) return false;

  const cc = res.getHeader('Cache-Control');
  if (cc && NO_TRANSFORM_RE.test(String(cc))) return false;

  const ct = res.getHeader('Content-Type');
  if (!ct) return false;
  const mime = String(ct).split(';')[0].trim();
  if (mime === 'text/event-stream') return false;

  return COMPRESSIBLE_RE.test(mime);
}

function createCompressor(encoding, brotliQuality, gzipLevel) {
  if (encoding === 'br') {
    return zlib.createBrotliCompress({
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: brotliQuality },
    });
  }
  return zlib.createGzip({ level: gzipLevel });
}

function compressBuffer(buf, encoding, brotliQuality, gzipLevel, cb) {
  if (encoding === 'br') {
    zlib.brotliCompress(
      buf,
      { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: brotliQuality } },
      cb,
    );
  } else {
    zlib.gzip(buf, { level: gzipLevel }, cb);
  }
}

/**
 * Tạo middleware nén phản hồi Express.
 *
 * @param {object} [opts]
 * @param {number} [opts.threshold=1024]   chỉ nén khi body >= số byte này
 * @param {number} [opts.brotliQuality=4]  mức Brotli (0..11, 4 là điểm tối ưu web động)
 * @param {number} [opts.gzipLevel=6]      mức Gzip (1..9, 6 là cân bằng chuẩn)
 */
function createCompression(opts = {}) {
  const threshold = Number(opts.threshold ?? 1024);
  const brotliQuality = Number(opts.brotliQuality ?? 4);
  const gzipLevel = Number(opts.gzipLevel ?? 6);

  return function compressionMiddleware(req, res, next) {
    if (req.method === 'HEAD' || req.headers['x-no-compression']) return next();

    const encoding = negotiateEncoding(req.headers['accept-encoding']);
    if (!encoding) return next();

    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    let mode = 'pending'; // 'pending' | 'passthrough' | 'stream'
    let stream = null;
    const chunks = [];
    let bufferedBytes = 0;

    const toBuf = (chunk, enc) => {
      if (chunk == null) return null;
      return Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof enc === 'string' ? enc : 'utf8');
    };

    const startStream = () => {
      mode = 'stream';
      appendVary(res);
      res.setHeader('Content-Encoding', encoding);
      res.removeHeader('Content-Length');

      stream = createCompressor(encoding, brotliQuality, gzipLevel);
      stream.on('data', (d) => origWrite(d));
      stream.on('end', () => origEnd());
      stream.on('error', () => {
        if (!res.writableEnded) origEnd();
      });

      for (const c of chunks) stream.write(c);
      chunks.length = 0;
    };

    const startPassthrough = () => {
      mode = 'passthrough';
      for (const c of chunks) origWrite(c);
      chunks.length = 0;
    };

    res.write = function write(chunk, enc, cb) {
      if (typeof enc === 'function') { cb = enc; enc = undefined; }

      if (mode === 'passthrough') return origWrite(chunk, enc, cb);
      if (mode === 'stream') return stream.write(chunk, enc, cb);

      if (!isCompressible(res)) {
        startPassthrough();
        return origWrite(chunk, enc, cb);
      }

      const buf = toBuf(chunk, enc);
      if (buf && buf.length > 0) {
        chunks.push(buf);
        bufferedBytes += buf.length;
      }

      // Phản hồi lớn (file static / JSON lớn đang stream): bật nén stream ngay
      if (bufferedBytes >= threshold) {
        startStream();
      }
      if (cb) cb();
      return true;
    };

    res.end = function end(chunk, enc, cb) {
      if (typeof chunk === 'function') { cb = chunk; chunk = undefined; enc = undefined; }
      else if (typeof enc === 'function') { cb = enc; enc = undefined; }

      if (mode === 'passthrough') return origEnd(chunk, enc, cb);
      if (mode === 'stream') {
        if (chunk != null) stream.write(chunk, enc);
        stream.end();
        if (cb) res.once('finish', cb);
        return res;
      }

      // Chưa quyết định (toàn bộ body gửi gọn qua res.json / res.send / res.end)
      const lastBuf = toBuf(chunk, enc);
      if (lastBuf && lastBuf.length > 0) {
        chunks.push(lastBuf);
        bufferedBytes += lastBuf.length;
      }

      if (!isCompressible(res) || bufferedBytes < threshold) {
        mode = 'passthrough';
        if (chunks.length === 0) return origEnd(cb);
        const full = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
        chunks.length = 0;
        return origEnd(full, cb);
      }

      const full = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
      chunks.length = 0;
      mode = 'passthrough';

      compressBuffer(full, encoding, brotliQuality, gzipLevel, (err, compressed) => {
        if (res.writableEnded || res.destroyed) return;
        if (err || !compressed || compressed.length >= full.length) {
          // Nếu nén không giảm được dung lượng thì trả nguyên bản
          origEnd(full, cb);
          return;
        }
        if (!res.headersSent) {
          appendVary(res);
          res.setHeader('Content-Encoding', encoding);
          res.setHeader('Content-Length', compressed.length);
        }
        origEnd(compressed, cb);
      });

      return res;
    };

    next();
  };
}

module.exports = { createCompression, negotiateEncoding };
