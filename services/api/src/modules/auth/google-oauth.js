import { createRemoteJWKSet, jwtVerify } from 'jose';
import { getLogger } from '@cinema/observability';
import { HttpError } from '../../http/errors.js';

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const GOOGLE_TIMEOUT_MS = 10_000;

/** Các mã lỗi của `jose` cho biết chính bản thân `id_token` không hợp lệ (trả 401 thay vì 503). */
const JWT_INVALID_CODES = new Set([
  'ERR_JWT_EXPIRED',
  'ERR_JWT_CLAIM_VALIDATION_FAILED',
  'ERR_JWT_INVALID',
  'ERR_JWS_INVALID',
  'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
  'ERR_JWKS_NO_MATCHING_KEY',
  'ERR_JWKS_MULTIPLE_MATCHING_KEYS',
]);

const invalidGoogleAuth = () =>
  new HttpError(401, 'GOOGLE_AUTH_INVALID', 'Xác thực Google không hợp lệ hoặc đã hết hạn, vui lòng thử lại');
const googleUnavailable = () =>
  new HttpError(503, 'GOOGLE_AUTH_UNAVAILABLE', 'Không thể kết nối Google để xác thực, vui lòng thử lại sau');
const googleEmailNotVerified = () =>
  new HttpError(403, 'GOOGLE_EMAIL_NOT_VERIFIED', 'Tài khoản Google của bạn chưa xác thực email');

/**
 * Đổi mã ủy quyền OAuth 2.0 (từ popup GIS `postmessage`) lấy `id_token` và xác thực chữ ký RS256 qua JWKS của Google.
 *
 * @param {object} options
 * @param {string} options.clientId
 * @param {string} options.clientSecret
 * @param {typeof fetch} [options.fetchImpl]
 * @param {string} [options.tokenUrl]
 * @param {string} [options.jwksUrl]
 * @param {ReturnType<typeof createRemoteJWKSet>} [options.jwks]
 * @param {number} [options.timeoutMs]
 * @param {import('pino').Logger} [options.logger]
 */
export function createGoogleOAuthVerifier({
  clientId,
  clientSecret,
  fetchImpl = fetch,
  tokenUrl = GOOGLE_TOKEN_URL,
  jwksUrl = GOOGLE_JWKS_URL,
  jwks,
  timeoutMs = GOOGLE_TIMEOUT_MS,
  logger,
}) {
  const keySet = jwks ?? createRemoteJWKSet(new URL(jwksUrl));

  return {
    async verifyAuthorizationCode(code) {
      let response;
      try {
        response = await fetchImpl(tokenUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: 'postmessage',
            grant_type: 'authorization_code',
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        getLogger(logger)?.warn({ errName: err?.name }, 'Không kết nối được máy chủ Google OAuth');
        throw googleUnavailable();
      }

      if (response.status >= 500) {
        getLogger(logger)?.warn({ status: response.status }, 'Máy chủ Google OAuth trả lỗi 5xx');
        throw googleUnavailable();
      }
      if (!response.ok) {
        let googleError;
        try {
          const errorBody = await response.json();
          googleError = typeof errorBody?.error === 'string' ? errorBody.error : undefined;
        } catch {
          // Bỏ qua khi phản hồi lỗi từ Google không phải JSON.
        }
        const log = getLogger(logger);
        if (googleError === 'invalid_client') {
          log?.error(
            { status: response.status, googleError },
            'Cấu hình GOOGLE_CLIENT_ID hoặc GOOGLE_CLIENT_SECRET sai',
          );
        } else {
          log?.warn({ status: response.status, googleError }, 'Google OAuth từ chối mã ủy quyền');
        }
        throw invalidGoogleAuth();
      }

      let tokenData;
      try {
        tokenData = await response.json();
      } catch {
        throw googleUnavailable();
      }

      if (typeof tokenData?.id_token !== 'string' || !tokenData.id_token) {
        throw invalidGoogleAuth();
      }

      let payload;
      try {
        ({ payload } = await jwtVerify(tokenData.id_token, keySet, {
          issuer: GOOGLE_ISSUERS,
          audience: clientId,
        }));
      } catch (err) {
        const errCode = typeof err?.code === 'string' ? err.code : undefined;
        if (!JWT_INVALID_CODES.has(errCode)) {
          getLogger(logger)?.warn({ errCode, errName: err?.name }, 'Không tải được khóa JWKS của Google');
          throw googleUnavailable();
        }
        getLogger(logger)?.warn({ errCode }, 'Google id_token không hợp lệ');
        throw invalidGoogleAuth();
      }

      const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
      const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
      if (!sub || !email || email.length > 254) throw invalidGoogleAuth();
      if (payload.email_verified !== true) throw googleEmailNotVerified();

      return {
        sub,
        email,
        fullName: typeof payload.name === 'string' ? payload.name.trim() : '',
      };
    },
  };
}
