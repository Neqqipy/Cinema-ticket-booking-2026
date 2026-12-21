import express from 'express';
import {
  AuditoriumIdParamSchema,
  CreateAuditoriumBodySchema,
  ListAuditoriumsQuerySchema,
  ReplaceSeatLayoutBodySchema,
  SeatParamSchema,
  UpdateAuditoriumBodySchema,
  UpdateSeatBodySchema,
} from '@cinema/shared-schemas/auditorium';
import { validateBody } from '../../http/validate.js';
import { createAdminGuard, validateParams, validateQuery } from './auditorium.http.js';

/**
 * Router CRUD Phòng chiếu và Sơ đồ ghế (`/api/v1/auditoriums`).
 *
 * @param {object} deps
 * @param {ReturnType<import('./auditoriums.service.js').createAuditoriumsService>} deps.auditoriumsService
 * @param {import('express').RequestHandler} [deps.requireAdmin]
 */
export function createAuditoriumsRouter({ auditoriumsService, requireAdmin }) {
  const router = express.Router();
  const adminOnly = createAdminGuard(requireAdmin);

  router.get('/', validateQuery(ListAuditoriumsQuerySchema), async (req, res) => {
    const result = await auditoriumsService.list(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/:id', validateParams(AuditoriumIdParamSchema), async (req, res) => {
    const result = await auditoriumsService.getById(req.validatedParams.id);
    res.status(200).json(result);
  });

  router.post('/', adminOnly, validateBody(CreateAuditoriumBodySchema), async (req, res) => {
    const result = await auditoriumsService.create(req.body);
    res.status(201).json(result);
  });

  router.patch(
    '/:id',
    adminOnly,
    validateParams(AuditoriumIdParamSchema),
    validateBody(UpdateAuditoriumBodySchema),
    async (req, res) => {
      const data = await auditoriumsService.update(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  router.delete('/:id', adminOnly, validateParams(AuditoriumIdParamSchema), async (req, res) => {
    await auditoriumsService.remove(req.validatedParams.id);
    res.status(204).end();
  });

  router.get('/:id/seats', validateParams(AuditoriumIdParamSchema), async (req, res) => {
    const data = await auditoriumsService.getSeatMatrix(req.validatedParams.id);
    res.status(200).json({ data });
  });

  router.put(
    '/:id/seats/layout',
    adminOnly,
    validateParams(AuditoriumIdParamSchema),
    validateBody(ReplaceSeatLayoutBodySchema),
    async (req, res) => {
      const data = await auditoriumsService.replaceSeatLayout(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  router.patch(
    '/:id/seats/:seatId',
    adminOnly,
    validateParams(SeatParamSchema),
    validateBody(UpdateSeatBodySchema),
    async (req, res) => {
      const data = await auditoriumsService.updateSeat(req.validatedParams.id, req.validatedParams.seatId, req.body);
      res.status(200).json({ data });
    },
  );

  return router;
}
