/**
 * Chạy toàn bộ bộ kiểm thử trong một lần, dùng chung một kết nối MongoDB.
 *
 *   node tests/run.js              chạy tất cả
 *   node tests/run.js 1 2 3        chỉ chạy bộ 01, 02, 03
 *   node tests/run.js --fast       bỏ hai bộ nặng (06 hiệu năng, 07 tải)
 *
 * Cuối cùng in lại TOÀN BỘ mục FAIL và WARN để không phải cuộn lên đọc lại.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { Report, C } = require('./lib/report');
const H = require('./lib/http');

const SUITES = [
  ['01', 'Toàn vẹn dữ liệu', './01-data-integrity'],
  ['02', 'API nền tảng (đăng nhập, nhân sự, phân quyền)', './02-api-core'],
  ['03', 'API quản lý tài sản', './03-api-assets'],
  ['04', 'API CRM', './04-api-crm'],
  ['05', 'API trò chuyện, lịch, Kanban', './05-api-chat-calendar'],
  ['06', 'Tốc độ xử lý & phản hồi', './06-performance'],
  ['07', 'Tải đồng thời', './07-concurrency'],
  ['08', 'Cân bằng khối lượng công việc', './08-work-balancing'],
  ['09', 'Thời gian thực (Socket.IO)', './09-realtime'],
];

const SLOW = new Set(['06', '07']);

async function main() {
  const args = process.argv.slice(2);
  const fast = args.includes('--fast');
  const picked = args.filter((a) => /^\d+$/.test(a)).map((a) => a.padStart(2, '0'));

  const ready = await H.waitReady();
  if (!ready) {
    console.error(`${C.red}Backend không phản hồi ở ${H.BASE}. Chạy "npm run dev" ở một cửa sổ khác trước.${C.reset}`);
    process.exit(1);
  }

  const { connectMongo, closeMongo } = require('../db/mongo');
  const db = await connectMongo();

  const run = SUITES.filter(([id]) => (picked.length ? picked.includes(id) : true))
    .filter(([id]) => !(fast && SLOW.has(id)));

  console.log(`\n${C.bold}KIỂM THỬ HỆ THỐNG DATVIETSO${C.reset}`);
  console.log(`Máy chủ: ${H.BASE}   Cơ sở dữ liệu: ${db.databaseName}`);
  console.log(`Sẽ chạy ${run.length} bộ: ${run.map(([id]) => id).join(', ')}${fast ? '  (bỏ 06, 07 vì --fast)' : ''}`);

  const results = [];
  const t0 = Date.now();

  for (const [id, title, mod] of run) {
    console.log(`\n${C.bold}${'█'.repeat(70)}${C.reset}`);
    console.log(`${C.bold}BỘ ${id} — ${title.toUpperCase()}${C.reset}`);
    console.log(`${C.bold}${'█'.repeat(70)}${C.reset}`);
    const R = new Report(`BỘ ${id} — ${title}`);
    try {
      await require(mod)(db, R);
    } catch (err) {
      R.bad(`Bộ ${id} dừng giữa đường`, err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : String(err));
    }
    const s = R.summary();
    results.push({ id, title, report: R, ...s });
  }

  // =========================================================================
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const tot = results.reduce((a, r) => ({
    pass: a.pass + r.pass, fail: a.fail + r.fail, warn: a.warn + r.warn, skip: a.skip + r.skip,
  }), { pass: 0, fail: 0, warn: 0, skip: 0 });
  const total = tot.pass + tot.fail + tot.warn + tot.skip;

  console.log(`\n${C.bold}${'═'.repeat(70)}${C.reset}`);
  console.log(`${C.bold}TỔNG KẾT TOÀN BỘ${C.reset}  —  ${total} phép kiểm thử trong ${secs}s`);
  console.log(`${C.bold}${'═'.repeat(70)}${C.reset}`);

  const w = Math.max(...results.map((r) => r.title.length), 10);
  console.log(`  ${'Bộ'.padEnd(4)}${'Nội dung'.padEnd(w)}  ${'PASS'.padStart(6)}${'FAIL'.padStart(6)}${'WARN'.padStart(6)}${'SKIP'.padStart(6)}${'giây'.padStart(8)}`);
  console.log(`  ${'-'.repeat(4)}${'-'.repeat(w)}  ${'-'.repeat(6)}${'-'.repeat(6)}${'-'.repeat(6)}${'-'.repeat(6)}${'-'.repeat(8)}`);
  for (const r of results) {
    const fc = r.fail ? C.red : C.grey;
    const wc = r.warn ? C.yellow : C.grey;
    console.log(`  ${r.id.padEnd(4)}${r.title.padEnd(w)}  ${C.green}${String(r.pass).padStart(6)}${C.reset}`
      + `${fc}${String(r.fail).padStart(6)}${C.reset}${wc}${String(r.warn).padStart(6)}${C.reset}`
      + `${C.grey}${String(r.skip).padStart(6)}${C.reset}${String(r.seconds).padStart(8)}`);
  }
  console.log(`  ${'-'.repeat(4)}${'-'.repeat(w)}  ${'-'.repeat(6)}${'-'.repeat(6)}${'-'.repeat(6)}${'-'.repeat(6)}${'-'.repeat(8)}`);
  console.log(`  ${'TỔNG'.padEnd(4 + w)}  ${C.green}${String(tot.pass).padStart(6)}${C.reset}`
    + `${tot.fail ? C.red : C.grey}${String(tot.fail).padStart(6)}${C.reset}`
    + `${tot.warn ? C.yellow : C.grey}${String(tot.warn).padStart(6)}${C.reset}`
    + `${C.grey}${String(tot.skip).padStart(6)}${C.reset}${String(secs).padStart(8)}`);

  const collect = (kind) => results.flatMap((r) => r.report.groups.flatMap((g) => g.items
    .filter((i) => i.kind === kind)
    .map((i) => ({ suite: r.id, group: g.name, name: i.name, detail: i.detail }))));

  const fails = collect('fail');
  if (fails.length) {
    console.log(`\n${C.bold}${C.red}CÁC LỖI CẦN XỬ LÝ (${fails.length})${C.reset}`);
    fails.forEach((f, i) => {
      console.log(`${C.red}${String(i + 1).padStart(3)}. [${f.suite}] ${f.name}${C.reset}`);
      console.log(`     ${C.grey}${f.group}${C.reset}`);
      if (f.detail) console.log(`     ${f.detail}`);
    });
  }

  const warns = collect('warn');
  if (warns.length) {
    console.log(`\n${C.bold}${C.yellow}CÁC ĐIỂM CẦN LƯU Ý (${warns.length})${C.reset}`);
    warns.forEach((f, i) => {
      console.log(`${C.yellow}${String(i + 1).padStart(3)}. [${f.suite}] ${f.name}${C.reset}`);
      if (f.detail) console.log(`     ${C.grey}${f.detail}${C.reset}`);
    });
  }

  const rate = total ? ((tot.pass / (tot.pass + tot.fail)) * 100).toFixed(1) : '0';
  console.log(`\n${C.bold}Tỷ lệ đạt: ${rate}%  (${tot.pass} đạt / ${tot.fail} lỗi / ${tot.warn} lưu ý)${C.reset}\n`);

  await closeMongo();
  process.exit(tot.fail > 0 ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
