import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { envSchema } from '../src/config/env.js';
import { HttpError } from '../src/http/errors.js';
import { createGoogleOAuthVerifier } from '../src/modules/auth/google-oauth.js';

const CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
const CLIENT_SECRET = 'test-client-secret';

const USER_DTO = { id: 'u-google-1', email: 'khach@example.com', fullName: 'Khách Google', role: 'customer' };

const googleSession = () => ({
  user: USER_DTO,
  accessToken: 'google.access.jwt',
  expiresIn: 900,
  refreshToken: 'g'.repeat(43),
  refreshTokenExpiresAt: new Date('2026-12-28T08:00:00Z'),
});

const refreshCookie = (res) => res.headers['set-cookie']?.find((cookie) => cookie.startsWith('refresh_token='));

describe('createGoogleOAuthVerifier', () => {
  let privateKey;
  let jwks;

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = 'google-test-key';
    publicJwk.alg = 'RS256';
    publicJwk.use = 'sig';
    jwks = createLocalJWKSet({ keys: [publicJwk] });
  });

  async function signGoogleIdToken(claims = {}) {
    return new SignJWT({
      sub: 'google-sub-123',
      email: 'Khach.Hang@Example.com',
      email_verified: true,
      name: 'Nguyễn Minh',
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'google-test-key' })
      .setIssuer('https://accounts.google.com')
      .setAudience(CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
  }

  it('đổi authorization code với redirect_uri=postmessage và xác thực chữ ký id_token', async () => {
    const idToken = await signGoogleIdToken();
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 }));
    const verifier = createGoogleOAuthVerifier({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, fetchImpl, jwks });

    const profile = await verifier.verifyAuthorizationCode('auth-code-123');

    expect(profile).toEqual({
      sub: 'google-sub-123',
      email: 'khach.hang@example.com',
      fullName: 'Nguyễn Minh',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.body.get('code')).toBe('auth-code-123');
    expect(init.body.get('redirect_uri')).toBe('postmessage');
    expect(init.body.get('grant_type')).toBe('authorization_code');
  });

  it('403 GOOGLE_EMAIL_NOT_VERIFIED khi email Google chưa xác thực', async () => {
    const idToken = await signGoogleIdToken({ email_verified: false });
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 }));
    const verifier = createGoogleOAuthVerifier({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, fetchImpl, jwks });

    await expect(verifier.verifyAuthorizationCode('code')).rejects.toMatchObject({
      status: 403,
      code: 'GOOGLE_EMAIL_NOT_VERIFIED',
    });
  });

  it('401 GOOGLE_AUTH_INVALID khi Google từ chối code hoặc sai audience', async () => {
    const badCodeFetch = vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }));
    const verifier1 = createGoogleOAuthVerifier({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      fetchImpl: badCodeFetch,
      jwks,
    });
    await expect(verifier1.verifyAuthorizationCode('expired')).rejects.toMatchObject({
      status: 401,
      code: 'GOOGLE_AUTH_INVALID',
    });

    const wrongAudToken = await new SignJWT({ sub: 's1', email: 'a@b.com', email_verified: true })
      .setProtectedHeader({ alg: 'RS256', kid: 'google-test-key' })
      .setIssuer('https://accounts.google.com')
      .setAudience('other-client-id')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
    const verifier2 = createGoogleOAuthVerifier({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      fetchImpl: vi.fn(async () => new Response(JSON.stringify({ id_token: wrongAudToken }), { status: 200 })),
      jwks,
    });
    await expect(verifier2.verifyAuthorizationCode('code')).rejects.toMatchObject({
      status: 401,
      code: 'GOOGLE_AUTH_INVALID',
    });
  });

  it('503 GOOGLE_AUTH_UNAVAILABLE khi lỗi mạng hoặc Google trả 5xx', async () => {
    const networkErrVerifier = createGoogleOAuthVerifier({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      fetchImpl: vi.fn(async () => {
        throw new Error('ECONNRESET');
      }),
      jwks,
    });
    await expect(networkErrVerifier.verifyAuthorizationCode('code')).rejects.toMatchObject({
      status: 503,
      code: 'GOOGLE_AUTH_UNAVAILABLE',
    });

    const serverErrVerifier = createGoogleOAuthVerifier({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      fetchImpl: vi.fn(async () => new Response('upstream error', { status: 502 })),
      jwks,
    });
    await expect(serverErrVerifier.verifyAuthorizationCode('code')).rejects.toMatchObject({
      status: 503,
      code: 'GOOGLE_AUTH_UNAVAILABLE',
    });

    const idToken = await signGoogleIdToken();
    const logger = { warn: vi.fn(), error: vi.fn() };
    const failingJwks = vi.fn(async () => {
      const err = new Error('JWKS fetch timed out');
      err.code = 'ERR_JWKS_TIMEOUT';
      throw err;
    });
    const jwksErrVerifier = createGoogleOAuthVerifier({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      fetchImpl: vi.fn(async () => new Response(JSON.stringify({ id_token: idToken }), { status: 200 })),
      jwks: failingJwks,
      logger,
    });
    await expect(jwksErrVerifier.verifyAuthorizationCode('code')).rejects.toMatchObject({
      status: 503,
      code: 'GOOGLE_AUTH_UNAVAILABLE',
    });
    expect(logger.warn).toHaveBeenCalled();

    const invalidClientLogger = { warn: vi.fn(), error: vi.fn() };
    const invalidClientVerifier = createGoogleOAuthVerifier({
      clientId: CLIENT_ID,
      clientSecret: 'wrong-secret',
      fetchImpl: vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_client' }), { status: 401 })),
      jwks,
      logger: invalidClientLogger,
    });
    await expect(invalidClientVerifier.verifyAuthorizationCode('code')).rejects.toMatchObject({
      status: 401,
      code: 'GOOGLE_AUTH_INVALID',
    });
    expect(invalidClientLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({ googleError: 'invalid_client' }),
      expect.any(String),
    );
  });
});

