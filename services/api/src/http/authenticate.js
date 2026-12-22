import { HttpError } from './errors.js';

const BEARER_PATTERN = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*)$/;

/**
 * Bắt buộc header `Authorization: Bearer <access token>` hợp lệ.
 * Thành công thì gắn `req.auth = { userId, role, cinemaId }` cho các middleware sau
 * (`authorize`, `scopeToCinema` ở Task #25); thất bại trả 401 kèm header `WWW-Authenticate`.
 *
 * @param {{ verify: (token: string) => Promise<{ userId: string, role: string, cinemaId: string | null }> }} accessTokens
 */
export function authenticate(accessTokens) {
  return async function authenticateMiddleware(req, res, next) {
    const match = BEARER_PATTERN.exec(req.get('authorization') ?? '');
    try {
      if (!match) throw new HttpError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập để tiếp tục');
      req.auth = await accessTokens.verify(match[1]);
      return next();
    } catch (err) {
      const error = err instanceof HttpError && err.code !== 'AUTH_REQUIRED' ? 'invalid_token' : null;
      res.set('WWW-Authenticate', error ? `Bearer error="${error}"` : 'Bearer');
      return next(err);
    }
  };
}

/**
 * Xác thực tùy chọn cho các endpoint hỗ trợ cả Guest và Customer đăng nhập (ví dụ `POST /api/v1/holds`):
 * - Không gửi header `Authorization` -> cho qua với `req.auth = null`.
 * - Có gửi `Authorization` -> bắt buộc hợp lệ, gắn `req.auth`, ngược lại trả 401.
 *
 * @param {{ verify: (token: string) => Promise<{ userId: string, role: string, cinemaId: string | null }> } | undefined} accessTokens
 */
export function optionalAuthenticate(accessTokens) {
  return async function optionalAuthenticateMiddleware(req, res, next) {
    const header = req.get('authorization');
    if (!header || !accessTokens) {
      req.auth = null;
      return next();
    }
    const match = BEARER_PATTERN.exec(header);
    try {
      if (!match) throw new HttpError(401, 'TOKEN_INVALID', 'Access token không đúng định dạng Bearer');
      req.auth = await accessTokens.verify(match[1]);
      return next();
    } catch (err) {
      res.set('WWW-Authenticate', 'Bearer error="invalid_token"');
      return next(err);
    }
  };
}
