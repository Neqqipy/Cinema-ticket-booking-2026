import express from 'express';
import { ListAdminUsersQuerySchema, UpdateAdminUserBodySchema } from '@cinema/shared-schemas/cinema';
import { UuidParamSchema } from '@cinema/shared-schemas/common';
import { createRoleGuard } from '../../http/auth-guard.js';
import { validateBody, validateParams, validateQuery } from '../../http/validate.js';

/**
 * Router Quản lý người dùng cho Admin (`/api/v1/admin/users`).
 *
 * @param {object} deps
 * @param {ReturnType<import('./admin-users.service.js').createAdminUsersService>} deps.adminUsersService
 * @param {import('express').RequestHandler} [deps.requireAdmin]
 */
export function createAdminUsersRouter({ adminUsersService, requireAdmin }) {
  const router = express.Router();
  const adminOnly = createRoleGuard(['admin'], requireAdmin);

  router.use(adminOnly);

  router.get('/', validateQuery(ListAdminUsersQuerySchema), async (req, res) => {
    const result = await adminUsersService.list(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/:id', validateParams(UuidParamSchema), async (req, res) => {
    const data = await adminUsersService.getById(req.validatedParams.id);
    res.status(200).json({ data });
  });

  router.patch('/:id', validateParams(UuidParamSchema), validateBody(UpdateAdminUserBodySchema), async (req, res) => {
    const data = await adminUsersService.update(req.validatedParams.id, req.body, {
      actorId: req.auth?.userId ?? req.user?.id,
    });
    res.status(200).json({ data });
  });

  return router;
}
