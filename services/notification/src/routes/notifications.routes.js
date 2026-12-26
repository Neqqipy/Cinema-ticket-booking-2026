import { Router } from 'express';
import { getLogger } from '@cinema/observability';
import {
  bookingCancelledBodySchema,
  bookingConfirmationBodySchema,
  bookingRefundedBodySchema,
  emailVerificationBodySchema,
} from '@cinema/shared-schemas/notification';
import { S2S_SCOPES } from '@cinema/shared-schemas/s2s';
import { HttpError } from '../http/errors.js';
import { requireService } from '../http/service-auth.js';
import { validateBody } from '../http/validate.js';
import { createQrAttachment } from '../mail/qr-image.js';
import { renderBookingConfirmation } from '../templates/booking-confirmation.js';
import { renderBookingCancelled, renderBookingRefunded } from '../templates/booking-refund.js';
import { renderEmailVerification } from '../templates/email-verification.js';

/**
 * Router nội bộ `/api/v1/notifications` (chỉ Core API gọi, xác thực bằng API key + Service Token Ed25519).
 *
 * @param {object} deps
 * @param {ReturnType<import('../mail/mailer.js').createMailer>} deps.mailer
 * @param {ReturnType<import('@cinema/shared-schemas/s2s').createServiceAuthenticator>} deps.serviceAuth
 */
export function createNotificationsRouter({ mailer, serviceAuth }) {
  const router = Router();
  router.use(requireService(serviceAuth, S2S_SCOPES.NOTIFICATION_SEND));

  /** Route gửi một loại email: kiểm chứng body, dựng thư bằng `render`, gửi và trả 202. */
  function emailRoute(path, { schema, label, render }) {
    router.post(path, validateBody(schema), async (req, res) => {
      const message = await render(req.body);

      let result;
      try {
        result = await mailer.send({ to: req.body.to, ...message });
      } catch (err) {
        // Chi tiết lỗi SMTP chỉ ghi log; bên gọi nhận mã lỗi chung để tự quyết định gửi lại.
        getLogger(req.log)?.error({ err }, `Gửi ${label} thất bại`);
        throw new HttpError(502, 'MAIL_DELIVERY_FAILED', 'Không gửi được email, vui lòng thử lại sau');
      }

      getLogger(req.log)?.info({ messageId: result.messageId }, `Đã gửi ${label}`);
      res.status(202).json({ data: { messageId: result.messageId } });
    });
  }

  emailRoute('/email-verification', {
    schema: emailVerificationBodySchema,
    label: 'email xác thực',
    render: renderEmailVerification,
  });
  emailRoute('/booking-confirmation', {
    schema: bookingConfirmationBodySchema,
    label: 'email vé điện tử',
    render: async (body) => ({
      ...renderBookingConfirmation(body),
      attachments: [await createQrAttachment(body.qrPayload)],
    }),
  });
  emailRoute('/booking-cancelled', {
    schema: bookingCancelledBodySchema,
    label: 'email xác nhận hủy vé',
    render: renderBookingCancelled,
  });
  emailRoute('/booking-refunded', {
    schema: bookingRefundedBodySchema,
    label: 'email hoàn tiền',
    render: renderBookingRefunded,
  });

  return router;
}
