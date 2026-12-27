import { Router } from 'express';
import { getLogger } from '@cinema/observability';
import { HttpError } from '../../http/errors.js';

/**
 * Router nhận IPN công khai từ SePay Payment Gateway (`POST /api/v1/webhooks/sepay`).
 * Không dùng xác thực S2S nội bộ; xác thực bằng `X-SePay-Signature` + `X-SePay-Timestamp` hoặc `X-Secret-Key`.
 */
export function createSepayWebhookRouter({ paymentService, sepayGateway, logger }) {
  const router = Router();

  router.post('/', async (req, res) => {
    const verification = sepayGateway.verifyIpnRequest({
      headers: req.headers,
      rawBody: req.rawBody ?? JSON.stringify(req.body ?? {}),
    });

    if (!verification.ok) {
      getLogger(logger)?.warn({ reason: verification.reason }, 'Từ chối IPN SePay do xác thực không hợp lệ');
      throw new HttpError(401, 'SEPAY_SIGNATURE_INVALID', verification.reason);
    }

    const parsed = sepayGateway.parseIpnPayload(req.body);
    if (!parsed.ok) {
      const details = parsed.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new HttpError(422, 'VALIDATION_ERROR', 'Payload IPN SePay không hợp lệ', details);
    }

    const { event } = parsed;
    if (!event.outcome) {
      getLogger(logger)?.info(
        { notificationType: event.notificationType, invoiceNumber: event.invoiceNumber },
        'Bỏ qua sự kiện IPN SePay không làm thay đổi trạng thái giao dịch',
      );
      return res.status(200).json({ success: true, ignored: true });
    }

    const result = await paymentService.handleProviderIpn(event);
    return res.status(200).json({
      success: true,
      idempotent: result.idempotent,
    });
  });

  return router;
}
