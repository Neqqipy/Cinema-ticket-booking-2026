import { Router } from 'express';
import { getLogger } from '@cinema/observability';
import { emailVerificationBodySchema } from '@cinema/shared-schemas/notification';
import { HttpError } from '../http/errors.js';
import { validateBody } from '../http/validate.js';
import { renderEmailVerification } from '../templates/email-verification.js';

/**
 * Router nội bộ `/api/v1/notifications` (chỉ Core API gọi; xác thực S2S API key + Ed25519 bổ sung ở issue #26).
 *
 * @param {object} deps
 * @param {ReturnType<import('../mail/mailer.js').createMailer>} deps.mailer
 */
export function createNotificationsRouter({ mailer }) {
  const router = Router();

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
