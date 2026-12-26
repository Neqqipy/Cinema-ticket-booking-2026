import { pino } from 'pino';

export const REDACTED = '[REDACTED]';

/** Tên trường (header, body, object log) luôn bị che khỏi log. */
const SENSITIVE_KEYS = [
  'authorization',
  'cookie',
  'set-cookie',
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'x-api-key',
  'x-hold-token',
  'holdToken',
];

/** Header viết hoa kiểu `Authorization`, `X-Api-Key` khi ai đó tự log object header chưa chuẩn hóa. */
const titleCase = (key) => key.replace(/(^|-)([a-z])/g, (_m, sep, ch) => sep + ch.toUpperCase());

const segment = (key) => (/^[A-Za-z_$][\w$]*$/.test(key) ? `.${key}` : `["${key}"]`);

/**
 * Đường dẫn redact cho pino: mỗi tên trường nhạy cảm ở gốc và ở 1–3 cấp lồng nhau
 * (bao gồm `req.headers.authorization`, `res.headers["set-cookie"]`, `user.password`,
 * `err.config.headers.authorization`...).
 */
export const REDACT_PATHS = [...new Set(SENSITIVE_KEYS.flatMap((key) => [key, titleCase(key)]))].flatMap((key) => {
  const tail = segment(key);
  return [tail.startsWith('.') ? key : tail, `*${tail}`, `*.*${tail}`, `*.*.*${tail}`];
});

/** Tên tham số query bị che giá trị trong `url` của log (so khớp không phân biệt hoa thường). */
const SENSITIVE_QUERY_KEYS = new Set([
  ...SENSITIVE_KEYS.map((key) => key.toLowerCase()),
  'access_token',
  'refresh_token',
  'api_key',
  'apikey',
]);

function decodeKey(rawKey) {
  try {
    return decodeURIComponent(rawKey.replace(/\+/g, ' '));
  } catch {
    return rawKey;
  }
}

/** Mã phiên giữ ghế nằm ngay trong đường dẫn `DELETE /api/v1/holds/:holdToken`. */
const HOLD_TOKEN_PATH = /(\/holds\/)[^/?#]+/i;

/**
 * Che giá trị các tham số query nhạy cảm, ví dụ `/verify?token=abc` → `/verify?token=[REDACTED]`,
 * và mã phiên giữ ghế trong đường dẫn `/holds/<token>`.
 */
export function sanitizeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return rawUrl;
  const url = rawUrl.replace(HOLD_TOKEN_PATH, `$1${REDACTED}`);
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return url;

  const query = url
    .slice(queryStart + 1)
    .split('&')
    .map((part) => {
      const eq = part.indexOf('=');
      const rawKey = eq === -1 ? part : part.slice(0, eq);
      return SENSITIVE_QUERY_KEYS.has(decodeKey(rawKey).toLowerCase()) ? `${rawKey}=${REDACTED}` : part;
    });
  return `${url.slice(0, queryStart + 1)}${query.join('&')}`;
}

/** Mức log mặc định: im lặng khi chạy Vitest để không làm rối kết quả test. */
function defaultLevel() {
  return process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info');
}

/**
 * Tạo logger pino ghi JSON một dòng ra stdout, mỗi dòng có `service`, `time` ISO 8601
 * và mọi trường nhạy cảm đã bị che.
 *
 * @param {object} options
 * @param {string} options.service Tên dịch vụ (`api`, `payment`, `notification`)
 * @param {string} [options.level] Mức log; mặc định `LOG_LEVEL` hoặc `info`
 * @param {import('pino').DestinationStream} [options.destination] Nơi ghi log (dùng trong test)
 */
export function createLogger({ service, level = defaultLevel(), destination } = {}) {
  if (!service) throw new TypeError('createLogger cần tên dịch vụ (service)');

  return pino(
    {
      level,
      base: { service },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: REDACT_PATHS, censor: REDACTED },
    },
    destination,
  );
}
