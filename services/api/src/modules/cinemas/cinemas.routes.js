import express from 'express';
import { CreateCinemaBodySchema, ListCinemasQuerySchema, UpdateCinemaBodySchema } from '@cinema/shared-schemas/cinema';
import { UuidParamSchema } from '@cinema/shared-schemas/common';
import { createRoleGuard } from '../../http/auth-guard.js';
import { validateBody, validateParams, validateQuery } from '../../http/validate.js';

/**
 * Router CRUD Cụm rạp (`/api/v1/cinemas`).
 *
 * @param {object} deps
 * @param {ReturnType<import('./cinemas.service.js').createCinemasService>} deps.cinemasService
 * @param {import('express').RequestHandler} [deps.requireAdmin]
 */
export function createCinemasRouter({ cinemasService, requireAdmin }) {
  const router = express.Router();
  const adminOnly = createRoleGuard(['admin'], requireAdmin);

  router.get('/', validateQuery(ListCinemasQuerySchema), async (req, res) => {
    const result = await cinemasService.list(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/:id', validateParams(UuidParamSchema), async (req, res) => {
    const data = await cinemasService.getById(req.validatedParams.id);
    res.status(200).json({ data });
  });

  router.post('/', adminOnly, validateBody(CreateCinemaBodySchema), async (req, res) => {
    const data = await cinemasService.create(req.body);
    res.status(201).json({ data });
  });

  router.patch(
    '/:id',
    adminOnly,
    validateParams(UuidParamSchema),
    validateBody(UpdateCinemaBodySchema),
    async (req, res) => {
      const data = await cinemasService.update(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  router.delete('/:id', adminOnly, validateParams(UuidParamSchema), async (req, res) => {
    await cinemasService.remove(req.validatedParams.id);
    res.status(204).end();
  });

  return router;
}
