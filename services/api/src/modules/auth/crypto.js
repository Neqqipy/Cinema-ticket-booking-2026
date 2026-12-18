import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';

/** Chi phí bcrypt mặc định (~250ms/lần băm); test hạ xuống 4 để chạy nhanh. */
export const DEFAULT_BCRYPT_ROUNDS = 12;

/** Băm mật khẩu bằng bcrypt (salt ngẫu nhiên nằm sẵn trong chuỗi băm). */
export function hashPassword(password, rounds = DEFAULT_BCRYPT_ROUNDS) {
  return bcrypt.hash(password, rounds);
}

/** So khớp mật khẩu với chuỗi băm bcrypt (so sánh hằng thời gian). */
export function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

/** Sinh token ngẫu nhiên 256 bit dạng base64url để gửi cho người dùng (email, cookie). */
export function generateToken() {
  return randomBytes(32).toString('base64url');
}

/**
 * SHA-256 (hex, 64 ký tự) của token. CSDL chỉ lưu giá trị này nên lộ CSDL cũng không dùng lại được token.
 * Token đã đủ ngẫu nhiên nên không cần salt hay hàm băm chậm như mật khẩu.
 */
export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}
