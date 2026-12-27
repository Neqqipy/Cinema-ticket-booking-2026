import { Router } from 'express';
import {
  confirmPaymentBodySchema,
  createPaymentSessionBodySchema,
  listPaymentsQuerySchema,
  paymentIdParamSchema,
  refundPaymentBodySchema,
} from '@cinema/shared-schemas/payment';
import { S2S_SCOPES } from '@cinema/shared-schemas/s2s';
import { requireService } from '../../http/service-auth.js';
import { validateBody, validateParams, validateQuery } from '../../http/validate.js';

/**
 * Router `/api/v1/payments`.
 * Mọi endpoint đều là nội bộ: chỉ Core API gọi, xác thực bằng API key + Service Token Ed25519 đúng scope.
 * Trình duyệt của khách đi qua trang `/checkout/:id` với checkout token ngắn hạn.
 *
 * @param {object} deps
 * @param {ReturnType<import('./payment.service.js').createPaymentService>} deps.paymentService
 * @param {ReturnType<import('@cinema/shared-schemas/s2s').createServiceAuthenticator>} deps.serviceAuth
 * @param {ReturnType<import('./checkout-token.js').createCheckoutTokens>} deps.checkoutTokens
 */
export function createPaymentsRouter({ paymentService, serviceAuth, checkoutTokens }) {
  const router = Router();
  const canRead = requireService(serviceAuth, S2S_SCOPES.PAYMENT_READ);
  const canWrite = requireService(serviceAuth, S2S_SCOPES.PAYMENT_WRITE);
  const canRefund = requireService(serviceAuth, S2S_SCOPES.PAYMENT_REFUND);

  /** Gắn checkout token vào `checkoutUrl` của phiên còn chờ thanh toán. */
  async function withCheckoutToken(payment) {
    if (payment.status !== 'pending') return payment;
    return { ...payment, checkoutUrl: `${payment.checkoutUrl}?token=${await checkoutTokens.sign(payment)}` };
  }

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/sessions', canWrite, validateBody(createPaymentSessionBodySchema), async (req, res) => {
    const data = await paymentService.createSession(req.body);
    res.status(201).json({ data: await withCheckoutToken(data) });
  });

  router.get('/', canRead, validateQuery(listPaymentsQuerySchema), async (req, res) => {
    const result = await paymentService.list(req.validatedQuery);
    res.status(200).json(result);
  });

  router.get('/:id', canRead, validateParams(paymentIdParamSchema), async (req, res) => {
    const data = await paymentService.getById(req.validatedParams.id);
    res.status(200).json({ data: await withCheckoutToken(data) });
  });

  router.post(
    '/:id/confirm',
    canWrite,
    validateParams(paymentIdParamSchema),
    validateBody(confirmPaymentBodySchema),
    async (req, res) => {
      const data = await paymentService.confirm(req.validatedParams.id, req.body);
      res.status(200).json({ data });
    },
  );

  router.post(
    '/:id/refund',
    canRefund,
    validateParams(paymentIdParamSchema),
    validateBody(refundPaymentBodySchema),
    async (req, res) => {
      const idempotencyKey = req.get('idempotency-key');
      const data = await paymentService.refund(req.validatedParams.id, {
        ...req.body,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      });
      res.status(200).json({ data });
    },
  );

  return router;
}
