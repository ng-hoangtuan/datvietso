/**
 * Sổ ghi kết quả kiểm thử dùng chung cho mọi bộ test trong backend/tests/.
 *
 * Không dùng framework ngoài: cả hệ thống chỉ có express + mongodb driver, thêm
 * jest/mocha chỉ để chạy vài file kiểm thử thì nặng hơn lợi ích.
 */
const C = {
  reset: '\u001b[0m', bold: '\u001b[1m', dim: '\u001b[2m',
  red: '\u001b[31m', green: '\u001b[32m', yellow: '\u001b[33m',
  blue: '\u001b[34m', cyan: '\u001b[36m', grey: '\u001b[90m',
};

class Report {
  constructor(title) {
    this.title = title;
    this.groups = [];
    this.current = null;
    this.pass = 0;
    this.fail = 0;
    this.warn = 0;
    this.skip = 0;
    this.startedAt = Date.now();
  }

  group(name) {
    this.current = { name, items: [] };
    this.groups.push(this.current);
    console.log(`\n${C.bold}${C.cyan}── ${name}${C.reset}`);

    return this.current;
  }

  _add(kind, name, detail) {
    if (!this.current) this.group('Chung');
    this.current.items.push({ kind, name, detail });
  }

  ok(name, detail = '') {
    this.pass += 1;
    this._add('pass', name, detail);
    console.log(`  ${C.green}PASS${C.reset} ${name}${detail ? ` ${C.grey}${detail}${C.reset}` : ''}`);
  }

  bad(name, detail = '') {
    this.fail += 1;
    this._add('fail', name, detail);
    console.log(`  ${C.red}FAIL${C.reset} ${name}${detail ? `\n       ${C.red}${detail}${C.reset}` : ''}`);
  }

  caution(name, detail = '') {
    this.warn += 1;
    this._add('warn', name, detail);
    console.log(`  ${C.yellow}WARN${C.reset} ${name}${detail ? `\n       ${C.yellow}${detail}${C.reset}` : ''}`);
  }

  skipped(name, detail = '') {
    this.skip += 1;
    this._add('skip', name, detail);
    console.log(`  ${C.grey}SKIP${C.reset} ${name}${detail ? ` ${C.grey}${detail}${C.reset}` : ''}`);
  }

  info(line) {
    console.log(`       ${C.grey}${line}${C.reset}`);
  }

  /** check(điều kiện, tên, giải thích khi sai) */
  check(cond, name, detail = '') {
    if (cond) this.ok(name);
    else this.bad(name, detail);

    return !!cond;
  }

  /** Như check() nhưng sai chỉ là cảnh báo, không tính là lỗi. */
  soft(cond, name, detail = '') {
    if (cond) this.ok(name);
    else this.caution(name, detail);

    return !!cond;
  }

  /** Bọc một phép kiểm thử async, lỗi ném ra tính là FAIL chứ không làm đổ runner. */
  async step(name, fn) {
    try {
      const r = await fn();
      if (r === false) { this.bad(name, 'trả về false'); return null; }
      if (typeof r === 'string') { this.ok(name, r); return r; }
      this.ok(name);

      return r;
    } catch (err) {
      this.bad(name, err && err.message ? err.message : String(err));

      return null;
    }
  }

  summary() {
    const secs = ((Date.now() - this.startedAt) / 1000).toFixed(1);
    const total = this.pass + this.fail + this.warn + this.skip;
    console.log(`\n${C.bold}${'='.repeat(70)}${C.reset}`);
    console.log(`${C.bold}${this.title}${C.reset}  —  ${total} phép kiểm thử trong ${secs}s`);
    console.log(
      `  ${C.green}PASS ${this.pass}${C.reset}`
      + `   ${this.fail ? C.red : C.grey}FAIL ${this.fail}${C.reset}`
      + `   ${this.warn ? C.yellow : C.grey}WARN ${this.warn}${C.reset}`
      + `   ${C.grey}SKIP ${this.skip}${C.reset}`,
    );
    console.log(`${C.bold}${'='.repeat(70)}${C.reset}`);

    return { pass: this.pass, fail: this.fail, warn: this.warn, skip: this.skip, seconds: Number(secs) };
  }
}

/** Bảng số liệu gọn, canh cột theo nội dung. */
function table(headers, rows) {
  const all = [headers, ...rows].map((r) => r.map((c) => String(c == null ? '' : c)));
  const w = headers.map((_, i) => Math.max(...all.map((r) => (r[i] || '').length)));
  const line = (ch) => `  ${w.map((n) => ch.repeat(n)).join('  ')}`;
  const fmt = (r) => `  ${r.map((c, i) => (i === 0 ? c.padEnd(w[i]) : c.padStart(w[i]))).join('  ')}`;
  console.log(`${C.dim}${fmt(all[0])}${C.reset}`);
  console.log(`${C.dim}${line('-')}${C.reset}`);
  for (const r of all.slice(1)) console.log(fmt(r));
}

module.exports = { Report, table, C };
