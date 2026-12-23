import { Router } from 'express';
import { getLogger } from '@cinema/observability';
import {
  CHECK_IN_DEFAULT_RATE_LIMIT_MAX,
  CHECK_IN_DEFAULT_RATE_LIMIT_WINDOW_MS,
  checkInRequestBodySchema,
  listAttendeesQuerySchema,
  parseQrTicketInput,
} from '@cinema/shared-schemas/check-in';
import { showtimeIdParamsSchema } from '@cinema/shared-schemas/showtimes';
import { HttpError } from '../../http/errors.js';
import { createRateLimiter } from '../../http/rate-limit.js';
import { validateBody, validateParams, validateQuery } from '../../http/validate.js';

/**
 * Guard mặc định fail-closed khi chưa tiêm middleware RBAC (`staffCheckInGuard`).
 */
export function defaultFailClosedStaffGuard(req, res, next) {
  if (!req.auth) {
    res.set('WWW-Authenticate', 'Bearer');
    return next(new HttpError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập để tiếp tục'));
  }
  return next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
}

function normalizeGuard(guard) {
  if (typeof guard === 'function') return [guard];
  if (Array.isArray(guard) && guard.length > 0 && guard.every((fn) => typeof fn === 'function')) {
    return guard;
  }
  return [defaultFailClosedStaffGuard];
}

function resolveCheckInInput(body) {
  if (body.qrPayload) {
    const parsed = parseQrTicketInput(body.qrPayload);
    if (!parsed.ok || !parsed.signature) {
      throw new HttpError(422, 'VALIDATION_ERROR', 'Dữ liệu gửi lên không hợp lệ', [
        { field: 'qrPayload', message: parsed.ok ? 'Mã QR thiếu chữ ký xác thực HMAC' : parsed.message },
      ]);
    }
    return {
      bookingCode: parsed.bookingCode,
      showtimeId: parsed.showtimeId,
      signature: parsed.signature,
      method: 'qr',
    };
  }
  return {
    bookingCode: body.bookingCode,
    showtimeId: null,
    signature: body.signature ?? null,
    method: body.signature ? 'qr' : 'manual',
  };
}

/**
 * Router `/api/v1/staff` phục vụ nhân viên rạp soát vé và xem danh sách khán giả theo suất chiếu.
 *
 * @param {object} deps
 * @param {ReturnType<import('./check-in.service.js').createCheckInService>} deps.checkInService
 * @param {import('express').RequestHandler | import('express').RequestHandler[]} [deps.guard]
 * @param {number} [deps.rateLimitMax=60]
 * @param {number} [deps.rateLimitWindowMs=60000]
 */
export function createStaffCheckInRouter({
  checkInService,
  guard,
  rateLimitMax = CHECK_IN_DEFAULT_RATE_LIMIT_MAX,
  rateLimitWindowMs = CHECK_IN_DEFAULT_RATE_LIMIT_WINDOW_MS,
}) {
  const router = Router();
  const guards = normalizeGuard(guard);

  // Đặt rate limit sau guards để khóa theo tài khoản nhân viên, tránh chặn nhầm các quầy dùng chung Wi-Fi rạp.
  const checkInRateLimiter = createRateLimiter({
    max: rateLimitMax,
    windowMs: rateLimitWindowMs,
    keyGenerator: (req) => {
      if (req.auth?.userId) return `staff:${req.auth.userId}`;
      return req.ip || req.socket?.remoteAddress || 'unknown';
    },
    code: 'CHECK_IN_RATE_LIMITED',
    message: 'Bạn gửi yêu cầu soát vé quá nhanh, vui lòng thử lại sau ít phút',
  });

  router.post('/check-in', ...guards, checkInRateLimiter, validateBody(checkInRequestBodySchema), async (req, res) => {
    const { bookingCode, showtimeId, signature, method } = resolveCheckInInput(req.body);
    const staffUserId = req.auth?.userId;
    const ticket = await checkInService.checkIn({
      bookingCode,
      showtimeId,
      signature,
      method,
      staffUserId,
      scopedCinemaId: req.scopedCinemaId,
    });

    getLogger(req.log)?.info(
      {
        bookingCode: ticket.bookingCode,
        showtimeId: ticket.showtimeId,
        cinemaId: ticket.cinemaId,
        checkedInBy: staffUserId,
        method,
      },
      'Soát vé thành công',
    );

    res.set('Cache-Control', 'no-store');
    res.json({ data: ticket });
  });

  router.get(
    '/showtimes/:id/attendees',
    ...guards,
    validateParams(showtimeIdParamsSchema),
    validateQuery(listAttendeesQuerySchema),
    async (req, res) => {
      const checkedIn =
        req.validatedQuery.checkedIn === undefined ? undefined : req.validatedQuery.checkedIn === 'true';

      const result = await checkInService.listAttendees(
        req.validatedParams.id,
        {
          ...req.validatedQuery,
          checkedIn,
        },
        { scopedCinemaId: req.scopedCinemaId },
      );

      res.set('Cache-Control', 'no-store');
      res.json(result);
    },
  );

  return router;
}
