import { Router } from 'express';
import { getLogger } from '@cinema/observability';
import { emailVerificationBodySchema } from '@cinema/shared-schemas/notification';
import { S2S_SCOPES } from '@cinema/shared-schemas/s2s';
import { HttpError } from '../http/errors.js';
import { requireService } from '../http/service-auth.js';
import { validateBody } from '../http/validate.js';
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

  router.post('/email-verification', validateBody(emailVerificationBodySchema), async (req, res) => {
    const { to, fullName, verifyUrl } = req.body;
    const message = renderEmailVerification({ fullName, verifyUrl });

    let result;
    try {
      result = await mailer.send({ to, ...message });
    } catch (err) {
      // Chi tiết lỗi SMTP chỉ ghi log; bên gọi nhận mã lỗi chung để tự quyết định gửi lại.
      getLogger(req.log)?.error({ err }, 'Gửi email xác thực thất bại');
      throw new HttpError(502, 'MAIL_DELIVERY_FAILED', 'Không gửi được email, vui lòng thử lại sau');
    }

    getLogger(req.log)?.info({ messageId: result.messageId }, 'Đã gửi email xác thực');
    res.status(202).json({ data: { messageId: result.messageId } });
  });

  return router;
}
