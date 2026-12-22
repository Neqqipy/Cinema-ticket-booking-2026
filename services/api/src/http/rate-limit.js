import { HttpError } from './errors.js';

/**
 * Middleware giới hạn tần suất (fixed-window in-memory) chống spam/bot giữ ghế ảo (SEC-06 / DoS).
 * Tự dọn các bucket hết hạn theo ngưỡng để tránh rò rỉ bộ nhớ khi chạy lâu dài.
 *
 * @param {object} [options]
 * @param {number} [options.max=20] Số request tối đa trong mỗi cửa sổ
 * @param {number} [options.windowMs=60000] Độ dài cửa sổ thời gian (ms)
 * @param {(req: import('express').Request) => string} [options.keyGenerator]
 * @param {() => number} [options.now]
 * @param {string} [options.code='RATE_LIMITED']
 * @param {string} [options.message]
 */
export function createRateLimiter({
  max = 20,
  windowMs = 60000,
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || 'unknown',
  now = () => Date.now(),
  code = 'RATE_LIMITED',
  message = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút',
} = {}) {
  const buckets = new Map();
  let lastPruneAt = now();

  function pruneExpired(currentMs) {
    if (currentMs - lastPruneAt < windowMs && buckets.size < 2000) return;
    lastPruneAt = currentMs;
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= currentMs) {
        buckets.delete(key);
      }
    }
  }

  return function rateLimitMiddleware(req, res, next) {
    const currentMs = now();
    pruneExpired(currentMs);

    const key = String(keyGenerator(req) || 'unknown');
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= currentMs) {
      bucket = { count: 0, resetAt: currentMs + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, max - bucket.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - currentMs) / 1000));

    res.set('X-RateLimit-Limit', String(max));
    res.set('X-RateLimit-Remaining', String(remaining));
    res.set('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > max) {
      res.set('Retry-After', String(retryAfterSeconds));
      return next(new HttpError(429, code, message));
    }

    return next();
  };
}
