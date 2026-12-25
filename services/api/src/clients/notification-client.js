import { fetchWithRequestId } from '@cinema/observability';
import { S2S_AUDIENCES, S2S_SCOPES } from '@cinema/shared-schemas/s2s';

/**
 * Đường dẫn nội bộ của Notification Service gửi email xác thực. Body theo `emailVerificationBodySchema`
 * (`@cinema/shared-schemas/notification`); thành công trả 202, SMTP lỗi trả 502.
 */
export const EMAIL_VERIFICATION_PATH = '/api/v1/notifications/email-verification';

/**
 * Client gọi Notification Service. Header `x-request-id` được truyền tiếp tự động để log hai dịch vụ
 * nối được với nhau. Mỗi lời gọi kèm API key và Service Token Ed25519 hạn 60 giây.
 *
 * @param {object} options
 * @param {string} options.baseUrl Ví dụ `http://notification:3002`
 * @param {ReturnType<import('@cinema/shared-schemas/s2s').createServiceCredentials>} options.credentials
 * @param {typeof fetch} [options.fetch] Thay thế trong test
 * @param {number} [options.timeoutMs]
 */
export function createNotificationClient({ baseUrl, credentials, fetch = fetchWithRequestId, timeoutMs = 5000 }) {
  return {
    /** Ném lỗi khi Notification Service không phản hồi 2xx. */
    async sendEmailVerification({ to, fullName, verifyUrl }) {
      const res = await fetch(new URL(EMAIL_VERIFICATION_PATH, baseUrl), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(await credentials.headers({
            audience: S2S_AUDIENCES.NOTIFICATION,
            scope: S2S_SCOPES.NOTIFICATION_SEND,
          })),
        },
        body: JSON.stringify({ to, fullName, verifyUrl }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        throw new Error(`Notification Service trả HTTP ${res.status}`);
      }
    },
  };
}
