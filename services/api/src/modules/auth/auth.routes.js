import { Router } from 'express';
import {
  loginBodySchema,
  refreshTokenSchema,
  registerBodySchema,
  verifyEmailBodySchema,
} from '@cinema/shared-schemas/auth';
import { authenticate } from '../../http/authenticate.js';
import { HttpError } from '../../http/errors.js';
import { validateBody } from '../../http/validate.js';

/** Tên cookie chứa refresh token gốc. */
export const REFRESH_COOKIE_NAME = 'refresh_token';
/** Cookie chỉ được trình duyệt gửi kèm các request tới nhóm route xác thực (`/refresh`, `/logout`). */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/** Đọc một cookie từ header `Cookie` (Express 5 không tự phân tích cookie). */
function readCookie(req, name) {
  for (const part of (req.get('cookie') ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator !== -1 && part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return undefined;
}

/**
 * Router `/api/v1/auth`. Express 5 tự chuyển lỗi của handler async sang `errorHandler`.
 *
 * @param {object} deps
 * @param {ReturnType<import('./auth.service.js').createAuthService>} deps.authService
 * @param {boolean} [deps.refreshCookieSecure] Cờ `Secure` của cookie refresh token (mặc định true)
 */
export function createAuthRouter({ authService, refreshCookieSecure = true }) {
  const router = Router();
  const cookieOptions = { httpOnly: true, secure: refreshCookieSecure, sameSite: 'strict', path: REFRESH_COOKIE_PATH };

  const clearRefreshCookie = (res) => res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions);

  /** Gửi phiên mới: refresh token chỉ nằm trong cookie HttpOnly, body chỉ có Access Token. */
  const sendSession = (res, session) => {
    res.cookie(REFRESH_COOKIE_NAME, session.refreshToken, { ...cookieOptions, expires: session.refreshTokenExpiresAt });
    res.set('Cache-Control', 'no-store');
    res.json({
      data: {
        accessToken: session.accessToken,
        tokenType: 'Bearer',
        expiresIn: session.expiresIn,
        user: session.user,
      },
    });
  };

  /** Refresh token trong cookie, đã kiểm chứng định dạng bằng Zod; thiếu hoặc sai trả `undefined`. */
  const refreshTokenFrom = (req) => {
    const result = refreshTokenSchema.safeParse(readCookie(req, REFRESH_COOKIE_NAME));
    return result.success ? result.data : undefined;
  };

  router.post('/register', validateBody(registerBodySchema), async (req, res) => {
    const user = await authService.register(req.body);
    res.status(201).json({ data: user });
  });

  router.post('/verify-email', validateBody(verifyEmailBodySchema), async (req, res) => {
    const user = await authService.verifyEmail(req.body.token);
    res.json({ data: user });
  });

  router.post('/login', validateBody(loginBodySchema), async (req, res) => {
    sendSession(res, await authService.login(req.body));
  });

  router.post('/refresh', async (req, res) => {
    const token = refreshTokenFrom(req);
    try {
      if (!token) {
        throw new HttpError(
          401,
          'REFRESH_TOKEN_INVALID',
          'Phiên đăng nhập không hợp lệ hoặc đã hết hạn, vui lòng đăng nhập lại',
        );
      }
      sendSession(res, await authService.refresh(token));
    } catch (err) {
      // Cookie không còn dùng được: xóa để trình duyệt không gửi lại mãi.
      if (err instanceof HttpError && err.status === 401) clearRefreshCookie(res);
      throw err;
    }
  });

  router.post('/logout', async (req, res) => {
    const token = refreshTokenFrom(req);
    if (token) await authService.logout(token);
    clearRefreshCookie(res);
    res.status(204).end();
  });

  router.get('/me', authenticate({ verify: (token) => authService.verifyAccessToken(token) }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await authService.getCurrentUser(req.auth.userId) });
  });

  return router;
}
