import { fetchWithRequestId } from '@cinema/observability';

/**
 * Đường dẫn nội bộ của Notification Service gửi email xác thực. Body theo `emailVerificationBodySchema`
 * (`@cinema/shared-schemas/notification`); thành công trả 202, SMTP lỗi trả 502.
 */
export const EMAIL_VERIFICATION_PATH = '/api/v1/notifications/email-verification';

/**
 * Client gọi Notification Service. Header `x-request-id` được truyền tiếp tự động để log hai dịch vụ
 * nối được với nhau. Xác thực S2S (API key + token Ed25519) bổ sung ở issue #26.
 *
 * @param {object} options
 * @param {string} options.baseUrl Ví dụ `http://notification:3002`
 * @param {typeof fetch} [options.fetch] Thay thế trong test
 * @param {number} [options.timeoutMs]
 */
export function createNotificationClient({ baseUrl, fetch = fetchWithRequestId, timeoutMs = 5000 }) {
  return {
    /** Ném lỗi khi Notification Service không phản hồi 2xx. */
    async sendEmailVerification({ to, fullName, verifyUrl }) {
      const res = await fetch(new URL(EMAIL_VERIFICATION_PATH, baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ to, fullName, verifyUrl }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        throw new Error(`Notification Service trả HTTP ${res.status}`);
      }
    },
  };
}
