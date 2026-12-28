import { fetchWithRequestId } from '@cinema/observability';
import { S2S_AUDIENCES, S2S_SCOPES } from '@cinema/shared-schemas/s2s';

/**
 * Đường dẫn nội bộ của Notification Service gửi email xác thực. Body theo `emailVerificationBodySchema`
 * (`@cinema/shared-schemas/notification`); thành công trả 202, SMTP lỗi trả 502.
 */
export const EMAIL_VERIFICATION_PATH = '/api/v1/notifications/email-verification';
/** Đường dẫn nội bộ gửi email vé điện tử kèm mã QR. */
export const BOOKING_CONFIRMATION_PATH = '/api/v1/notifications/booking-confirmation';
/** Đường dẫn nội bộ gửi email xác nhận khách hủy vé (Issue #43). */
export const BOOKING_CANCELLED_PATH = '/api/v1/notifications/booking-cancelled';
/** Đường dẫn nội bộ gửi email thông báo hoàn tiền do thanh toán muộn. */
export const BOOKING_REFUNDED_PATH = '/api/v1/notifications/booking-refunded';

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
  const normalizedBase = String(baseUrl).replace(/\/+$/, '');
  async function postNotification(path, body) {
    const res = await fetch(new URL(`${normalizedBase}${path}`), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(await credentials.headers({
          audience: S2S_AUDIENCES.NOTIFICATION,
          scope: S2S_SCOPES.NOTIFICATION_SEND,
        })),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    await res.body?.cancel?.().catch(() => {});
    if (!res.ok) {
      throw new Error(`Notification Service trả HTTP ${res.status}`);
    }
  }

  return {
    /** Ném lỗi khi Notification Service không phản hồi 2xx. */
    sendEmailVerification: ({ to, fullName, verifyUrl }) =>
      postNotification(EMAIL_VERIFICATION_PATH, { to, fullName, verifyUrl }),
    /** Gửi email vé điện tử kèm payload mã QR đã ký HMAC (best-effort phía người gọi). */
    sendBookingConfirmation: (payload) => postNotification(BOOKING_CONFIRMATION_PATH, payload),
    /** Gửi email xác nhận khách đã hủy vé theo chính sách (best-effort phía người gọi). */
    sendBookingCancelled: (payload) => postNotification(BOOKING_CANCELLED_PATH, payload),
    /** Gửi email thông báo hoàn tiền tự động khi thanh toán về muộn (Late Payment). */
    sendLatePaymentRefundNotice: (payload) => postNotification(BOOKING_REFUNDED_PATH, payload),
  };
}
