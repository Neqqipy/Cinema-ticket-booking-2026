import { jwtVerify, SignJWT } from 'jose';
import { HttpError } from '../../http/errors.js';

/** Hạn của checkout token: đủ cho khách thanh toán trong thời gian giữ ghế (7 phút) và dư một ít. */
export const CHECKOUT_TOKEN_TTL_SECONDS = 15 * 60;

const ALGORITHM = 'HS256';
const AUDIENCE = 'cinema-checkout';
const ISSUER = 'cinema-payment';

const toSeconds = (date) => Math.floor(date.getTime() / 1000);

/**
 * Checkout token ngắn hạn cho trình duyệt của khách mở trang `/checkout/:id`, gắn với đúng một
 * `paymentId` + `bookingCode`. Payment Service tự ký và tự kiểm chứng nên dùng khóa đối xứng riêng.
 *
 * @param {object} options
 * @param {string} options.secret `CHECKOUT_TOKEN_SECRET` (tối thiểu 32 byte)
 * @param {() => Date} [options.now] Đồng hồ (thay thế trong test)
 */
export function createCheckoutTokens({ secret, now = () => new Date() }) {
  const key = new TextEncoder().encode(secret);
  if (key.byteLength < 32) {
    throw new Error('Khóa ký checkout token phải dài tối thiểu 32 byte');
  }

  return {
    async sign({ id, bookingCode }) {
      const issuedAt = toSeconds(now());
      return new SignJWT({ bookingCode })
        .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
        .setSubject(id)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + CHECKOUT_TOKEN_TTL_SECONDS)
        .sign(key);
    },

    /** Trả `{ bookingCode }` khi token hợp lệ cho đúng `paymentId`; sai hoặc hết hạn ném `HttpError` 401. */
    async verify(token, paymentId) {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: [ALGORITHM],
          issuer: ISSUER,
          audience: AUDIENCE,
          subject: paymentId,
          currentDate: now(),
          requiredClaims: ['exp', 'bookingCode'],
        });
        return { bookingCode: payload.bookingCode };
      } catch {
        throw checkoutTokenInvalid();
      }
    },
  };
}

export const checkoutTokenInvalid = () =>
  new HttpError(401, 'CHECKOUT_TOKEN_INVALID', 'Liên kết thanh toán không hợp lệ hoặc đã hết hạn');
