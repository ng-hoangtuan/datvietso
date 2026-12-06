#!/usr/bin/env node
/**
 * Nâng cấp toàn bộ mật khẩu đang lưu dạng plaintext hoặc dummy hash cũ
 * trong collection `users` sang định dạng băm mật mã `scrypt$<salt>$<hash>`.
 *
 *   cd backend && npm run security:hash-passwords
 *
 * Chạy lại nhiều lần hoàn toàn vô hại (tự bỏ qua các tài khoản đã ở dạng `scrypt$`).
 * Giữ nguyên mật khẩu đăng nhập hiện tại của từng nhân sự (mật khẩu đang lưu,
 * hoặc ngày sinh yyyymmdd / 123456 nếu đang ở dummy hash cũ) để không ai bị khóa.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { connectMongo, closeMongo } = require('../db/mongo');
const { hashPassword, isScryptHash, isDummyLegacyHash } = require('../services/authCrypto');

function dobPasswordOf(u) {
  const dobVal = u.dob || u.dateOfBirth || (u.employee && (u.employee.dateOfBirth || u.employee.dob));
  if (!dobVal) return null;
  const d = new Date(dobVal);
  if (isNaN(d.getTime())) return null;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

async function main() {
  const db = await connectMongo();
  const users = db.collection('users');
  const all = await users.find({}).toArray();

  let upgraded = 0;
  let skipped = 0;

  for (const u of all) {
    if (isScryptHash(u.passwordHash)) {
      skipped += 1;
      continue;
    }

    let plain;
    if (u.passwordHash && !isDummyLegacyHash(u.passwordHash)) {
      plain = String(u.passwordHash);
    } else {
      plain = dobPasswordOf(u) || '123456';
    }

    await users.updateOne(
      { _id: u._id },
      { $set: { passwordHash: hashPassword(plain), updatedAt: new Date() } },
    );
    upgraded += 1;
  }

  console.log(`✔ Hoàn tất băm mật khẩu scrypt: nâng cấp ${upgraded} tài khoản, giữ nguyên ${skipped} tài khoản đã băm.`);
  await closeMongo();
}

main().catch(async (err) => {
  console.error('❌ Lỗi nâng cấp mật khẩu:', err);
  try { await closeMongo(); } catch {}
  process.exit(1);
});
