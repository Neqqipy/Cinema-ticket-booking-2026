import { createHmac, timingSafeEqual } from 'node:crypto';
import { QR_SIGNATURE_HEX_REGEX } from '@cinema/shared-schemas/check-in';

/** Độ dài tối thiểu của khóa bí mật ký mã QR (256 bit). */
export const MIN_QR_HMAC_SECRET_BYTES = 32;

const QR_CANONICAL_PREFIX = 'qr-ticket:v1';

/**
 * Kiểm tra khóa bí mật HMAC mã QR ngay khi khởi tạo dịch vụ (fail-closed).
 *
 * @param {string} secret
 */
export function assertValidQrHmacSecret(secret) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < MIN_QR_HMAC_SECRET_BYTES) {
    throw new Error(`QR_TICKET_HMAC_SECRET phải dài tối thiểu ${MIN_QR_HMAC_SECRET_BYTES} byte`);
  }
}

/**
 * Chuẩn hóa chuỗi canonical trước khi tính HMAC-SHA256 để tách biệt miền chữ ký (domain separation).
 *
 * @param {object} params
 * @param {string} params.bookingCode
 * @param {string | null} [params.showtimeId]
 */
export function buildQrSigningPayload({ bookingCode, showtimeId = null }) {
  const normalizedCode = bookingCode.trim().toUpperCase();
  if (showtimeId) {
    return `${QR_CANONICAL_PREFIX}:${normalizedCode}:${showtimeId.trim().toLowerCase()}`;
  }
  return `${QR_CANONICAL_PREFIX}:${normalizedCode}`;
}

/**
 * Tính chữ ký HMAC-SHA256 dạng hex (64 ký tự chữ thường) cho vé điện tử QR.
 *
 * @param {object} params
 * @param {string} params.bookingCode
 * @param {string | null} [params.showtimeId]
 * @param {string} params.secret
 */
export function computeQrTicketSignature({ bookingCode, showtimeId = null, secret }) {
  assertValidQrHmacSecret(secret);
  const canonical = buildQrSigningPayload({ bookingCode, showtimeId });
  return createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

/**
 * Ký mã QR vé điện tử:
 * - Không truyền `showtimeId`: trả chuỗi gọn `<BOOKING_CODE>.<hmac_hex>`.
 * - Có truyền `showtimeId`: trả JSON `{"bookingCode":"...","showtimeId":"...","sig":"<hmac_hex>"}`.
 *
 * @param {object} params
 * @param {string} params.bookingCode
 * @param {string | null} [params.showtimeId]
 * @param {string} params.secret
 */
export function signQrTicket({ bookingCode, showtimeId = null, secret }) {
  const normalizedCode = bookingCode.trim().toUpperCase();
  const normalizedShowtimeId = showtimeId ? showtimeId.trim().toLowerCase() : null;
  const signature = computeQrTicketSignature({
    bookingCode: normalizedCode,
    showtimeId: normalizedShowtimeId,
    secret,
  });

  const qrPayload = normalizedShowtimeId
    ? JSON.stringify({ bookingCode: normalizedCode, showtimeId: normalizedShowtimeId, sig: signature })
    : `${normalizedCode}.${signature}`;

  return {
    bookingCode: normalizedCode,
    showtimeId: normalizedShowtimeId,
    signature,
    qrPayload,
  };
}

/**
 * Xác thực chữ ký HMAC-SHA256 của mã QR bằng `crypto.timingSafeEqual` để chống timing attack.
 *
 * @param {object} params
 * @param {string} params.bookingCode
 * @param {string | null} [params.showtimeId]
 * @param {string} params.signature
 * @param {string} params.secret
 * @returns {boolean}
 */
export function verifyQrTicketSignature({ bookingCode, showtimeId = null, signature, secret }) {
  assertValidQrHmacSecret(secret);
  if (typeof bookingCode !== 'string' || typeof signature !== 'string') {
    return false;
  }
  const normalizedSignature = signature.trim().toLowerCase();
  if (!QR_SIGNATURE_HEX_REGEX.test(normalizedSignature)) {
    return false;
  }

  const expectedHex = computeQrTicketSignature({ bookingCode, showtimeId, secret });
  const expectedBuffer = Buffer.from(expectedHex, 'hex');
  const providedBuffer = Buffer.from(normalizedSignature, 'hex');

  if (expectedBuffer.length !== providedBuffer.length) {
    return false;
  }
  return timingSafeEqual(expectedBuffer, providedBuffer);
}
