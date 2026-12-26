import { randomBytes } from 'node:crypto';

/**
 * Bảng 32 ký tự Base32 loại bỏ ký tự dễ nhầm lẫn (`0/O`, `1/I`).
 * Độ dài 32 là ước của 256 nên phép chia lấy dư không bị lệch phân phối (modulo bias).
 */
const BOOKING_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOOKING_CODE_RANDOM_LENGTH = 8;

/**
 * Sinh mã đặt chỗ ngẫu nhiên khó đoán dạng `CVN-XXXXXXXX` (~40 bit entropy),
 * khớp ràng buộc `ck_bookings_booking_code_format` (`^[A-Z0-9-]+$`).
 */
export function generateBookingCode() {
  const bytes = randomBytes(BOOKING_CODE_RANDOM_LENGTH);
  let suffix = '';
  for (let i = 0; i < BOOKING_CODE_RANDOM_LENGTH; i += 1) {
    suffix += BOOKING_CODE_ALPHABET[bytes[i] & 31];
  }
  return `CVN-${suffix}`;
}
