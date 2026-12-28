import { Router } from 'express';
import {
  changePasswordBodySchema,
  deleteAccountBodySchema,
  googleLoginBodySchema,
  loginBodySchema,
  refreshTokenSchema,
  registerBodySchema,
  resendVerificationBodySchema,
  updateAvatarBodySchema,
  updateProfileBodySchema,
  verifyEmailBodySchema,
} from '@cinema/shared-schemas/auth';
import { authenticate } from '../../http/authenticate.js';
import { HttpError } from '../../http/errors.js';
import { createRateLimiter } from '../../http/rate-limit.js';
import { validateBody } from '../../http/validate.js';

/** Tên cookie chứa refresh token gốc. */
export const REFRESH_COOKIE_NAME = 'refresh_token';
/** Cookie chỉ được trình duyệt gửi kèm các request tới nhóm route xác thực (`/refresh`, `/logout`). */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/**
 * Giới hạn tần suất mặc định theo IP. `loginEmail` đếm theo email đăng nhập, không phụ thuộc IP, để đổi IP hoặc
 * giả mạo `X-Forwarded-For` vẫn không dò được mật khẩu của một tài khoản. `register` siết chặt vì `409` cho biết
 * email đã đăng ký. `reauth` đếm theo tài khoản, dùng chung cho đổi mật khẩu và xóa tài khoản để Access Token bị lộ
 * không dò được mật khẩu. `resendVerificationEmail` đếm theo email nhận để không ai dùng API làm ngập hộp thư người khác.
 */
export const AUTH_RATE_LIMITS = Object.freeze({
  login: { max: 10, windowMs: 60_000 },
  loginEmail: { max: 20, windowMs: 5 * 60_000 },
  register: { max: 10, windowMs: 15 * 60_000 },
  verifyEmail: { max: 10, windowMs: 60_000 },
  resendVerification: { max: 5, windowMs: 15 * 60_000 },
  resendVerificationEmail: { max: 3, windowMs: 15 * 60_000 },
  refresh: { max: 60, windowMs: 60_000 },
  reauth: { max: 10, windowMs: 15 * 60_000 },
  avatar: { max: 20, windowMs: 15 * 60_000 },
});

const RESEND_LIMIT_MESSAGE = 'Bạn yêu cầu gửi lại email quá nhiều lần, vui lòng thử lại sau ít phút';

const RATE_LIMIT_ERRORS = {
  login: ['LOGIN_RATE_LIMITED', 'Bạn đăng nhập quá nhiều lần, vui lòng thử lại sau ít phút'],
  loginEmail: ['LOGIN_RATE_LIMITED', 'Bạn đăng nhập quá nhiều lần, vui lòng thử lại sau ít phút'],
  register: ['REGISTER_RATE_LIMITED', 'Bạn đăng ký quá nhiều lần, vui lòng thử lại sau ít phút'],
  verifyEmail: ['VERIFY_EMAIL_RATE_LIMITED', 'Bạn xác thực quá nhiều lần, vui lòng thử lại sau ít phút'],
  resendVerification: ['RESEND_VERIFICATION_RATE_LIMITED', RESEND_LIMIT_MESSAGE],
  resendVerificationEmail: ['RESEND_VERIFICATION_RATE_LIMITED', RESEND_LIMIT_MESSAGE],
  refresh: ['REFRESH_RATE_LIMITED', 'Bạn làm mới phiên quá nhiều lần, vui lòng thử lại sau ít phút'],
  reauth: ['REAUTH_RATE_LIMITED', 'Bạn thử quá nhiều lần, vui lòng thử lại sau ít phút'],
  avatar: ['AVATAR_RATE_LIMITED', 'Bạn đổi ảnh quá nhiều lần, vui lòng thử lại sau ít phút'],
};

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
 * @param {import('express').RequestHandler} deps.trustedOrigin Chặn origin lạ trên endpoint dùng cookie
 * @param {Partial<Record<keyof typeof AUTH_RATE_LIMITS, { max?: number, windowMs?: number }>>} [deps.rateLimits]
 */
