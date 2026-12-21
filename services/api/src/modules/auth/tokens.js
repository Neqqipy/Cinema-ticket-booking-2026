import { randomUUID } from 'node:crypto';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { HttpError } from '../../http/errors.js';

/** Hạn của Access Token: 15 phút (BR-08, mục 3.1). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Thuật toán duy nhất được chấp nhận (whitelist): chặn `alg: none` và đổi thuật toán. */
const ALGORITHM = 'HS256';

const toSeconds = (date) => Math.floor(date.getTime() / 1000);

const accessTokenExpired = () =>
  new HttpError(401, 'ACCESS_TOKEN_EXPIRED', 'Phiên đăng nhập đã hết hạn, vui lòng làm mới phiên');
const accessTokenInvalid = () => new HttpError(401, 'ACCESS_TOKEN_INVALID', 'Access token không hợp lệ');

/**
 * Ký và kiểm chứng Access Token JWT bằng `jose`.
 * Payload chỉ chứa định danh và quyền (`sub`, `role`, `cinemaId`), không chứa dữ liệu cá nhân,
 * vì JWT chỉ được ký chứ không được mã hóa.
 *
 * @param {object} options
 * @param {string} options.secret Khóa ký HS256 (tối thiểu 32 byte, lấy từ `JWT_ACCESS_SECRET`)
 * @param {string} options.issuer Claim `iss`
 * @param {string} options.audience Claim `aud`
 * @param {number} [options.ttlSeconds]
 * @param {() => Date} [options.now] Đồng hồ (thay thế trong test)
 */
export function createAccessTokenService({
  secret,
  issuer,
  audience,
  ttlSeconds = ACCESS_TOKEN_TTL_SECONDS,
  now = () => new Date(),
}) {
  const key = new TextEncoder().encode(secret);
  if (key.byteLength < 32) {
    throw new Error('Khóa ký Access Token phải dài tối thiểu 32 byte');
  }

  return {
    ttlSeconds,

    /** Cấp Access Token cho người dùng (hàng trong bảng `users`). */
    async sign(user) {
      const issuedAt = toSeconds(now());
      return new SignJWT({ role: user.role, cinemaId: user.cinema_id ?? null })
        .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
        .setSubject(user.id)
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + ttlSeconds)
        .setJti(randomUUID())
        .sign(key);
    },

    /**
     * Kiểm chứng chữ ký, thuật toán, `iss`, `aud`, `exp`; trả `{ userId, role, cinemaId }`.
     * Mọi lỗi đều thành `HttpError` 401, không lộ chi tiết lỗi của thư viện.
     */
    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: [ALGORITHM],
          issuer,
          audience,
          currentDate: now(),
          requiredClaims: ['sub', 'iat', 'exp'],
        });
        if (typeof payload.role !== 'string') throw accessTokenInvalid();
        return { userId: payload.sub, role: payload.role, cinemaId: payload.cinemaId ?? null };
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (err instanceof joseErrors.JWTExpired) throw accessTokenExpired();
        throw accessTokenInvalid();
      }
    },
  };
}
