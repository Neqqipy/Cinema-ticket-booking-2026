import cors from 'cors';
import helmet from 'helmet';
import { HttpError } from './errors.js';

/** API chỉ trả JSON nên CSP chặn mọi tài nguyên; trang HTML dùng CSP riêng bên dưới. */
const API_CSP = {
  defaultSrc: ["'none'"],
  baseUri: ["'none'"],
  formAction: ["'none'"],
  frameAncestors: ["'none'"],
};

/** Header bảo mật mặc định: CSP, HSTS 1 năm, nosniff, chống nhúng iframe, không gửi Referer. */
export function securityHeaders() {
  return helmet({
    contentSecurityPolicy: { useDefaults: false, directives: API_CSP },
    frameguard: { action: 'deny' },
  });
}

/** CSP cho Swagger UI (`/api-docs`): script cùng origin, style nội tuyến do thư viện tự sinh. */
export function swaggerCsp() {
  return helmet.contentSecurityPolicy({
    useDefaults: false,
    directives: {
      ...API_CSP,
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
    },
  });
}

/** CSP cho trang chia sẻ SSR (`/share`): không có script, chỉ style nội tuyến và ảnh poster từ CDN. */
export function sharePageCsp() {
  return helmet.contentSecurityPolicy({
    useDefaults: false,
    directives: { ...API_CSP, styleSrc: ["'unsafe-inline'"], imgSrc: ["'self'", 'https:', 'http:'] },
  });
}

/**
 * CORS cho SPA gọi API kèm cookie (`credentials`). Chỉ phản chiếu origin nằm trong whitelist, không bao giờ trả `*`.
 * Origin lạ không nhận header CORS nên trình duyệt chặn đọc phản hồi.
 *
 * @param {(origin: string | undefined) => boolean} isAllowedOrigin
 */
export function corsForSpa(isAllowedOrigin) {
  return cors({
    origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Accept', 'Authorization', 'Content-Type', 'X-Hold-Token', 'X-Request-Id'],
    exposedHeaders: ['Retry-After', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'X-Request-Id'],
    maxAge: 600,
  });
}

function isSameHost(req, origin) {
  try {
    return new URL(origin).host === req.get('host');
  } catch {
    return false;
  }
}

/**
 * Chống CSRF cho endpoint xác thực bằng cookie (`/auth/refresh`, `/auth/logout`): origin lạ trả `403 ORIGIN_NOT_ALLOWED`.
 * Trình duyệt luôn gửi `Origin` với POST. Request không có `Origin` là client ngoài trình duyệt (curl, test), không mang
 * cookie của nạn nhân nên được cho qua, trừ khi `Sec-Fetch-Site` cho biết nó đến từ trang khác.
 * Trang cùng host với API (Swagger UI) cũng được chấp nhận.
 *
 * @param {(origin: string | undefined) => boolean} isAllowedOrigin
 * @returns {import('express').RequestHandler}
 */
export function requireTrustedOrigin(isAllowedOrigin) {
  return function requireTrustedOriginMiddleware(req, _res, next) {
    const origin = req.get('origin');
    const trusted =
      origin === undefined
        ? req.get('sec-fetch-site') !== 'cross-site'
        : isAllowedOrigin(origin) || isSameHost(req, origin);
    if (trusted) return next();
    return next(new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Nguồn gọi API không được phép'));
  };
}
