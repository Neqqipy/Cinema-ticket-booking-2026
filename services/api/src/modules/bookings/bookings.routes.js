import { Router } from 'express';
import {
  BOOKING_CREATE_RATE_LIMIT_MAX,
  BOOKING_CREATE_RATE_LIMIT_WINDOW_MS,
  CreateBookingBodySchema,
} from '@cinema/shared-schemas/bookings';
import { holdTokenSchema } from '@cinema/shared-schemas/seat-holds';
import { optionalAuthenticate } from '../../http/authenticate.js';
import { HttpError } from '../../http/errors.js';
import { createRateLimiter } from '../../http/rate-limit.js';
import { validateBody } from '../../http/validate.js';

/**
 * Router đặt vé `/api/v1/bookings` (Issue #32):
 * - Hỗ trợ cả Khách hàng đăng nhập (`Authorization: Bearer`) và Khách vãng lai (Guest Checkout).
 * - Gắn `Cache-Control: no-store` và rate limit theo tài khoản / IP.
 *
 * @param {object} deps
 * @param {ReturnType<import('./bookings.service.js').createBookingsService>} deps.bookingsService
 * @param {{ verify: (token: string) => Promise<{ userId: string, role: string, cinemaId: string | null }> }} [deps.accessTokens]
 * @param {number} [deps.rateLimitMax=10]
 * @param {number} [deps.rateLimitWindowMs=60000]
 */
export function createBookingsRouter({
  bookingsService,
  accessTokens,
  rateLimitMax = BOOKING_CREATE_RATE_LIMIT_MAX,
  rateLimitWindowMs = BOOKING_CREATE_RATE_LIMIT_WINDOW_MS,
}) {
  const router = Router();
  const maybeAuth = optionalAuthenticate(accessTokens);
  const bookingRateLimiter = createRateLimiter({
    max: rateLimitMax,
    windowMs: rateLimitWindowMs,
    keyGenerator: (req) =>
      req.auth?.userId
        ? `booking:user:${req.auth.userId}`
        : `booking:ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`,
    code: 'BOOKING_RATE_LIMITED',
    message: 'Bạn gửi yêu cầu đặt vé quá nhanh, vui lòng thử lại sau ít phút',
  });

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/', maybeAuth, bookingRateLimiter, validateBody(CreateBookingBodySchema), async (req, res) => {
    const headerTokenRaw = req.get('x-hold-token');
    let holdToken = req.body.holdToken;
    if (headerTokenRaw !== undefined) {
      const parsed = holdTokenSchema.safeParse(headerTokenRaw);
      if (!parsed.success) {
        throw new HttpError(422, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', [
          {
            field: 'x-hold-token',
            message: parsed.error.issues[0]?.message ?? 'Mã phiên giữ ghế không hợp lệ',
          },
        ]);
      }
      holdToken = parsed.data;
    }

    const data = await bookingsService.createBooking({
      showtimeId: req.body.showtimeId,
      holdToken,
      concessions: req.body.concessions,
      customer: req.body.customer,
      userId: req.auth?.userId ?? null,
    });

    res.status(201).json({ data });
  });

  return router;
}