export function createAuthRouter({ authService, refreshCookieSecure = true, trustedOrigin, rateLimits = {} }) {
  // Fail-closed: không mở endpoint dùng cookie khi thiếu lớp chống CSRF.
  if (!trustedOrigin) throw new TypeError('createAuthRouter cần trustedOrigin');

  const router = Router();
  const limitBy = (name, keyGenerator) => {
    const [code, message] = RATE_LIMIT_ERRORS[name];
    return createRateLimiter({ ...AUTH_RATE_LIMITS[name], ...rateLimits[name], keyGenerator, code, message });
  };
  const cookieOptions = { httpOnly: true, secure: refreshCookieSecure, sameSite: 'strict', path: REFRESH_COOKIE_PATH };

  const requireAuth = authenticate({ verify: (token) => authService.verifyAccessToken(token) });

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

  router.post('/register', limitBy('register'), validateBody(registerBodySchema), async (req, res) => {
    const user = await authService.register(req.body);
    res.status(201).json({ data: user });
  });

  router.post('/verify-email', limitBy('verifyEmail'), validateBody(verifyEmailBodySchema), async (req, res) => {
    const user = await authService.verifyEmail(req.body.token);
    res.json({ data: user });
  });

  // Luôn trả cùng một phản hồi để không lộ email nào đã đăng ký hay đã xác thực.
  router.post(
    '/resend-verification',
    limitBy('resendVerification'),
    validateBody(resendVerificationBodySchema),
    limitBy('resendVerificationEmail', (req) => req.body.email),
    async (req, res) => {
      await authService.resendVerification(req.body.email);
      res.status(202).json({
        data: { message: 'Nếu email thuộc một tài khoản chưa xác thực, liên kết mới sẽ được gửi trong ít phút' },
      });
    },
  );

  router.post(
    '/login',
    limitBy('login'),
    validateBody(loginBodySchema),
    limitBy('loginEmail', (req) => req.body.email),
    async (req, res) => {
      sendSession(res, await authService.login(req.body));
    },
  );

  router.post('/google', limitBy('login'), validateBody(googleLoginBodySchema), async (req, res) => {
    sendSession(res, await authService.loginWithGoogle(req.body));
  });

  router.post('/refresh', trustedOrigin, limitBy('refresh'), async (req, res) => {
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

  router.post('/logout', trustedOrigin, async (req, res) => {
    const token = refreshTokenFrom(req);
    if (token) await authService.logout(token);
    clearRefreshCookie(res);
    res.status(204).end();
  });

  router.get('/me', requireAuth, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await authService.getCurrentUser(req.auth.userId) });
  });

  router.patch('/me', requireAuth, validateBody(updateProfileBodySchema), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await authService.updateProfile(req.auth.userId, req.body) });
  });

  const byUser = (req) => req.auth.userId;
  const avatarLimiter = limitBy('avatar', byUser);
  const reauthLimiter = limitBy('reauth', byUser);

  router.put('/me/avatar', requireAuth, avatarLimiter, validateBody(updateAvatarBodySchema), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await authService.updateAvatar(req.auth.userId, req.body.image) });
  });

  router.delete('/me/avatar', requireAuth, avatarLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await authService.updateAvatar(req.auth.userId, null) });
  });

  router.put(
    '/me/password',
    trustedOrigin,
    requireAuth,
    validateBody(changePasswordBodySchema),
    reauthLimiter,
    async (req, res) => {
      res.set('Cache-Control', 'no-store');
      res.json({ data: await authService.changePassword(req.auth.userId, req.body, refreshTokenFrom(req)) });
    },
  );

  router.post('/logout-others', trustedOrigin, requireAuth, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ data: await authService.logoutOthers(req.auth.userId, refreshTokenFrom(req)) });
  });

  router.delete(
    '/me',
    trustedOrigin,
    requireAuth,
    validateBody(deleteAccountBodySchema),
    reauthLimiter,
    async (req, res) => {
      await authService.deleteAccount(req.auth.userId, req.body);
      clearRefreshCookie(res);
      res.status(204).end();
    },
  );

  return router;
}
