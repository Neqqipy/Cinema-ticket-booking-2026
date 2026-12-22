import { Router } from 'express';
import {
  createSeatHoldBodySchema,
  holdTokenSchema,
  releaseSeatHoldParamsSchema,
  releaseSeatHoldQuerySchema,
  showtimeSeatsQuerySchema,
} from '@cinema/shared-schemas/seat-holds';
import { showtimeIdParamsSchema } from '@cinema/shared-schemas/showtimes';
import { optionalAuthenticate } from '../../http/authenticate.js';
import { HttpError } from '../../http/errors.js';
import { createRateLimiter } from '../../http/rate-limit.js';
import { validateBody, validateParams, validateQuery } from '../../http/validate.js';

/**
 * Router đọc trạng thái ghế của suất chiếu (`GET /api/v1/showtimes/:id/seats`).
 * Hỗ trợ nhận `X-Hold-Token` (ưu tiên) hoặc query `holdToken` để đánh dấu `heldByMe`.
 *
 * @param {object} deps
 * @param {ReturnType<import('./seat-holds.service.js').createSeatHoldsService>} deps.seatHoldsService
 */
export function createShowtimeSeatsRouter({ seatHoldsService }) {
  const router = Router();

  router.get(
    '/:id/seats',
    validateParams(showtimeIdParamsSchema),
    validateQuery(showtimeSeatsQuerySchema),
    async (req, res) => {
      const headerTokenRaw = req.get('x-hold-token');
      let holdToken = req.validatedQuery.holdToken;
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

      const data = await seatHoldsService.getShowtimeSeats(req.validatedParams.id, { holdToken });
      res.json({ data });
    },
  );

  return router;
}

/**
 * Router giữ ghế và nhả ghế tạm thời (`/api/v1/holds`).
 * - `POST /api/v1/holds`: giới hạn tần suất (rate limit chống bot giữ ghế ảo), hỗ trợ Guest & Customer.
 * - `DELETE /api/v1/holds/:holdToken`: nhả ghế theo mã phiên `holdToken`.
 *
 * @param {object} deps
 * @param {ReturnType<import('./seat-holds.service.js').createSeatHoldsService>} deps.seatHoldsService
 * @param {{ verify: (token: string) => Promise<{ userId: string, role: string, cinemaId: string | null }> }} [deps.accessTokens]
 * @param {number} [deps.rateLimitMax=20]
 * @param {number} [deps.rateLimitWindowMs=60000]
 * @param {number} [deps.newSessionRateLimitMax=5]
 */
export function createHoldsRouter({
  seatHoldsService,
  accessTokens,
  rateLimitMax = 20,
  rateLimitWindowMs = 60000,
  newSessionRateLimitMax = 5,
}) {
  const router = Router();
  const holdRateLimiter = createRateLimiter({
    max: rateLimitMax,
    windowMs: rateLimitWindowMs,
    keyGenerator: (req) => req.ip || req.socket?.remoteAddress || 'unknown',
    code: 'SEAT_HOLD_RATE_LIMITED',
    message: 'Bạn gửi yêu cầu giữ ghế quá nhanh, vui lòng thử lại sau ít phút',
  });
  const newSessionRateLimiter = createRateLimiter({
    max: Math.max(1, Math.min(rateLimitMax, newSessionRateLimitMax)),
    windowMs: rateLimitWindowMs,
    keyGenerator: (req) => `new:${req.ip || req.socket?.remoteAddress || 'unknown'}`,
    code: 'SEAT_HOLD_RATE_LIMITED',
    message: 'Bạn tạo quá nhiều phiên giữ ghế mới, vui lòng thử lại sau ít phút',
  });
  const limitNewSession = (req, res, next) => {
    if (typeof req.body?.holdToken === 'string' && req.body.holdToken.trim().length > 0) {
      return next();
    }
    return newSessionRateLimiter(req, res, next);
  };
  const maybeAuth = optionalAuthenticate(accessTokens);

  router.post(
    '/',
    holdRateLimiter,
    limitNewSession,
    maybeAuth,
    validateBody(createSeatHoldBodySchema),
    async (req, res) => {
      const hold = await seatHoldsService.createHold({
        showtimeId: req.body.showtimeId,
        seatIds: req.body.seatIds,
        holdToken: req.body.holdToken,
        userId: req.auth?.userId ?? null,
      });
      res.status(201).json({ data: hold });
    },
  );

  router.delete(
    '/:holdToken',
    maybeAuth,
    validateParams(releaseSeatHoldParamsSchema),
    validateQuery(releaseSeatHoldQuerySchema),
    async (req, res) => {
      await seatHoldsService.releaseHold({
        holdToken: req.validatedParams.holdToken,
        showtimeId: req.validatedQuery.showtimeId,
        userId: req.auth?.userId ?? null,
      });
      res.status(204).send();
    },
  );

  return router;
}