describe('POST /api/v1/auth/google (tầng HTTP)', () => {
  function buildApp(overrides = {}) {
    const authService = {
      loginWithGoogle: vi.fn(async () => googleSession()),
      ...overrides,
    };
    return { app: createApp({ authService }), authService };
  }

  it('200: trả Access Token và đặt cookie refresh_token HttpOnly, Secure, SameSite=Strict', async () => {
    const { app, authService } = buildApp();

    const res = await request(app).post('/api/v1/auth/google').send({ code: '  google-code-abc  ', role: 'admin' });

    expect(res.status).toBe(200);
    expect(authService.loginWithGoogle).toHaveBeenCalledWith({ code: 'google-code-abc' });
    expect(res.body.data).toEqual({
      accessToken: 'google.access.jwt',
      tokenType: 'Bearer',
      expiresIn: 900,
      user: USER_DTO,
    });
    expect(res.headers['cache-control']).toBe('no-store');
    const cookie = refreshCookie(res);
    expect(cookie).toContain(`refresh_token=${'g'.repeat(43)}`);
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; Secure/);
    expect(cookie).toMatch(/; SameSite=Strict/);
  });

  it('422 khi thiếu hoặc rỗng code, không gọi service', async () => {
    const { app, authService } = buildApp();

    const res = await request(app).post('/api/v1/auth/google').send({ code: '   ' });

    expect(res.status).toBe(422);
    expect(authService.loginWithGoogle).not.toHaveBeenCalled();
  });

  it('403 GOOGLE_LOGIN_ROLE_FORBIDDEN từ service, không đặt cookie', async () => {
    const { app } = buildApp({
      loginWithGoogle: vi
        .fn()
        .mockRejectedValue(
          new HttpError(403, 'GOOGLE_LOGIN_ROLE_FORBIDDEN', 'Đăng nhập Google chỉ áp dụng cho tài khoản khách hàng'),
        ),
    });

    const res = await request(app).post('/api/v1/auth/google').send({ code: 'valid-code' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('GOOGLE_LOGIN_ROLE_FORBIDDEN');
    expect(refreshCookie(res)).toBeUndefined();
  });
});

describe('envSchema (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)', () => {
  const baseEnv = {
    NODE_ENV: 'test',
    API_PORT: '3000',
    CORE_DATABASE_URL: 'postgresql://postgres:pw@localhost:5432/cinema_core',
    CORS_ORIGIN: 'http://localhost:5173',
    NOTIFICATION_SERVICE_URL: 'http://localhost:3002',
    PAYMENT_SERVICE_URL: 'http://localhost:3001',
    INTERNAL_API_KEY: 'a'.repeat(32),
    SERVICE_TOKEN_ED25519_PRIVATE_KEY_BASE64: 'MC4CAQAwBQYDK2VwBCIEICnnfCmsK63cez6C/ZpLlGi94GwAy0uMGZd/IgJixuBk',
    WEB_APP_URL: 'http://localhost:5173',
    JWT_ACCESS_SECRET: 'b'.repeat(32),
    QR_TICKET_HMAC_SECRET: 'c'.repeat(32),
    JWT_ISSUER: 'cinema-core-api',
    JWT_AUDIENCE: 'cinema-web-client',
    PAYMENT_WEBHOOK_HMAC_SECRET: 'd'.repeat(32),
  };

  it('chấp nhận khi bỏ trống cả hai hoặc khai báo đủ cả cặp, từ chối khi chỉ có một nửa', () => {
    expect(envSchema.safeParse(baseEnv).success).toBe(true);
    expect(
      envSchema.safeParse({ ...baseEnv, GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET }).success,
    ).toBe(true);
    expect(envSchema.safeParse({ ...baseEnv, GOOGLE_CLIENT_ID: CLIENT_ID }).success).toBe(false);
    expect(envSchema.safeParse({ ...baseEnv, GOOGLE_CLIENT_SECRET: CLIENT_SECRET }).success).toBe(false);
  });
});
