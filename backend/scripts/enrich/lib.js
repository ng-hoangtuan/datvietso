/**
 * Hộp dụng cụ dùng chung cho bộ script làm giàu dữ liệu (scripts/seed_enrich.js).
 *
 * Mọi số ngẫu nhiên đi qua mulberry32 có seed cố định, nên chạy lại script cho
 * ra đúng bộ dữ liệu cũ — kết quả kiểm thử giữa các lần so sánh được với nhau.
 */
const { Decimal128 } = require('mongodb');

// --- Tham số dòng lệnh -----------------------------------------------------
const argv = process.argv.slice(2);
const argOf = (name, dflt) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));

  return hit ? hit.split('=')[1] : dflt;
};
const SCALE = Math.max(0.2, Number(argOf('scale', '1')) || 1);
const KEEP = argv.includes('--keep');
const QUIET = argv.includes('--quiet');

const n = (base) => Math.max(1, Math.round(base * SCALE));
const log = QUIET ? () => {} : (...a) => console.log(...a);

// --- Số giả ngẫu nhiên có seed --------------------------------------------
let _s = 0x9e3779b9;
function rnd() {
  _s |= 0; _s = (_s + 0x6D2B79F5) | 0;
  let t = Math.imul(_s ^ (_s >>> 15), 1 | _s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;
const shuffled = (arr) => arr.map((v) => [rnd(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const pickN = (arr, k) => shuffled(arr).slice(0, Math.max(0, Math.min(k, arr.length)));

// --- Thời gian & tiền ------------------------------------------------------
const NOW = new Date();
const DAY = 86400000;
const dAgo = (d) => new Date(NOW.getTime() - d * DAY);
const dAhead = (d) => new Date(NOW.getTime() + d * DAY);
const atHour = (date, h, m = 0) => { const x = new Date(date); x.setHours(h, m, 0, 0); return x; };
const ymd = (d) => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };
const money = (v) => Decimal128.fromString(String(Math.round(Number(v) || 0)));
const vnd = (v) => `${Number(v).toLocaleString('vi-VN')} ₫`;
const avatar = (s) => `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(s)}`;
const pad = (v, w) => String(v).padStart(w, '0');

// --- Từ điển tiếng Việt ----------------------------------------------------
const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Đinh', 'Tạ', 'Mai', 'Trương'];
const DEM_NAM = ['Văn', 'Hữu', 'Đức', 'Minh', 'Quốc', 'Thanh', 'Anh', 'Xuân', 'Bá', 'Tiến', 'Hoàng', 'Gia'];
const DEM_NU = ['Thị', 'Ngọc', 'Thanh', 'Minh', 'Thu', 'Hoài', 'Diệu', 'Khánh', 'Bảo', 'Phương', 'Mai', 'Hồng'];
const TEN_NAM = ['Hùng', 'Dũng', 'Nam', 'Sơn', 'Tuấn', 'Khang', 'Long', 'Phúc', 'Trí', 'Bình', 'Kiên', 'Đạt', 'Huy', 'Lâm', 'Thắng', 'Vinh', 'Cường', 'Hiếu', 'Quân', 'Tùng', 'Nghĩa', 'Duy', 'Khánh', 'Toàn'];
const TEN_NU = ['Lan', 'Hoa', 'Hương', 'Linh', 'Trang', 'Thảo', 'Nhung', 'Yến', 'Ngân', 'Quyên', 'Hạnh', 'Vân', 'Tâm', 'Nga', 'Loan', 'Trâm', 'Chi', 'Dung', 'Oanh', 'Hiền', 'My', 'Thuỷ', 'Như', 'Ánh'];

const KHONG_DAU = (s) => String(s)
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .toLowerCase().replace(/[^a-z0-9]+/g, '');

function fullName(gender) {
  const ho = pick(HO);
  const dem = gender === 'MALE' ? pick(DEM_NAM) : pick(DEM_NU);
  const ten = gender === 'MALE' ? pick(TEN_NAM) : pick(TEN_NU);

  return { ho, dem, ten, full: `${ho} ${dem} ${ten}` };
}

const TINH = ['TP. Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng', 'Bình Dương', 'Hải Phòng', 'Cần Thơ', 'Đồng Nai', 'Bắc Ninh', 'Quảng Ninh', 'Khánh Hoà'];
const QUAN_HCM = ['Quận 1', 'Quận 3', 'Quận 7', 'Quận 10', 'Quận Bình Thạnh', 'Quận Phú Nhuận', 'Quận Tân Bình', 'Quận Gò Vấp', 'TP. Thủ Đức'];
const DUONG = ['Nguyễn Huệ', 'Lê Lợi', 'Hai Bà Trưng', 'Cách Mạng Tháng 8', 'Nguyễn Thị Minh Khai', 'Trần Hưng Đạo', 'Điện Biên Phủ', 'Phan Xích Long', 'Hoàng Văn Thụ', 'Nguyễn Văn Trỗi'];
const diaChi = () => `Số ${ri(1, 399)} ${pick(DUONG)}, ${pick(QUAN_HCM)}, ${pick(TINH)}`;

const NGANH = [
  'Công nghệ thông tin & Viễn thông', 'Tài chính - Ngân hàng', 'Bảo hiểm',
  'Sản xuất & Chế tạo', 'Logistics & Vận tải', 'Bán lẻ & Phân phối',
  'Bất động sản & Xây dựng', 'Y tế & Dược phẩm', 'Giáo dục & Đào tạo',
  'Nông nghiệp công nghệ cao', 'Năng lượng & Môi trường', 'Du lịch & Khách sạn',
];
const CTY_LOAI = ['Công Ty Cổ Phần', 'Công Ty TNHH', 'Tập Đoàn', 'Công Ty TNHH MTV'];
const CTY_TEN = [
  'Sao Mai', 'An Gia Phát', 'Thiên Long Việt', 'Đại Nam', 'Minh Phú', 'Hoà Bình Xanh',
  'Tân Hiệp Thành', 'Phương Đông', 'Việt Thắng', 'Kim Long', 'Đông Dương', 'Bách Việt',
  'Hồng Hà', 'Trường Thịnh', 'Nam Việt', 'Thành Đạt', 'Phú Cường', 'Đại Việt Tiến',
  'An Khang', 'Vạn Xuân', 'Tiến Phát', 'Quang Minh', 'Hải Đăng', 'Sông Hồng',
  'Mekong Delta', 'Trí Việt', 'Hoàng Gia', 'Bình An', 'Nhật Quang', 'Thiên Phú',
  'Lạc Việt', 'Tâm Phát', 'Đất Mới', 'Khởi Nguyên', 'Vinh Quang', 'Hồng Phát',
];
const CTY_HAU = ['Group', 'Holdings', 'Corp', 'Solutions', 'Technology', 'Industries', 'Invest', 'Trading'];

// --- Ghi theo lô -----------------------------------------------------------
/**
 * Đọc errInfo của lỗi 121 và nói ra ĐÚNG trường nào sai.
 *
 * MongoDB chỉ trả "Document failed validation" trong errmsg; chi tiết nằm sâu
 * trong errInfo.details.schemaRulesNotSatisfied. Không bóc ra thì mỗi lần sai
 * một trường phải đi dò bằng tay.
 */
function explainValidation(errInfo, depth = 0) {
  if (!errInfo || depth > 6) return [];
  const out = [];
  const walk = (node, pathPrefix) => {
    if (!node || depth > 6) return;
    for (const rule of node.schemaRulesNotSatisfied || []) {
      if (rule.operatorName === 'properties') {
        for (const p of rule.propertiesNotSatisfied || []) {
          const where = pathPrefix ? `${pathPrefix}.${p.propertyName}` : p.propertyName;
          for (const d of p.details || []) {
            if (d.propertiesNotSatisfied || d.schemaRulesNotSatisfied) {
              walk(d, where);
              for (const p2 of d.propertiesNotSatisfied || []) {
                out.push(`${where}.${p2.propertyName} (${(p2.details || [])[0]?.operatorName || '?'})`);
              }
            } else {
              const got = 'consideredValue' in d ? ` = ${JSON.stringify(d.consideredValue)}` : '';
              out.push(`${where} ${d.operatorName}${got}`);
            }
          }
        }
      } else if (rule.operatorName === 'required') {
        out.push(`thiếu trường bắt buộc: ${(rule.missingProperties || []).join(', ')}`);
      } else if (rule.operatorName === 'items' || rule.operatorName === 'bsonType') {
        for (const d of rule.details || []) walk(d, pathPrefix);
        if (!(rule.details || []).length) out.push(`${pathPrefix || '(gốc)'} ${rule.operatorName}`);
      }
    }
    for (const it of node.details || []) walk(it, pathPrefix);
  };
  walk(errInfo.details || errInfo, '');

  return [...new Set(out)];
}

/**
 * insertMany theo lô 500, ordered:false. Doc nào bị validator từ chối thì in
 * cảnh báo kèm TÊN TRƯỜNG sai chứ không làm đổ cả script — nhờ vậy một trường
 * sai không che mất 10.000 doc còn lại.
 */
async function bulkInsert(coll, docs, label) {
  if (!docs || !docs.length) { log(`  · ${String(label).padEnd(24)}      0 doc`); return 0; }
  const CH = 500;
  let ok = 0;
  let rejected = 0;
  let firstErr = '';
  for (let i = 0; i < docs.length; i += CH) {
    const slice = docs.slice(i, i + CH);
    try {
      const r = await coll.insertMany(slice, { ordered: false });
      ok += r.insertedCount;
    } catch (err) {
      ok += (err.result && (err.result.nInserted ?? err.result.insertedCount)) || 0;
      const we = err.writeErrors || (err.result && err.result.writeErrors) || [];
      rejected += we.length || 1;
      if (!firstErr) {
        const e0 = we[0];
        const info = (e0 && (e0.errInfo || (e0.err && e0.err.errInfo))) || err.errInfo;
        const why = explainValidation(info);
        firstErr = why.length
          ? why.join('; ')
          : (e0 && (e0.errmsg || (e0.err && e0.err.errmsg))) || err.message;
      }
    }
  }
  if (rejected) console.warn(`  ! ${label}: ${rejected} doc bị từ chối — ${String(firstErr).slice(0, 300)}`);
  log(`  ✔ ${String(label).padEnd(24)} ${String(ok).padStart(6)} doc`);

  return ok;
}

/** Xoá sạch nhiều collection (bỏ qua khi chạy --keep). */
async function wipe(db, names) {
  if (KEEP) return;
  for (const nm of names) {
    try { await db.collection(nm).deleteMany({}); } catch (e) { /* chưa tồn tại */ }
  }
}

module.exports = {
  SCALE, KEEP, QUIET, n, log,
  rnd, ri, pick, pickN, chance, shuffled,
  NOW, DAY, dAgo, dAhead, atHour, ymd, money, vnd, avatar, pad,
  HO, TEN_NAM, TEN_NU, fullName, KHONG_DAU, diaChi,
  TINH, QUAN_HCM, NGANH, CTY_LOAI, CTY_TEN, CTY_HAU,
  bulkInsert, wipe, explainValidation,
};
