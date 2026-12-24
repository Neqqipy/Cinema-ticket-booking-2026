import { Router } from 'express';

/**
 * Router nhận Webhook thanh toán ký HMAC-SHA256 (`/api/v1/webhooks/payment`).
 * Đọc `req.rawBody` nguyên bản (được lưu từ `express.json({ verify })`) để kiểm tra chữ ký
 * trước khi xử lý giao dịch idempotent trong CSDL.
 *
 * @param {object} deps
 * @param {ReturnType<import('./payment-webhook.service.js').createPaymentWebhookService>} deps.paymentWebhookService
 */
export function createPaymentWebhookRouter({ paymentWebhookService }) {
  const router = Router();

  router.post('/payment', async (req, res) => {
    const data = await paymentWebhookService.handlePaymentWebhook({
      rawBody: req.rawBody,
      headers: req.headers,
      parsedBody: req.body,
    });
    res.status(200).json({ data });
  });

  return router;
}
