import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createAdminUsersService } from '../src/modules/admin-users/admin-users.service.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { hashPassword } from '../src/modules/auth/crypto.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const PASSWORD = 'MatKhau123';
const NEW_PASSWORD = 'MatKhauMoi1';
const EMAIL = 'an133@example.com';
const GOOGLE_EMAIL = 'google133@example.com';
const IMAGE = 'data:image/jpeg;base64,/9j/4AAQ';

const accessTokens = createAccessTokenService({
  secret: 'test_only_access_secret_at_least_32_bytes_long',
  issuer: 'cinema-core-api',
  audience: 'cinema-web-client',
});

describe.skipIf(!DB_URL)('Quản lý tài khoản cá nhân (PostgreSQL - #133)', () => {
  let db;
  let app;
  let googleSub;

  const login = (password = PASSWORD, email = EMAIL) =>
    request(app).post('/api/v1/auth/login').send({ email, password });
  const sessionOf = (res) => ({
    cookie: res.headers['set-cookie'][0].split(';')[0],
    bearer: `Bearer ${res.body.data.accessToken}`,
  });
  const open = async (...args) => sessionOf(await login(...args));
  const openGoogle = async () => sessionOf(await request(app).post('/api/v1/auth/google').send({ code: 'google' }));
  const call = (session, method, path) =>
    request(app)[method](`/api/v1/auth${path}`).set('authorization', session.bearer).set('cookie', session.cookie);
  const refreshStatus = async ({ cookie }) =>
    (await request(app).post('/api/v1/auth/refresh').set('cookie', cookie)).status;

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { max: 5 } });
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();
  });

  beforeEach(async () => {
    await db('bookings').where({ customer_email: EMAIL }).del();
    await db('users').whereIn('email', [EMAIL, GOOGLE_EMAIL]).del();
    await db('users').whereNotNull('deleted_at').del();
    await db('users').insert({
      email: EMAIL,
      password_hash: await hashPassword(PASSWORD, 4),
      full_name: 'Nguyễn An',
      phone: '0901234567',
      email_verified_at: new Date(),
    });
    googleSub = 'sub-133';
    app = createApp({
      authService: createAuthService({
        db,
        notificationClient: { sendEmailVerification: vi.fn() },
        webAppUrl: 'http://localhost:5173',
        accessTokens,
        bcryptRounds: 4,
        googleOAuthVerifier: {
          verifyAuthorizationCode: async () => ({ sub: googleSub, email: GOOGLE_EMAIL, fullName: 'Khách Google' }),
        },
      }),
    });
  });

  afterAll(async () => {
    await db?.destroy();
  });

  it('ảnh đại diện được lưu và trả lại sau khi tải lại; xóa được', async () => {
    const session = await open();
    expect((await call(session, 'put', '/me/avatar').send({ image: IMAGE })).status).toBe(200);
    const me = (await call(session, 'get', '/me')).body.data;
    expect(me).toMatchObject({ avatarUrl: IMAGE, hasPassword: true, googleLinked: false });
    expect(JSON.stringify(me)).not.toContain('$2b$');

    await call(session, 'delete', '/me/avatar');
    expect((await call(session, 'get', '/me')).body.data.avatarUrl).toBeNull();
  });

  it('đổi mật khẩu: sai mật khẩu cũ 422, trùng 422, đúng thì chỉ giữ phiên hiện tại', async () => {
    const current = await open();
    const other = await open();
    const change = (body) => call(current, 'put', '/me/password').send(body);

    const wrong = await change({ currentPassword: 'SaiMatKhau1', newPassword: NEW_PASSWORD });
    expect([wrong.status, wrong.body.error.code]).toEqual([422, 'PASSWORD_INCORRECT']);
    expect(wrong.body.error.details[0].field).toBe('currentPassword');
    const same = await change({ currentPassword: PASSWORD, newPassword: PASSWORD });
    expect(same.body.error.code).toBe('PASSWORD_UNCHANGED');

    expect((await change({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(200);
    expect(await refreshStatus(other)).toBe(401);
    expect(await refreshStatus(current)).toBe(200);
    expect((await login()).status).toBe(401);
    expect((await login(NEW_PASSWORD)).status).toBe(200);
  });

  it('tài khoản Google đặt mật khẩu lần đầu, phải xác nhận đúng tài khoản Google', async () => {
    const session = await openGoogle();
    expect((await call(session, 'get', '/me')).body.data).toMatchObject({ hasPassword: false, googleLinked: true });
    const set = () => call(session, 'put', '/me/password').send({ googleCode: 'code', newPassword: NEW_PASSWORD });

    googleSub = 'sub-nguoi-khac';
    expect((await set()).body.error.code).toBe('GOOGLE_REAUTH_FAILED');
    googleSub = 'sub-133';
    expect((await set()).body.data).toMatchObject({ hasPassword: true, googleLinked: true });
    expect((await login(NEW_PASSWORD, GOOGLE_EMAIL)).status).toBe(200);
  });

  it('đăng xuất thiết bị khác giữ phiên hiện tại, kể cả khi cookie đã xoay vòng', async () => {
    const current = await open();
    const others = [await open(), await open()];

    const res = await call(current, 'post', '/logout-others');
    expect(res.body.data).toEqual({ revokedSessions: 2 });
    for (const other of others) expect(await refreshStatus(other)).toBe(401);
    expect(await refreshStatus(current)).toBe(200);
  });

  it('không nhận ra phiên hiện tại thì 401 và không thu hồi phiên nào', async () => {
    const current = await open();
    const res = await call({ ...current, cookie: `refresh_token=${'x'.repeat(43)}` }, 'post', '/logout-others');
    expect(res.status).toBe(401);
    expect(await refreshStatus(current)).toBe(200);
  });

  it('phiên đã bị thu hồi không đăng xuất ngược được thiết bị hợp lệ dù Access Token còn hạn', async () => {
    const owner = await open();
    const revoked = await open();
    expect((await call(owner, 'post', '/logout-others')).body.data).toEqual({ revokedSessions: 1 });

    const res = await call(revoked, 'post', '/logout-others');
    expect([res.status, res.body.error?.code]).toEqual([401, 'REFRESH_TOKEN_INVALID']);
    expect(await refreshStatus(owner)).toBe(200);
  });

  it('cookie vừa xoay vòng của phiên còn sống vẫn đăng xuất được thiết bị khác', async () => {
    const current = await open();
    const other = await open();
    expect(await refreshStatus(current)).toBe(200);

    expect((await call(current, 'post', '/logout-others')).body.data).toEqual({ revokedSessions: 1 });
    expect(await refreshStatus(other)).toBe(401);
  });

  it('tài khoản đã xóa không gọi được đăng xuất thiết bị khác', async () => {
    const session = await open();
    expect((await call(session, 'delete', '/me').send({ password: PASSWORD })).status).toBe(204);
    const res = await call(session, 'post', '/logout-others');
    expect([res.status, res.body.error?.code]).toEqual([401, 'ACCESS_TOKEN_INVALID']);
  });

  it('xóa tài khoản: ẩn danh, thu hồi phiên, giữ nguyên đơn cũ, email đăng ký lại được', async () => {
    const session = await open();
    const other = await open();
    const user = await db('users').where({ email: EMAIL }).first();
    const showtime = await db('showtimes').first();
    await db('bookings').insert({
      booking_code: 'CVN-DEL133',
      user_id: user.id,
      showtime_id: showtime.id,
      customer_name: 'Nguyễn An',
      customer_email: EMAIL,
      total_amount_vnd: 95000,
      status: 'confirmed',
    });
    const before = await db('bookings').where({ booking_code: 'CVN-DEL133' }).first();

    expect((await call(session, 'delete', '/me').send({ password: 'SaiMatKhau1' })).status).toBe(422);
    expect((await call(session, 'delete', '/me').send({ password: PASSWORD })).status).toBe(204);

    const row = await db('users').where({ id: user.id }).first();
    expect(row).toMatchObject({ phone: null, avatar_url: null, password_hash: null, google_sub: null });
    expect(JSON.stringify(row)).not.toMatch(/an133|Nguyễn An/);
    expect(await db('bookings').where({ booking_code: 'CVN-DEL133' }).first()).toEqual(before);

    expect(await refreshStatus(session)).toBe(401);
    expect(await refreshStatus(other)).toBe(401);
    expect((await call(session, 'get', '/me')).status).toBe(401);
    expect((await call(session, 'patch', '/me').send({ fullName: 'Quay Lại' })).status).toBe(401);
    expect((await login()).status).toBe(401);

    const admin = createAdminUsersService({ db });
    expect((await admin.list({ q: user.id })).data).toEqual([]);
    await expect(admin.getById(user.id)).rejects.toMatchObject({ status: 404 });
    await expect(admin.update(user.id, { role: 'admin' })).rejects.toMatchObject({ status: 404 });

    const again = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: EMAIL, password: PASSWORD, fullName: 'Nguyễn An' });
    expect(again.status).toBe(201);
    expect(again.body.data.id).not.toBe(user.id);
  });

  it('tài khoản nội bộ không tự xóa được', async () => {
    const session = await open();
    await db('users').where({ email: EMAIL }).update({ role: 'staff' });
    const res = await call(session, 'delete', '/me').send({ password: PASSWORD });
    expect(res.body.error.code).toBe('ACCOUNT_DELETE_FORBIDDEN');
  });

  it('đăng nhập bằng mật khẩu cũ chạy song song với đổi mật khẩu không để lại phiên sống', async () => {
    for (let round = 0; round < 3; round += 1) {
      await db('users')
        .where({ email: EMAIL })
        .update({ password_hash: await hashPassword(PASSWORD, 4) });
      const current = await open();
      const [changed, ...logins] = await Promise.all([
        call(current, 'put', '/me/password').send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }),
        login(),
        login(),
      ]);
      expect(changed.status).toBe(200);
      for (const res of logins.filter((item) => item.status === 200)) {
        expect(await refreshStatus(sessionOf(res))).toBe(401);
      }
    }
  });
});
