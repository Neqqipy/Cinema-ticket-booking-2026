import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { DEMO_PASSWORD, DEMO_USERS } from '../src/db/seeds/01_demo_users.js';
import { createAuthService, EMAIL_VERIFICATION_TTL_MS } from '../src/modules/auth/auth.service.js';
import { hashToken } from '../src/modules/auth/crypto.js';

/**
 * Kiểm thử trên PostgreSQL thật: CI cấp CSDL qua `TEST_CORE_DATABASE_URL`.
 * Local: trỏ biến này tới một CSDL trống dành riêng cho test (mọi bảng bị xóa và tạo lại).
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;

const validBody = () => ({
  email: 'khach.moi@example.com',
  password: 'MatKhau123',
  fullName: 'Nguyễn Khách Mới',
  phone: '0912345678',
});

describe.skipIf(!DB_URL)('Auth API: đăng ký và xác thực email (PostgreSQL)', () => {
  let db;
  let notificationClient;
  let clock;

  const buildApp = () =>
    createApp({
      authService: createAuthService({
        db,
        notificationClient,
        webAppUrl: 'http://localhost:5173',
        bcryptRounds: 4,
        now: () => clock,
      }),
    });

  const tokenFromLastEmail = () => {
    const { verifyUrl } = notificationClient.sendEmailVerification.mock.lastCall[0];
    return new URL(verifyUrl).searchParams.get('token');
  };

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { max: 2 } });
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
  });

  beforeEach(async () => {
    await db('users').del(); // CASCADE xóa refresh_tokens, email_verifications
    clock = new Date('2026-12-20T12:00:00Z');
    notificationClient = { sendEmailVerification: vi.fn().mockResolvedValue(undefined) };
  });

  // Trả lại biến môi trường đã stub kể cả khi test lỗi giữa chừng.
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await db?.destroy();
  });

  describe('POST /api/v1/auth/register', () => {
    it('201: tạo customer chưa xác thực, response không có password_hash', async () => {
      const res = await request(buildApp()).post('/api/v1/auth/register').send(validBody());

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        email: 'khach.moi@example.com',
        fullName: 'Nguyễn Khách Mới',
        phone: '0912345678',
        role: 'customer',
        cinemaId: null,
        emailVerified: false,
      });
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    });

    it('DB chỉ lưu bản băm bcrypt, không lưu mật khẩu thô', async () => {
      await request(buildApp()).post('/api/v1/auth/register').send(validBody()).expect(201);

      const row = await db('users').where({ email: 'khach.moi@example.com' }).first();
      expect(row.password_hash).not.toBe('MatKhau123');
      expect(row.password_hash).not.toContain('MatKhau123');
      expect(row.password_hash).toMatch(/^\$2b\$04\$/);
      await expect(bcrypt.compare('MatKhau123', row.password_hash)).resolves.toBe(true);
    });

    it('lưu SHA-256 của mã xác thực (hạn 24 giờ) và gửi liên kết qua Notification Service', async () => {
      await request(buildApp()).post('/api/v1/auth/register').send(validBody()).expect(201);

      expect(notificationClient.sendEmailVerification).toHaveBeenCalledTimes(1);
      const payload = notificationClient.sendEmailVerification.mock.lastCall[0];
      expect(payload).toMatchObject({ to: 'khach.moi@example.com', fullName: 'Nguyễn Khách Mới' });
      expect(payload.verifyUrl).toMatch(/^http:\/\/localhost:5173\/verify-email\?token=[\w-]{43}$/);

      const token = tokenFromLastEmail();
      const verification = await db('email_verifications').first();
      expect(verification.token_hash).toBe(hashToken(token));
      expect(verification.token_hash).not.toBe(token);
      expect(verification.expires_at.getTime()).toBe(clock.getTime() + EMAIL_VERIFICATION_TTL_MS);
    });

    it('chuẩn hóa email (trim, chữ thường) và bỏ qua trường role do client gửi', async () => {
      const res = await request(buildApp())
        .post('/api/v1/auth/register')
        .send({ ...validBody(), email: '  Khach.Moi@Example.COM ', role: 'admin' });

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ email: 'khach.moi@example.com', role: 'customer' });
    });

    it('409: email đã tồn tại (không phân biệt hoa thường)', async () => {
      const app = buildApp();
      await request(app).post('/api/v1/auth/register').send(validBody()).expect(201);

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ ...validBody(), email: 'KHACH.MOI@example.com' });

      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({ code: 'EMAIL_ALREADY_EXISTS', requestId: expect.any(String) });
      expect(await db('users').count({ n: '*' }).first()).toEqual({ n: '1' });
    });

    it('422: dữ liệu sai, trả lỗi từng trường và không ghi CSDL', async () => {
      const res = await request(buildApp())
        .post('/api/v1/auth/register')
        .send({ email: 'khong-phai-email', password: 'ngan', fullName: '' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.map((d) => d.field)).toEqual(
        expect.arrayContaining(['email', 'password', 'fullName']),
      );
      expect(await db('users').count({ n: '*' }).first()).toEqual({ n: '0' });
      expect(notificationClient.sendEmailVerification).not.toHaveBeenCalled();
    });

    it('vẫn 201 khi Notification Service lỗi (tài khoản đã được tạo)', async () => {
      notificationClient.sendEmailVerification.mockRejectedValue(new Error('ECONNREFUSED'));

      const res = await request(buildApp()).post('/api/v1/auth/register').send(validBody());

      expect(res.status).toBe(201);
      expect(await db('users').where({ email: 'khach.moi@example.com' }).first()).toBeDefined();
    });
  });

  describe('POST /api/v1/auth/verify-email', () => {
    async function registerAndGetToken(app) {
      await request(app).post('/api/v1/auth/register').send(validBody()).expect(201);
      return tokenFromLastEmail();
    }

    it('200: xác thực email bằng mã hợp lệ', async () => {
      const app = buildApp();
      const token = await registerAndGetToken(app);

      const res = await request(app).post('/api/v1/auth/verify-email').send({ token });

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ email: 'khach.moi@example.com', emailVerified: true });
      const row = await db('users').where({ email: 'khach.moi@example.com' }).first();
      expect(row.email_verified_at).toEqual(clock);
    });

    it('400: mã chỉ dùng được một lần', async () => {
      const app = buildApp();
      const token = await registerAndGetToken(app);
      await request(app).post('/api/v1/auth/verify-email').send({ token }).expect(200);

      const res = await request(app).post('/api/v1/auth/verify-email').send({ token });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('EMAIL_VERIFICATION_INVALID');
    });

    it('400: mã đã hết hạn sau 24 giờ', async () => {
      const app = buildApp();
      const token = await registerAndGetToken(app);
      clock = new Date(clock.getTime() + EMAIL_VERIFICATION_TTL_MS);

      const res = await request(app).post('/api/v1/auth/verify-email').send({ token });

      expect(res.status).toBe(400);
      expect(await db('users').whereNotNull('email_verified_at').count({ n: '*' }).first()).toEqual({ n: '0' });
    });

    it('400 với mã không tồn tại, 422 khi thiếu mã', async () => {
      const app = buildApp();
      await request(app).post('/api/v1/auth/verify-email').send({ token: 'ma-gia-mao' }).expect(400);

      const res = await request(app).post('/api/v1/auth/verify-email').send({});
      expect(res.status).toBe(422);
      expect(res.body.error.details[0].field).toBe('token');
    });
  });

  describe('seed tài khoản demo', () => {
    it('nạp 5 tài khoản đã xác thực, đủ 4 vai trò, chạy lại không tạo trùng', async () => {
      vi.stubEnv('BCRYPT_ROUNDS', '4');
      await db.seed.run();
      await db.seed.run();

      const rows = await db('users').orderBy('email');
      expect(rows).toHaveLength(DEMO_USERS.length);
      expect(new Set(rows.map((r) => r.role))).toEqual(new Set(['admin', 'manager', 'staff', 'customer']));
      for (const row of rows) {
        expect(row.email_verified_at).not.toBeNull();
        await expect(bcrypt.compare(DEMO_PASSWORD, row.password_hash)).resolves.toBe(true);
      }
    });

    it('chạy lại chỉ bổ sung tài khoản còn thiếu, không đụng tài khoản đã có', async () => {
      vi.stubEnv('BCRYPT_ROUNDS', '4');
      await db.seed.run();
      const [kept, removed] = DEMO_USERS;
      await db('users').where({ email: removed.email }).del();
      const before = await db('users').where({ email: kept.email }).first('id', 'password_hash');

      await db.seed.run();

      expect(await db('users').count({ n: '*' }).first()).toEqual({ n: String(DEMO_USERS.length) });
      expect(await db('users').where({ email: kept.email }).first('id', 'password_hash')).toEqual(before);
      expect(await db('users').where({ email: removed.email }).first('id')).toBeDefined();
    });
  });
});
