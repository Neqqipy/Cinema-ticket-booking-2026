import request from 'supertest';
import { createLogger } from '@cinema/observability';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createAuthService, REFRESH_TOKEN_TTL_MS } from '../src/modules/auth/auth.service.js';
import { hashPassword, hashToken } from '../src/modules/auth/crypto.js';
import { ACCESS_TOKEN_TTL_SECONDS, createAccessTokenService } from '../src/modules/auth/tokens.js';

/**
 * Kiểm thử tích hợp Đăng nhập JWT, xoay vòng refresh token và phát hiện dùng lại (BR-08)
 * trên PostgreSQL thật. Local không cấu hình `TEST_CORE_DATABASE_URL` sẽ tự động skip.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;

const PASSWORD = 'MatKhau123';
const VERIFIED_EMAIL = 'da.xac.thuc@example.com';
const UNVERIFIED_EMAIL = 'chua.xac.thuc@example.com';

/** Lấy giá trị refresh token trong header `Set-Cookie`. */
const refreshTokenOf = (res) =>
  res.headers['set-cookie']
    ?.find((cookie) => cookie.startsWith('refresh_token='))
    ?.split(';')[0]
    .slice('refresh_token='.length);

describe.skipIf(!DB_URL)('Auth API: đăng nhập JWT và xoay vòng refresh token (PostgreSQL)', () => {
  let db;
  let clock;
  let app;
  let logLines;

  const login = (email = VERIFIED_EMAIL, password = PASSWORD) =>
    request(app).post('/api/v1/auth/login').send({ email, password });
  const refresh = (token) => request(app).post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${token}`);
  const me = (accessToken) => request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${accessToken}`);
  const advance = (ms) => {
    clock = new Date(clock.getTime() + ms);
  };

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { max: 2 } });
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
  });

  beforeEach(async () => {
    await db('users').del(); // CASCADE xóa refresh_tokens
    const passwordHash = await hashPassword(PASSWORD, 4);
    await db('users').insert([
      {
        email: VERIFIED_EMAIL,
        password_hash: passwordHash,
        full_name: 'Nguyễn Đã Xác Thực',
        email_verified_at: new Date('2026-12-01T00:00:00Z'),
      },
      { email: UNVERIFIED_EMAIL, password_hash: passwordHash, full_name: 'Trần Chưa Xác Thực' },
    ]);

    clock = new Date('2026-12-21T08:00:00Z');
    logLines = [];
    const now = () => clock;
    app = createApp({
      logger: createLogger({
        service: 'api',
        level: 'warn',
        destination: { write: (line) => logLines.push(JSON.parse(line)) },
      }),
      authService: createAuthService({
        db,
        notificationClient: { sendEmailVerification: vi.fn() },
        webAppUrl: 'http://localhost:5173',
        accessTokens: createAccessTokenService({
          secret: 'test_only_access_secret_at_least_32_bytes_long',
          issuer: 'cinema-core-api',
          audience: 'cinema-web-client',
          now,
        }),
        bcryptRounds: 4,
        now,
      }),
    });
  });

  afterAll(async () => {
    await db?.destroy();
  });

  describe('POST /api/v1/auth/login', () => {
    it('200: cấp Access Token dùng được cho /me và lưu bản băm refresh token trong một họ mới', async () => {
      const res = await login(' Da.Xac.Thuc@Example.com ');

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        tokenType: 'Bearer',
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        user: { email: VERIFIED_EMAIL, role: 'customer', emailVerified: true },
      });
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);

      const refreshToken = refreshTokenOf(res);
      const rows = await db('refresh_tokens').select();
      expect(rows).toHaveLength(1);
      expect(rows[0].token_hash).toBe(hashToken(refreshToken));
      expect(rows[0].token_hash).not.toBe(refreshToken);
      expect(rows[0].expires_at.getTime()).toBe(clock.getTime() + REFRESH_TOKEN_TTL_MS);
      expect(rows[0].revoked_at).toBeNull();

      const profile = await me(res.body.data.accessToken);
      expect(profile.status).toBe(200);
      expect(profile.body.data.email).toBe(VERIFIED_EMAIL);
    });

    it('mỗi lần đăng nhập mở một họ token riêng (đăng nhập trên nhiều thiết bị)', async () => {
      await login().expect(200);
      await login().expect(200);

      const families = await db('refresh_tokens').distinct('family_id');
      expect(families).toHaveLength(2);
    });

    it('401 INVALID_CREDENTIALS giống hệt nhau cho sai mật khẩu và email không tồn tại', async () => {
      const wrongPassword = await login(VERIFIED_EMAIL, 'SaiMatKhau1');
      const unknownEmail = await login('khong.ton.tai@example.com', PASSWORD);

      for (const res of [wrongPassword, unknownEmail]) {
        expect(res.status).toBe(401);
        expect(res.body.error).toMatchObject({
          code: 'INVALID_CREDENTIALS',
          message: 'Email hoặc mật khẩu không đúng',
        });
        expect(refreshTokenOf(res)).toBeUndefined();
      }
      expect(await db('refresh_tokens').count('* as count').first()).toEqual({ count: '0' });
    });

    it('403 EMAIL_NOT_VERIFIED khi đúng mật khẩu nhưng chưa xác thực email', async () => {
      const res = await login(UNVERIFIED_EMAIL);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
      expect(refreshTokenOf(res)).toBeUndefined();
    });
  });

  describe('Access Token hết hạn', () => {
    it('401 ACCESS_TOKEN_EXPIRED sau 15 phút, refresh xong thì dùng lại được', async () => {
      const loginRes = await login();
      advance(ACCESS_TOKEN_TTL_SECONDS * 1000);

      const expired = await me(loginRes.body.data.accessToken);
      expect(expired.status).toBe(401);
      expect(expired.body.error.code).toBe('ACCESS_TOKEN_EXPIRED');

      const refreshed = await refresh(refreshTokenOf(loginRes));
      expect(refreshed.status).toBe(200);
      await me(refreshed.body.data.accessToken).expect(200);
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('200: xoay vòng, token cũ bị thu hồi và trỏ replaced_by_id tới token mới cùng họ', async () => {
      const first = refreshTokenOf(await login());

      const res = await refresh(first);

      expect(res.status).toBe(200);
      const second = refreshTokenOf(res);
      expect(second).toBeDefined();
      expect(second).not.toBe(first);

      const oldRow = await db('refresh_tokens')
        .where({ token_hash: hashToken(first) })
        .first();
      const newRow = await db('refresh_tokens')
        .where({ token_hash: hashToken(second) })
        .first();
      expect(oldRow.revoked_at).not.toBeNull();
      expect(oldRow.replaced_by_id).toBe(newRow.id);
      expect(newRow.family_id).toBe(oldRow.family_id);
      expect(newRow.revoked_at).toBeNull();
    });

    it('phát hiện dùng lại: gửi lại token cũ trả 401 và phiên mới nhất cùng họ cũng bị đăng xuất', async () => {
      const first = refreshTokenOf(await login());
      const second = refreshTokenOf(await refresh(first));

      // Kẻ tấn công gửi lại token đã xoay.
      const reuse = await refresh(first);
      expect(reuse.status).toBe(401);
      expect(reuse.body.error.code).toBe('REFRESH_TOKEN_REUSED');
      // Ghi log cảnh báo kèm định danh để điều tra, không ghi token.
      const warning = logLines.find((line) => line.msg?.includes('dùng lại'));
      expect(warning).toMatchObject({ level: 'warn', familyId: expect.any(String), userId: expect.any(String) });
      expect(JSON.stringify(logLines)).not.toContain(first);

      // Người dùng thật đang giữ token mới nhất cũng bị đăng xuất.
      const latest = await refresh(second);
      expect(latest.status).toBe(401);

      const active = await db('refresh_tokens').whereNull('revoked_at');
      expect(active).toHaveLength(0);
    });

    it('chỉ thu hồi họ bị dùng lại, phiên đăng nhập trên thiết bị khác vẫn hoạt động', async () => {
      const deviceA = refreshTokenOf(await login());
      const deviceB = refreshTokenOf(await login());
      await refresh(deviceA).expect(200);

      await refresh(deviceA).expect(401);

      await refresh(deviceB).expect(200);
    });

    it('401 REFRESH_TOKEN_INVALID khi token hết hạn sau 7 ngày hoặc không tồn tại', async () => {
      const token = refreshTokenOf(await login());
      advance(REFRESH_TOKEN_TTL_MS);

      const expired = await refresh(token);
      expect(expired.status).toBe(401);
      expect(expired.body.error.code).toBe('REFRESH_TOKEN_INVALID');

      const unknown = await refresh('x'.repeat(43));
      expect(unknown.status).toBe(401);
      expect(unknown.body.error.code).toBe('REFRESH_TOKEN_INVALID');
    });

    it('hai request làm mới song song cùng một token: chỉ một request thành công', async () => {
      const token = refreshTokenOf(await login());

      const results = await Promise.all([refresh(token), refresh(token)]);

      expect(results.map((res) => res.status).sort()).toEqual([200, 401]);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('204: thu hồi cả họ token, refresh sau đó bị từ chối', async () => {
      const first = refreshTokenOf(await login());
      const second = refreshTokenOf(await refresh(first));

      const res = await request(app).post('/api/v1/auth/logout').set('Cookie', `refresh_token=${second}`);

      expect(res.status).toBe(204);
      expect(await db('refresh_tokens').whereNull('revoked_at')).toHaveLength(0);
      await refresh(second).expect(401);
    });

    it('refresh và logout song song cùng một token: không còn token nào hiệu lực dù request nào chạy trước', async () => {
      const token = refreshTokenOf(await login());

      const [refreshed, loggedOut] = await Promise.all([
        refresh(token),
        request(app).post('/api/v1/auth/logout').set('Cookie', `refresh_token=${token}`),
      ]);

      expect(loggedOut.status).toBe(204);
      expect([200, 401]).toContain(refreshed.status);
      expect(await db('refresh_tokens').whereNull('revoked_at')).toHaveLength(0);
    });

    it('logout bằng token cũ đã xoay song song với refresh token mới nhất: cả họ vẫn bị thu hồi hết', async () => {
      const first = refreshTokenOf(await login());
      const second = refreshTokenOf(await refresh(first));

      const [refreshed, loggedOut] = await Promise.all([
        refresh(second),
        request(app).post('/api/v1/auth/logout').set('Cookie', `refresh_token=${first}`),
      ]);

      expect(loggedOut.status).toBe(204);
      expect([200, 401]).toContain(refreshed.status);
      expect(await db('refresh_tokens').whereNull('revoked_at')).toHaveLength(0);
    });
  });
});
