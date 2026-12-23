import { Router } from 'express';
import {
  createShowtimeBodySchema,
  listBookingsForShowtimeQuerySchema,
  listShowtimeBookingsQuerySchema,
  listShowtimesQuerySchema,
  showtimeIdParamsSchema,
  transitionShowtimeStatusBodySchema,
  updateShowtimeBodySchema,
} from '@cinema/shared-schemas/showtimes';
import { HttpError } from '../../http/errors.js';
import { validateBody, validateParams, validateQuery } from '../../http/validate.js';

/**
 * Guard mặc định theo nguyên tắc fail-closed cho các write routes của `/api/v1/showtimes`:
 * - Chưa xác thực (`req.auth` trống) -> trả `401 AUTH_REQUIRED` kèm header `WWW-Authenticate`.
 * - Đã xác thực nhưng chưa tiêm authorization guard -> trả `403 FORBIDDEN`.
 * `server.js` tiêm guard RBAC thật qua `createAccessGuards` (`src/http/rbac.js`, Issue #25).
 */
export function defaultFailClosedWriteGuard(req, res, next) {
  if (!req.auth) {
    res.set('WWW-Authenticate', 'Bearer');
    return next(new HttpError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập để tiếp tục'));
  }
  return next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
}

function normalizeWriteGuard(writeGuard) {
  if (typeof writeGuard === 'function') {
    return [writeGuard];
  }
  if (Array.isArray(writeGuard) && writeGuard.length > 0 && writeGuard.every((fn) => typeof fn === 'function')) {
    return writeGuard;
  }
  return [defaultFailClosedWriteGuard];
}

/**
 * Đọc `cinema_id` được cô lập từ middleware `scopeToCinema` (#25) nếu đã gắn lên request.
 */
function resolveScope(req) {
  const scopedCinemaId = req.scopedCinemaId ?? req.cinemaScopeId ?? undefined;
  return scopedCinemaId ? { scopedCinemaId } : {};
}

/**
 * Router `/api/v1/showtimes`. Express 5 tự chuyển lỗi của handler async sang `errorHandler`.
 * Các route đọc (`GET`) công khai; các route ghi (`POST`/`PATCH`/`DELETE`) bắt buộc đi qua `writeGuard`
 * được tiêm vào (mặc định fail-closed 401/403).
 *
 * @param {object} deps
 * @param {ReturnType<import('./showtime.service.js').createShowtimeService>} deps.showtimeService
 * @param {import('express').RequestHandler | import('express').RequestHandler[]} [deps.writeGuard]
 */
export function createShowtimesRouter({ showtimeService, writeGuard }) {
  const router = Router();
  const writeGuards = normalizeWriteGuard(writeGuard);

  router.get('/', validateQuery(listShowtimesQuerySchema), async (req, res) => {
    const result = await showtimeService.list(req.validatedQuery, resolveScope(req));
    res.json(result);
  });

  // Đặt trước `/:id` để `/bookings` không bị khớp nhầm thành tham số UUID `:id`.
  router.get('/bookings', ...writeGuards, validateQuery(listShowtimeBookingsQuerySchema), async (req, res) => {
    const result = await showtimeService.listBookings(req.validatedQuery, resolveScope(req));
    res.json(result);
  });

  router.get(
    '/:id/bookings',
    ...writeGuards,
    validateParams(showtimeIdParamsSchema),
    validateQuery(listBookingsForShowtimeQuerySchema),
    async (req, res) => {
      const result = await showtimeService.listBookingsByShowtime(
        req.validatedParams.id,
        req.validatedQuery,
        resolveScope(req),
      );
      res.json(result);
    },
  );

  router.get('/:id', validateParams(showtimeIdParamsSchema), async (req, res) => {
    const showtime = await showtimeService.getById(req.validatedParams.id, resolveScope(req));
    res.json({ data: showtime });
  });

  router.post('/', ...writeGuards, validateBody(createShowtimeBodySchema), async (req, res) => {
    const showtime = await showtimeService.create(req.body, resolveScope(req));
    res.status(201).json({ data: showtime });
  });

  router.patch(
    '/:id/status',
    ...writeGuards,
    validateParams(showtimeIdParamsSchema),
    validateBody(transitionShowtimeStatusBodySchema),
    async (req, res) => {
      const showtime = await showtimeService.transitionStatus(req.validatedParams.id, req.body, resolveScope(req));
      res.json({ data: showtime });
    },
  );

  router.patch(
    '/:id',
    ...writeGuards,
    validateParams(showtimeIdParamsSchema),
    validateBody(updateShowtimeBodySchema),
    async (req, res) => {
      const showtime = await showtimeService.update(req.validatedParams.id, req.body, resolveScope(req));
      res.json({ data: showtime });
    },
  );

  router.delete('/:id', ...writeGuards, validateParams(showtimeIdParamsSchema), async (req, res) => {
    await showtimeService.remove(req.validatedParams.id, resolveScope(req));
    res.status(204).send();
  });

  return router;
}
