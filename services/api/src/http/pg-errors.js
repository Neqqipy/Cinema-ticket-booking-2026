/** Mã lỗi PostgreSQL thường gặp trong tầng service. */
export const PG_ERROR_CODES = Object.freeze({
  UNIQUE_VIOLATION: '23505',
  FOREIGN_KEY_VIOLATION: '23503',
  CHECK_VIOLATION: '23514',
  INVALID_TEXT_REPRESENTATION: '22P02',
});

/** Kiểm tra lỗi có khớp mã SQLSTATE và (tùy chọn) tên constraint hay không. */
export function isPgError(err, code, constraint) {
  if (!err || err.code !== code) return false;
  if (constraint && err.constraint !== constraint) return false;
  return true;
}
