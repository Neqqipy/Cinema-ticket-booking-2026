import { Router } from 'express';
import {
  confirmPaymentBodySchema,
  createPaymentSessionBodySchema,
  listPaymentsQuerySchema,
  paymentIdParamSchema,
  refundPaymentBodySchema,
} from '@cinema/shared-schemas/payment';
import { validateBody, validateParams, validateQuery } from '../../http/validate.js';

/**
 * Router `/api/v1/payments`.
 * Xác thực S2S (API Key + Service Token Ed25519) cho endpoint nội bộ (`POST /sessions`, `POST /:id/refund`)
 * sẽ được bổ sung ở Issue #26; gửi Webhook ký HMAC-SHA256 sang Core API sẽ bổ sung ở Issue #30.
 *
 * @param {{ paymentService: ReturnType<import('./payment.service.js').createPaymentService> }} deps
 */
export function createPaymentsRouter({ paymentService }) {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/sessions', validateBody(createPaymentSessionBodySchema), async (req, res) => {
    const data = await paymentService.createSession(req.body);
    res.status(201).json({ data });
  });

  router.get('/', validateQuery(listPaymentsQuerySchema), async (req, res) => {
    const result = await paymentService.list(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/:id', validateParams(paymentIdParamSchema), async (req, res) => {
    const data = await paymentService.getById(req.validatedParams.id);
    res.status(200).json({ data });
  });

  router.post(
    '/:id/confirm',
    validateParams(paymentIdParamSchema),
    validateBody(confirmPaymentBodySchema),
    async (req, res) => {
      const data = await paymentService.confirm(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  router.post(
    '/:id/refund',
    validateParams(paymentIdParamSchema),
    validateBody(refundPaymentBodySchema),
    async (req, res) => {
      const data = await paymentService.refund(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  return router;
}
