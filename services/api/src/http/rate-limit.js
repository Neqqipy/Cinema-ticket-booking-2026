import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { HttpError } from './errors.js';

/** Trần số khóa (IP, tài khoản, email) mà mỗi bộ đếm giữ trong bộ nhớ. */
export const DEFAULT_MAX_BUCKETS = 10_000;

/**
 * Khóa đếm theo IP khách. IPv6 được gom theo dải /56 vì một khách thường sở hữu cả dải,
 * nếu đếm từng địa chỉ thì chỉ cần đổi địa chỉ trong dải là né được giới hạn.
 */
export function clientIpKey(req) {
  const ip = req.ip || req.socket?.remoteAddress;
  return ip ? ipKeyGenerator(ip) : 'unknown';
}

/**
 * Bộ đếm fixed-window trong bộ nhớ cho `express-rate-limit`, có trần `maxBuckets`.
 *
 * Mọi bucket có cùng độ dài cửa sổ và luôn được thêm vào cuối `Map`, nên thứ tự trong `Map` cũng là thứ tự hết hạn.
 * Nhờ vậy chỉ cần bỏ dần các bucket hết hạn ở đầu, không bao giờ phải quét toàn bộ `Map` trong một request.
 * Khi đầy, bucket cũ nhất bị loại trước để bộ nhớ không tăng vô hạn khi bị gọi từ rất nhiều IP.
 */
export class BoundedMemoryStore {
  /**
   * @param {object} [options]
   * @param {number} [options.maxBuckets]
   * @param {() => number} [options.now]
   */
  constructor({ maxBuckets = DEFAULT_MAX_BUCKETS, now = () => Date.now() } = {}) {
    if (!Number.isInteger(maxBuckets) || maxBuckets < 1) throw new TypeError('maxBuckets phải là số nguyên dương');
    this.maxBuckets = maxBuckets;
    this.now = now;
    this.windowMs = 60_000;
    /** Bộ đếm chỉ thuộc về instance này, không dùng chung khóa với limiter khác. */
    this.localKeys = true;
    this.buckets = new Map();
  }

  init({ windowMs }) {
    this.windowMs = windowMs;
  }

  increment(key) {
    const currentMs = this.now();
    for (const [oldKey, bucket] of this.buckets) {
      if (bucket.resetAt > currentMs) break;
      this.buckets.delete(oldKey);
    }

    let bucket = this.buckets.get(key);
    if (!bucket) {
      if (this.buckets.size >= this.maxBuckets) this.buckets.delete(this.buckets.keys().next().value);
      bucket = { count: 0, resetAt: currentMs + this.windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1;
    return { totalHits: bucket.count, resetTime: new Date(bucket.resetAt) };
  }

  decrement(key) {
    const bucket = this.buckets.get(key);
    if (bucket && bucket.count > 0) bucket.count -= 1;
  }

  resetKey(key) {
    this.buckets.delete(key);
  }

  resetAll() {
    this.buckets.clear();
  }
}

/**
 * Middleware giới hạn tần suất (`express-rate-limit`) chống brute-force, spam và DoS (mục 3.1).
 * Mỗi phản hồi có `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`; vượt giới hạn trả
 * `429` theo định dạng lỗi chung kèm `Retry-After`.
 *
 * @param {object} [options]
 * @param {number} [options.max=20] Số request tối đa trong mỗi cửa sổ
 * @param {number} [options.windowMs=60000] Độ dài cửa sổ thời gian (ms)
 * @param {(req: import('express').Request) => string} [options.keyGenerator] Mặc định đếm theo IP khách
 * @param {(req: import('express').Request) => boolean} [options.skip]
 * @param {string} [options.code='RATE_LIMITED']
 * @param {string} [options.message]
 * @param {number} [options.maxBuckets]
 */
export function createRateLimiter({
  max = 20,
  windowMs = 60_000,
  keyGenerator = clientIpKey,
  skip = () => false,
  code = 'RATE_LIMITED',
  message = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút',
  maxBuckets = DEFAULT_MAX_BUCKETS,
} = {}) {
  return rateLimit({
    limit: max,
    windowMs,
    keyGenerator,
    skip,
    store: new BoundedMemoryStore({ maxBuckets }),
    legacyHeaders: true,
    standardHeaders: false,
    // `trust proxy` do biến TRUST_PROXY quyết định và đã được kiểm chứng khi khởi động (src/config/env.js).
    validate: { trustProxy: false, xForwardedForHeader: false },
    handler: (_req, _res, next) => next(new HttpError(429, code, message)),
  });
}
