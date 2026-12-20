import { Router } from 'express';
import {
  createShowtimeBodySchema,
  listShowtimesQuerySchema,
  showtimeIdParamsSchema,
  updateShowtimeBodySchema,
} from '@cinema/shared-schemas/showtimes';
import { validateBody, validateParams, validateQuery } from '../../http/validate.js';

/**
 * Đọc `cinema_id` được cô lập từ middleware `scopeToCinema` (#25) nếu đã gắn lên request.
 */
function resolveScope(req) {
  const scopedCinemaId = req.scopedCinemaId ?? req.cinemaScopeId ?? undefined;
  return scopedCinemaId ? { scopedCinemaId } : {};
}

/**
 * Router `/api/v1/showtimes`. Express 5 tự chuyển lỗi của handler async sang `errorHandler`.
 *
 * @param {object} deps
 * @param {ReturnType<import('./showtime.service.js').createShowtimeService>} deps.showtimeService
 */
export function createShowtimesRouter({ showtimeService }) {
  const router = Router();

  router.get('/', validateQuery(listShowtimesQuerySchema), async (req, res) => {
    const result = await showtimeService.list(req.validatedQuery, resolveScope(req));
    res.json(result);
  });

  router.get('/:id', validateParams(showtimeIdParamsSchema), async (req, res) => {
    const showtime = await showtimeService.getById(req.validatedParams.id, resolveScope(req));
    res.json({ data: showtime });
  });

  router.post('/', validateBody(createShowtimeBodySchema), async (req, res) => {
    const showtime = await showtimeService.create(req.body, resolveScope(req));
    res.status(201).json({ data: showtime });
  });

  router.patch(
    '/:id',
    validateParams(showtimeIdParamsSchema),
    validateBody(updateShowtimeBodySchema),
    async (req, res) => {
      const showtime = await showtimeService.update(req.validatedParams.id, req.body, resolveScope(req));
      res.json({ data: showtime });
    },
  );

  router.delete('/:id', validateParams(showtimeIdParamsSchema), async (req, res) => {
    await showtimeService.remove(req.validatedParams.id, resolveScope(req));
    res.status(204).send();
  });

  return router;
}
