import { Router } from 'express';
import { registerBodySchema, verifyEmailBodySchema } from '@cinema/shared-schemas/auth';
import { validateBody } from '../../http/validate.js';

/**
 * Router `/api/v1/auth`. Express 5 tự chuyển lỗi của handler async sang `errorHandler`.
 *
 * @param {object} deps
 * @param {ReturnType<import('./auth.service.js').createAuthService>} deps.authService
 */
export function createAuthRouter({ authService }) {
  const router = Router();

  router.post('/register', validateBody(registerBodySchema), async (req, res) => {
    const user = await authService.register(req.body);
    res.status(201).json({ data: user });
  });

  router.post('/verify-email', validateBody(verifyEmailBodySchema), async (req, res) => {
    const user = await authService.verifyEmail(req.body.token);
    res.json({ data: user });
  });

  return router;
}
