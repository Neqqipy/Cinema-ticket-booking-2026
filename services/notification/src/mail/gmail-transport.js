import nodemailer from 'nodemailer';

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

/** Làm mới access token sớm hơn hạn thật để không dùng token sắp hết hạn. */
const TOKEN_EXPIRY_MARGIN_MS = 60_000;

/** Lỗi do Google trả về; chỉ giữ mã trạng thái và mã lỗi, không kèm khóa bí mật hay nội dung thư. */
export class GmailApiError extends Error {
  constructor(step, status, reason) {
    super(`Gmail API lỗi ở bước ${step}: HTTP ${status} (${reason})`);
    this.name = 'GmailApiError';
    this.step = step;
    this.status = status;
    this.reason = reason;
  }
}

/** Đọc body JSON; trả `null` khi Google (hoặc proxy ở giữa) trả nội dung không phải JSON. */
async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Transport gửi thư qua Gmail API (HTTPS cổng 443), dùng khi nền tảng chặn cổng SMTP như Render Free.
 * Cùng giao diện `sendMail`/`close` với transport của Nodemailer nên truyền thẳng vào `createMailer`.
 *
 * @param {object} options
 * @param {string} options.clientId OAuth Client ID (`GMAIL_CLIENT_ID`)
 * @param {string} options.clientSecret OAuth Client Secret (`GMAIL_CLIENT_SECRET`)
 * @param {string} options.refreshToken Refresh token có quyền `gmail.send` (`GMAIL_REFRESH_TOKEN`)
 * @param {number} [options.timeoutMs=8000] Thời gian chờ tối đa của mỗi request tới Google
 * @param {typeof fetch} [options.fetchImpl]
 * @param {() => number} [options.now]
 */
export function createGmailTransport({
  clientId,
  clientSecret,
  refreshToken,
  timeoutMs = 8_000,
  fetchImpl = fetch,
  now = Date.now,
}) {
  // Chỉ dựng thư MIME (tiêu đề tiếng Việt, HTML + text), không mở kết nối mạng.
  const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  let cachedToken = null;
  let pendingToken = null;

  async function requestAccessToken() {
    const response = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await readJson(response);
    if (!response.ok || !body?.access_token) {
      throw new GmailApiError('lấy access token', response.status, body?.error ?? 'không rõ');
    }
    cachedToken = {
      value: body.access_token,
      expiresAt: now() + Number(body.expires_in ?? 0) * 1000 - TOKEN_EXPIRY_MARGIN_MS,
    };
    return cachedToken.value;
  }

  /** Nhiều thư gửi cùng lúc dùng chung một lần làm mới token. */
  async function getAccessToken() {
    if (cachedToken && cachedToken.expiresAt > now()) return cachedToken.value;
    pendingToken ??= requestAccessToken().finally(() => {
      pendingToken = null;
    });
    return pendingToken;
  }

  async function postMessage(raw) {
    const accessToken = await getAccessToken();
    const response = await fetchImpl(GMAIL_SEND_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    // Token bị từ chối: bỏ khỏi cache, trừ khi một thư khác đã kịp thay bằng token mới.
    if (response.status === 401 && cachedToken?.value === accessToken) cachedToken = null;
    return response;
  }

  return {
    async sendMail(mail) {
      const { message, messageId } = await composer.sendMail(mail);
      const raw = message.toString('base64url');

      let response = await postMessage(raw);
      // Chỉ thử lại khi 401 (chắc chắn thư chưa gửi); lỗi khác không thử lại để tránh gửi trùng.
      if (response.status === 401) {
        await response.body?.cancel?.().catch(() => {});
        response = await postMessage(raw);
      }
      if (!response.ok) {
        const body = await readJson(response);
        throw new GmailApiError('gửi thư', response.status, body?.error?.status ?? 'không rõ');
      }
      await response.body?.cancel?.().catch(() => {});
      return { messageId };
    },

    close() {
      composer.close();
    },
  };
}
