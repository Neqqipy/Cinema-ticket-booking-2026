import { createHash, createPrivateKey, createPublicKey, randomUUID, timingSafeEqual } from 'node:crypto';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import { envFields } from './env.js';

/**
 * Xác thực liên dịch vụ (S2S): mỗi lời gọi nội bộ kèm API key (`x-api-key`) và Service Token JWT
 * ký Ed25519 (`Authorization: Bearer`). Core API giữ khóa riêng, dịch vụ nhận chỉ giữ khóa công khai.
 * Module dùng `node:crypto`, chỉ import ở back-end qua `@cinema/shared-schemas/s2s`.
 */
export const API_KEY_HEADER = 'x-api-key';

/** Hạn đúng của Service Token (giây). */
export const SERVICE_TOKEN_TTL_SECONDS = 60;

/** Độ lệch đồng hồ cho phép với `iat` ở tương lai; không nới hạn `exp`. */
const MAX_CLOCK_SKEW_SECONDS = 5;

/** Thuật toán duy nhất được chấp nhận (whitelist): chặn `alg: none` và đổi thuật toán. */
const ALGORITHM = 'EdDSA';

/** Claim `iss`: dịch vụ duy nhất được ký Service Token. */
export const S2S_ISSUER = 'cinema-api';

/** Claim `aud` của từng dịch vụ nhận. */
export const S2S_AUDIENCES = Object.freeze({
  PAYMENT: 'cinema-payment',
  NOTIFICATION: 'cinema-notification',
});

export const S2S_SCOPES = Object.freeze({
  PAYMENT_READ: 'payment:read',
  PAYMENT_WRITE: 'payment:write',
  PAYMENT_REFUND: 'payment:refund',
  NOTIFICATION_SEND: 'notification:send',
});

/** Lời gọi S2S không hợp lệ; dịch vụ nhận chuyển thành HTTP 401. */
export class ServiceAuthError extends Error {
  /**
   * @param {'API_KEY_INVALID' | 'SERVICE_TOKEN_MISSING' | 'SERVICE_TOKEN_EXPIRED' | 'SERVICE_TOKEN_INVALID' | 'SERVICE_TOKEN_SCOPE_INVALID'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'ServiceAuthError';
    this.code = code;
  }
}

const importKey = {
  private: (value) => createPrivateKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'pkcs8' }),
  public: (value) => createPublicKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'spki' }),
};

const ed25519Key = (kind, description) =>
  envFields.string().transform((value, ctx) => {
    try {
      const key = importKey[kind](value);
      if (key.asymmetricKeyType === 'ed25519') return key;
    } catch {
      // Không đưa lỗi gốc ra ngoài: thông báo chung bên dưới đủ để sửa và không lộ nội dung khóa.
    }
    ctx.addIssue({ code: 'custom', message: `Phải là ${description}` });
    return undefined;
  });

/** Bộ kiểm chứng biến môi trường S2S; hai trường khóa trả về `KeyObject`. */
export const s2sEnvFields = {
  apiKey: () =>
    envFields
      .string()
      .refine((value) => Buffer.byteLength(value, 'utf8') >= 32, 'INTERNAL_API_KEY phải dài tối thiểu 32 byte'),
  privateKey: () => ed25519Key('private', 'khóa riêng Ed25519 (PKCS#8 DER, base64)'),
  publicKey: () => ed25519Key('public', 'khóa công khai Ed25519 (SPKI DER, base64)'),
};

const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest();
const toSeconds = (date) => Math.floor(date.getTime() / 1000);

/**
 * So sánh API key bằng hằng thời gian. Băm SHA-256 trước để hai buffer luôn cùng độ dài,
 * nên thời gian phản hồi không lộ cả nội dung lẫn độ dài khóa.
 */
export function isValidApiKey(received, expected) {
  if (typeof received !== 'string' || typeof expected !== 'string' || expected.length === 0) return false;
  return timingSafeEqual(sha256(received), sha256(expected));
}

/**
 * Bên gọi (Core API): dựng header xác thực cho từng lời gọi, mỗi lời gọi một token mới.
 *
 * @param {object} options
 * @param {string} options.apiKey
 * @param {import('node:crypto').KeyObject} options.privateKey Khóa riêng Ed25519
 * @param {() => Date} [options.now] Đồng hồ (thay thế trong test)
 */
export function createServiceCredentials({ apiKey, privateKey, now = () => new Date() }) {
  return {
    /** @param {{ audience: string, scope: string }} target */
    async headers({ audience, scope }) {
      const issuedAt = toSeconds(now());
      const token = await new SignJWT({ scope })
        .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
        .setIssuer(S2S_ISSUER)
        .setAudience(audience)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + SERVICE_TOKEN_TTL_SECONDS)
        .setJti(randomUUID())
        .sign(privateKey);
      return { [API_KEY_HEADER]: apiKey, authorization: `Bearer ${token}` };
    },
  };
}

/**
 * Bên nhận (Payment, Notification): kiểm chứng API key rồi tới Service Token.
 *
 * @param {object} options
 * @param {string} options.apiKey
 * @param {import('node:crypto').KeyObject} options.publicKey Khóa công khai Ed25519
 * @param {string} options.audience Claim `aud` của chính dịch vụ này
 * @param {() => Date} [options.now] Đồng hồ (thay thế trong test)
 */
export function createServiceAuthenticator({ apiKey, publicKey, audience, now = () => new Date() }) {
  const invalidToken = () => new ServiceAuthError('SERVICE_TOKEN_INVALID', 'Service token không hợp lệ');

  async function verifyToken(token) {
    const currentDate = now();
    let payload;
    try {
      ({ payload } = await jwtVerify(token, publicKey, {
        algorithms: [ALGORITHM],
        issuer: S2S_ISSUER,
        audience,
        currentDate,
        requiredClaims: ['iat', 'exp', 'scope'],
      }));
    } catch (err) {
      if (err instanceof joseErrors.JWTExpired) {
        throw new ServiceAuthError('SERVICE_TOKEN_EXPIRED', 'Service token đã hết hạn');
      }
      throw invalidToken();
    }
    // Chặn token hợp lệ về chữ ký nhưng sống lâu hơn 60 giây hoặc phát hành ở tương lai.
    if (
      payload.exp - payload.iat > SERVICE_TOKEN_TTL_SECONDS ||
      payload.iat > toSeconds(currentDate) + MAX_CLOCK_SKEW_SECONDS ||
      typeof payload.scope !== 'string'
    ) {
      throw invalidToken();
    }
    return payload;
  }

  return {
    /**
     * Ném `ServiceAuthError` khi thiếu/sai API key, token hoặc scope; trả claims khi hợp lệ.
     *
     * @param {import('node:http').IncomingHttpHeaders} headers
     * @param {string} requiredScope
     */
    async authenticate(headers, requiredScope) {
      if (!isValidApiKey(headers[API_KEY_HEADER], apiKey)) {
        throw new ServiceAuthError('API_KEY_INVALID', 'API key nội bộ không hợp lệ');
      }
      const [, token] = /^Bearer ([^\s]+)$/i.exec(headers.authorization ?? '') ?? [];
      if (!token) {
        throw new ServiceAuthError('SERVICE_TOKEN_MISSING', 'Thiếu service token');
      }
      const claims = await verifyToken(token);
      if (!claims.scope.split(' ').includes(requiredScope)) {
        throw new ServiceAuthError('SERVICE_TOKEN_SCOPE_INVALID', 'Service token không có quyền gọi API này');
      }
      return claims;
    },
  };
}
