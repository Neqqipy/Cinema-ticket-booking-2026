import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/http/errors.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';

/** Kiểm thử tầng HTTP của đăng nhập, làm mới phiên, đăng xuất và /me với service giả (không cần CSDL). */

const REFRESH_TOKEN = 'a'.repeat(43);
const USER_DTO = { id: 'u-1', email: 'an@example.com', role: 'customer' };

const accessTokens = createAccessTokenService({
  secret: 'test_only_access_secret_at_least_32_bytes_long',
  issuer: 'cinema-core-api',
  audience: 'cinema-web-client',
});

const session = (refreshToken = 'b'.repeat(43)) => ({
  user: USER_DTO,
  accessToken: 'access.jwt.token',
  expiresIn: 900,
  refreshToken,
  refreshTokenExpiresAt: new Date('2026-12-28T08:00:00Z'),
});

function buildApp(overrides = {}, appOptions = {}) {
  const authService = {
    login: vi.fn(async () => session()),
    refresh: vi.fn(async () => session('c'.repeat(43))),
    logout: vi.fn(async () => {}),
    verifyAccessToken: (token) => accessTokens.verify(token),
    getCurrentUser: vi.fn(async (userId) => ({ ...USER_DTO, id: userId })),
    ...overrides,
  };
  return { app: createApp({ authService, ...appOptions }), authService };
}

const refreshCookie = (res) => res.headers['set-cookie']?.find((cookie) => cookie.startsWith('refresh_token='));

