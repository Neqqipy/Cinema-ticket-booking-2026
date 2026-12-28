import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { generateOpenApiDocument } from '../src/openapi/document.js';

/** Tầng HTTP của ảnh đại diện, mật khẩu, thiết bị khác và xóa tài khoản (Issue #133) với service giả. */
const accessTokens = createAccessTokenService({
  secret: 'test_only_access_secret_at_least_32_bytes_long',
  issuer: 'cinema-core-api',
  audience: 'cinema-web-client',
});
const USER_ID = '11111111-1111-4111-8111-111111111111';
const COOKIE = 'a'.repeat(43);
const IMAGE = 'data:image/jpeg;base64,/9j/4AAQ';
const NEW_PASSWORD = { currentPassword: 'MatKhau123', newPassword: 'MatKhauMoi1' };

async function buildApp() {
  const authService = {
    updateAvatar: vi.fn(async (id, avatarUrl) => ({ id, avatarUrl })),
    changePassword: vi.fn(async (id) => ({ id })),
    logoutOthers: vi.fn(async () => ({ revokedSessions: 2 })),
    deleteAccount: vi.fn(async () => {}),
    verifyAccessToken: (token) => accessTokens.verify(token),
  };
  const app = createApp({ authService, corsOrigins: ['https://web.example'] });
  const token = await accessTokens.sign({ id: USER_ID, role: 'customer', cinema_id: null });
  const call = (method, path) =>
    request(app)
      [method](`/api/v1/auth${path}`)
      .set('authorization', `Bearer ${token}`)
      .set('cookie', `refresh_token=${COOKIE}`);
  return { app, authService, call };
}

it('401 trên cả 5 endpoint khi chưa đăng nhập', async () => {
  const { app } = await buildApp();
  for (const [method, path] of [
    ['put', '/me/avatar'],
    ['delete', '/me/avatar'],
    ['put', '/me/password'],
    ['post', '/logout-others'],
    ['delete', '/me'],
  ]) {
    expect((await request(app)[method](`/api/v1/auth${path}`)).status, `${method} ${path}`).toBe(401);
  }
});

it('đổi và xóa ảnh đại diện, 422 khi ảnh sai', async () => {
  const { authService, call } = await buildApp();

  expect((await call('put', '/me/avatar').send({ image: IMAGE })).body.data.avatarUrl).toBe(IMAGE);
  expect((await call('delete', '/me/avatar')).body.data.avatarUrl).toBeNull();
  expect((await call('put', '/me/avatar').send({ image: 'data:image/svg+xml;base64,AAAA' })).status).toBe(422);
  expect(authService.updateAvatar).toHaveBeenCalledTimes(2);
});

it('đổi mật khẩu và đăng xuất thiết bị khác nhận refresh token từ cookie', async () => {
  const { authService, call } = await buildApp();

  expect((await call('put', '/me/password').send(NEW_PASSWORD)).status).toBe(200);
  expect(authService.changePassword).toHaveBeenCalledWith(USER_ID, NEW_PASSWORD, COOKIE);
  const others = await call('post', '/logout-others');
  expect(others.body.data).toEqual({ revokedSessions: 2 });
  expect(others.headers['cache-control']).toBe('no-store');
  expect(authService.logoutOthers).toHaveBeenCalledWith(USER_ID, COOKIE);
});

it('xóa tài khoản trả 204 và xóa cookie; thiếu xác nhận thì 422', async () => {
  const { authService, call } = await buildApp();

  expect((await call('delete', '/me').send({})).status).toBe(422);
  expect(authService.deleteAccount).not.toHaveBeenCalled();
  const res = await call('delete', '/me').send({ password: 'MatKhau123' });
  expect(res.status).toBe(204);
  expect(res.headers['set-cookie'][0]).toMatch(/^refresh_token=;.*Expires=Thu, 01 Jan 1970/);
});

describe('bảo vệ thao tác nhạy cảm', () => {
  it('403 với origin lạ', async () => {
    const { call } = await buildApp();
    for (const [method, path] of [
      ['put', '/me/password'],
      ['post', '/logout-others'],
      ['delete', '/me'],
    ]) {
      const res = await call(method, path).set('origin', 'https://evil.example').send({});
      expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    }
  });

  it('đổi mật khẩu và xóa tài khoản dùng chung giới hạn 10 lần theo tài khoản', async () => {
    const { authService, call } = await buildApp();
    for (let i = 0; i < 10; i += 1) await call('put', '/me/password').send(NEW_PASSWORD);

    const blocked = await call('delete', '/me').send({ password: 'x' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('REAUTH_RATE_LIMITED');
    expect(authService.deleteAccount).not.toHaveBeenCalled();
  });
});

it('OpenAPI mô tả đủ các endpoint mới', () => {
  const { paths } = generateOpenApiDocument();
  expect(paths['/api/v1/auth/me/avatar'].put.operationId).toBe('updateCurrentUserAvatar');
  expect(paths['/api/v1/auth/me/avatar'].delete.operationId).toBe('deleteCurrentUserAvatar');
  expect(paths['/api/v1/auth/me/password'].put.operationId).toBe('changeCurrentUserPassword');
  expect(paths['/api/v1/auth/logout-others'].post.operationId).toBe('logoutOtherSessions');
  expect(paths['/api/v1/auth/me'].delete.operationId).toBe('deleteCurrentUser');
});
