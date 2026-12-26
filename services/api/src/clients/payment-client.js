import { fetchWithRequestId } from '@cinema/observability';
import { S2S_AUDIENCES, S2S_SCOPES } from '@cinema/shared-schemas/s2s';

export const PAYMENTS_PATH = '/api/v1/payments';

/** Payment Service trả mã khác 2xx; `status` và `code` để bên gọi ánh xạ lỗi nghiệp vụ (ví dụ 409). */
export class PaymentServiceError extends Error {
  constructor(status, code) {
    super(`Payment Service trả HTTP ${status}${code ? ` (${code})` : ''}`);
    this.name = 'PaymentServiceError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Client gọi Payment Service, mỗi lời gọi kèm API key và Service Token Ed25519 đúng scope.
 *
 * @param {object} options
 * @param {string} options.baseUrl Ví dụ `http://payment:3001`
 * @param {ReturnType<import('@cinema/shared-schemas/s2s').createServiceCredentials>} options.credentials
 * @param {typeof fetch} [options.fetch] Thay thế trong test
 * @param {number} [options.timeoutMs]
 */
export function createPaymentClient({ baseUrl, credentials, fetch = fetchWithRequestId, timeoutMs = 5000 }) {
  async function call(method, path, scope, body) {
    const res = await fetch(new URL(`${PAYMENTS_PATH}${path}`, baseUrl), {
      method,
      headers: {
        ...(await credentials.headers({ audience: S2S_AUDIENCES.PAYMENT, scope })),
        ...(body && { 'content-type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok) throw new PaymentServiceError(res.status, payload?.error?.code);
    if (!payload || typeof payload !== 'object' || !('data' in payload)) {
      throw new PaymentServiceError(res.status, 'INVALID_PAYMENT_RESPONSE');
    }
    return payload.data;
  }

  return {
    /** Tạo phiên thanh toán; `checkoutUrl` trả về đã kèm checkout token cho trình duyệt của khách. */
    createSession: ({ bookingCode, amountVnd }) =>
      call('POST', '/sessions', S2S_SCOPES.PAYMENT_WRITE, { bookingCode, amountVnd }),
    getPayment: (id) => call('GET', `/${encodeURIComponent(id)}`, S2S_SCOPES.PAYMENT_READ),
    refund: (id, { reason } = {}) =>
      call('POST', `/${encodeURIComponent(id)}/refund`, S2S_SCOPES.PAYMENT_REFUND, { reason }),
  };
}