describe('POST /api/v1/auth/login (tầng HTTP)', () => {
  it('200: Access Token trong body, refresh token chỉ nằm trong cookie HttpOnly, Secure, SameSite=Strict, Path giới hạn', async () => {
    const { app, authService } = buildApp();

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: '  An@Example.com ', password: 'MatKhau123', role: 'admin' });

    expect(res.status).toBe(200);
    expect(authService.login).toHaveBeenCalledWith({ email: 'an@example.com', password: 'MatKhau123' });
    expect(res.body.data).toEqual({
      accessToken: 'access.jwt.token',
      tokenType: 'Bearer',
      expiresIn: 900,
      user: USER_DTO,
    });
    expect(JSON.stringify(res.body)).not.toContain('b'.repeat(43));
    expect(res.headers['cache-control']).toBe('no-store');

    const cookie = refreshCookie(res);
    expect(cookie).toContain(`refresh_token=${'b'.repeat(43)}`);
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; Secure/);
    expect(cookie).toMatch(/; SameSite=Strict/);
    expect(cookie).toMatch(/; Path=\/api\/v1\/auth(;|$)/);
    expect(cookie).toContain('Expires=Mon, 28 Dec 2026 08:00:00 GMT');
  });

  it('bỏ cờ Secure khi cấu hình REFRESH_COOKIE_SECURE=false (chạy local qua http)', async () => {
    const { app } = buildApp({}, { refreshCookieSecure: false });

    const res = await request(app).post('/api/v1/auth/login').send({ email: 'an@example.com', password: 'x' });

    expect(refreshCookie(res)).not.toMatch(/Secure/);
    expect(refreshCookie(res)).toMatch(/HttpOnly/);
  });

  it('422 khi thiếu email hoặc mật khẩu, không gọi service', async () => {
    const { app, authService } = buildApp();

    const res = await request(app).post('/api/v1/auth/login').send({ email: 'sai' });

    expect(res.status).toBe(422);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['email', 'password']));
    expect(authService.login).not.toHaveBeenCalled();
  });

  it('401 INVALID_CREDENTIALS từ service, không đặt cookie', async () => {
    const { app } = buildApp({
      login: vi.fn().mockRejectedValue(new HttpError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng')),
    });

    const res = await request(app).post('/api/v1/auth/login').send({ email: 'an@example.com', password: 'sai' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(refreshCookie(res)).toBeUndefined();
  });
});

describe('POST /api/v1/auth/refresh (tầng HTTP)', () => {
  it('200: đọc refresh token từ cookie và đặt cookie mới', async () => {
    const { app, authService } = buildApp();

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `theme=dark; refresh_token=${REFRESH_TOKEN}`);

    expect(res.status).toBe(200);
    expect(authService.refresh).toHaveBeenCalledWith(REFRESH_TOKEN);
    expect(refreshCookie(res)).toContain(`refresh_token=${'c'.repeat(43)}`);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('401 REFRESH_TOKEN_INVALID khi thiếu cookie hoặc cookie sai định dạng, không gọi service', async () => {
    const { app, authService } = buildApp();

    for (const cookie of [undefined, 'refresh_token=', 'refresh_token=ngan', `refresh_token=${'!'.repeat(43)}`]) {
      const req = request(app).post('/api/v1/auth/refresh');
      const res = await (cookie ? req.set('Cookie', cookie) : req);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('REFRESH_TOKEN_INVALID');
    }
    expect(authService.refresh).not.toHaveBeenCalled();
  });

  it('401 REFRESH_TOKEN_REUSED từ service thì xóa cookie', async () => {
    const { app } = buildApp({
      refresh: vi.fn().mockRejectedValue(new HttpError(401, 'REFRESH_TOKEN_REUSED', 'Phiên đã bị thu hồi')),
    });

    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${REFRESH_TOKEN}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    expect(refreshCookie(res)).toMatch(/^refresh_token=;.*Expires=Thu, 01 Jan 1970/);
    expect(refreshCookie(res)).toMatch(/Path=\/api\/v1\/auth/);
  });
});

describe('POST /api/v1/auth/logout (tầng HTTP)', () => {
  it('204: thu hồi phiên theo cookie và xóa cookie', async () => {
    const { app, authService } = buildApp();

    const res = await request(app).post('/api/v1/auth/logout').set('Cookie', `refresh_token=${REFRESH_TOKEN}`);

    expect(res.status).toBe(204);
    expect(authService.logout).toHaveBeenCalledWith(REFRESH_TOKEN);
    expect(refreshCookie(res)).toMatch(/^refresh_token=;.*HttpOnly/);
  });

  it('204 kể cả khi không có cookie (gọi lại nhiều lần vẫn an toàn)', async () => {
    const { app, authService } = buildApp();

    const res = await request(app).post('/api/v1/auth/logout');

    expect(res.status).toBe(204);
    expect(authService.logout).not.toHaveBeenCalled();
  });
});

describe('GET /api/v1/auth/me (middleware authenticate)', () => {
  it('200 với Bearer token hợp lệ', async () => {
    const { app, authService } = buildApp();
    const token = await accessTokens.sign({ id: 'u-42', role: 'customer', cinema_id: null });

    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(authService.getCurrentUser).toHaveBeenCalledWith('u-42');
    expect(res.body.data.id).toBe('u-42');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('401 AUTH_REQUIRED kèm WWW-Authenticate khi thiếu hoặc sai dạng header Authorization', async () => {
    const { app } = buildApp();

    for (const header of [undefined, 'Basic abc', 'Bearer', 'Bearer khong-phai-jwt']) {
      const req = request(app).get('/api/v1/auth/me');
      const res = await (header ? req.set('Authorization', header) : req);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_REQUIRED');
      expect(res.headers['www-authenticate']).toBe('Bearer');
    }
  });

  it('401 ACCESS_TOKEN_INVALID với token alg: none', async () => {
    const { app, authService } = buildApp();
    const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${part({ alg: 'none', typ: 'JWT' })}.${part({
      sub: 'u-1',
      role: 'admin',
      iss: 'cinema-core-api',
      aud: 'cinema-web-client',
      iat: now,
      exp: now + 900,
    })}.`;

    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${unsigned}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('ACCESS_TOKEN_INVALID');
    expect(res.headers['www-authenticate']).toBe('Bearer error="invalid_token"');
    expect(authService.getCurrentUser).not.toHaveBeenCalled();
  });
});
