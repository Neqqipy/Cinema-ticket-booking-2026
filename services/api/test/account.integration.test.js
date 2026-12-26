import { MyBookingListResponseSchema } from '@cinema/shared-schemas/bookings';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { createBookingsService } from '../src/modules/bookings/bookings.service.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;

const accessTokens = createAccessTokenService({
  secret: 'test_only_access_secret_at_least_32_bytes_long',
  issuer: 'cinema-core-api',
  audience: 'cinema-web-client',
});

describe.skipIf(!DB_URL)('API trang tài khoản (PostgreSQL - #31)', () => {
  let db;
  let app;
  let notificationClient;
  let showtime;
  let seats;
  let alice;
  let bob;

  const NEW_USER = { email: 'moi31@example.com', password: 'MatKhau123', fullName: 'Khách Mới' };
  const bearer = async (user) => `Bearer ${await accessTokens.sign(user)}`;
  const sentTokens = () =>
    notificationClient.sendEmailVerification.mock.calls.map(([{ verifyUrl }]) =>
      new URL(verifyUrl).searchParams.get('token'),
    );
  const resend = (email) => request(app).post('/api/v1/auth/resend-verification').send({ email });

  beforeAll(async () => {
    vi.stubEnv('BCRYPT_ROUNDS', '4');
    db = createDb(DB_URL, { pool: { max: 4 } });
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();
    showtime = await db('showtimes').where({ status: 'on_sale' }).first();
    seats = await db('seats').where({ auditorium_id: showtime.auditorium_id, is_active: true }).limit(3);
    [alice, bob] = await db('users')
      .insert(
        ['alice31', 'bob31'].map((name) => ({
          email: `${name}@example.com`,
          password_hash: 'x'.repeat(60),
          full_name: name,
          phone: '0901234567',
        })),
      )
      .returning('*');
  });

  beforeEach(async () => {
    await db('booking_concessions').del();
    await db('booking_seats').del();
    await db('bookings').del();
    await db('users').where({ email: NEW_USER.email }).del();
    notificationClient = { sendEmailVerification: vi.fn().mockResolvedValue(undefined) };
    const authService = createAuthService({
      db,
      notificationClient,
      webAppUrl: 'http://localhost:5173',
      accessTokens,
      bcryptRounds: 4,
    });
    const bookingsService = createBookingsService({
      db,
      paymentClient: { createSession: vi.fn(), refund: vi.fn() },
      qrHmacSecret: 'test_qr_hmac_secret_key_for_account_integration',
    });
    app = createApp({ authService, bookingsService, accessTokens });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  async function insertBooking({ code, userId, status = 'confirmed', createdAt, seat }) {
    const [booking] = await db('bookings')
      .insert({
        booking_code: code,
        user_id: userId,
        showtime_id: showtime.id,
        customer_name: 'Khách Hàng',
        customer_email: 'alice31@example.com',
        total_amount_vnd: 95000,
        status,
        created_at: createdAt,
      })
      .returning('*');
    if (seat) {
      await db('booking_seats').insert({
        booking_id: booking.id,
        showtime_id: showtime.id,
        seat_id: seat.id,
        price_vnd: 95000,
        is_active: status === 'confirmed',
      });
    }
  }

  it('đăng ký khi SMTP lỗi: gửi lại email rồi xác thực và đăng nhập được, mã cũ hết hiệu lực', async () => {
    notificationClient.sendEmailVerification.mockRejectedValueOnce(new Error('SMTP down'));
    expect((await request(app).post('/api/v1/auth/register').send(NEW_USER)).status).toBe(201);
    const login = () =>
      request(app).post('/api/v1/auth/login').send({ email: NEW_USER.email, password: NEW_USER.password });
    expect((await login()).body.error.code).toBe('EMAIL_NOT_VERIFIED');

    expect((await resend(NEW_USER.email)).status).toBe(202);
    const [lostToken, newToken] = sentTokens();
    expect(newToken).not.toBe(lostToken);
    const verify = (token) => request(app).post('/api/v1/auth/verify-email').send({ token });
    expect((await verify(newToken)).status).toBe(200);
    expect((await verify(lostToken)).status).toBe(400);
    expect((await login()).status).toBe(200);
  });

  it('email lạ, đã xác thực, hoặc gửi thư lỗi đều trả phản hồi giống nhau', async () => {
    await request(app).post('/api/v1/auth/register').send(NEW_USER);
    const pending = await resend(NEW_USER.email);
    await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: sentTokens().at(-1) });
    notificationClient.sendEmailVerification.mockClear();

    const verified = await resend(NEW_USER.email);
    const unknown = await resend('khong-ton-tai@example.com');

    for (const res of [verified, unknown]) {
      expect(res.status).toBe(202);
      expect(res.body).toEqual(pending.body);
    }
    expect(notificationClient.sendEmailVerification).not.toHaveBeenCalled();
  });

  it('cập nhật hồ sơ: trường không gửi giữ nguyên, xóa được số điện thoại, không ảnh hưởng người khác', async () => {
    const patch = async (body) =>
      request(app)
        .patch('/api/v1/auth/me')
        .set('authorization', await bearer(alice))
        .send(body);

    expect((await patch({ fullName: 'Alice Mới', role: 'admin' })).body.data).toMatchObject({
      fullName: 'Alice Mới',
      phone: '0901234567',
      role: 'customer',
    });
    expect((await patch({ phone: '' })).body.data).toMatchObject({ fullName: 'Alice Mới', phone: null });
    expect(await db('users').where({ id: bob.id }).first()).toMatchObject({ full_name: 'bob31', phone: '0901234567' });
  });

  it('lịch sử vé: chỉ đơn của mình, mới nhất trước, đúng ghế từng đơn, phân trang và lọc trạng thái', async () => {
    await insertBooking({ code: 'CVN-ME31OLD', userId: alice.id, createdAt: '2026-12-20T08:00:00Z', seat: seats[0] });
    await insertBooking({ code: 'CVN-ME31NEW', userId: alice.id, createdAt: '2026-12-22T08:00:00Z', seat: seats[1] });
    await insertBooking({
      code: 'CVN-ME31CAN',
      userId: alice.id,
      status: 'cancelled',
      createdAt: '2026-12-21T08:00:00Z',
    });
    await insertBooking({ code: 'CVN-ME31BOB', userId: bob.id, createdAt: '2026-12-23T08:00:00Z', seat: seats[2] });
    await insertBooking({ code: 'CVN-ME31GST', userId: null, createdAt: '2026-12-24T08:00:00Z' });
    const list = async (query = '') =>
      request(app)
        .get(`/api/v1/bookings/me${query}`)
        .set('authorization', await bearer(alice));

    const all = await list();
    expect(all.status).toBe(200);
    expect(MyBookingListResponseSchema.parse(all.body)).toEqual(all.body);
    expect(all.body.data.map((item) => item.bookingCode)).toEqual(['CVN-ME31NEW', 'CVN-ME31CAN', 'CVN-ME31OLD']);
    expect(all.body.data.map((item) => item.tickets.map((ticket) => ticket.seatId))).toEqual([
      [seats[1].id],
      [],
      [seats[0].id],
    ]);
    expect(all.body.data.map((item) => item.qrPayload !== null)).toEqual([true, false, true]);

    const page2 = await list('?page=2&pageSize=2');
    expect(page2.body.data.map((item) => item.bookingCode)).toEqual(['CVN-ME31OLD']);
    expect(page2.body.meta).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });

    await db('bookings').where({ booking_code: 'CVN-ME31OLD' }).update({ checked_in_at: new Date() });
    const codes = async (query) => (await list(query)).body.data.map((item) => item.bookingCode);
    expect(await codes('?checkedIn=true')).toEqual(['CVN-ME31OLD']);
    expect(await codes('?status=confirmed&checkedIn=false')).toEqual(['CVN-ME31NEW']);

    const cancelled = await list('?status=cancelled');
    expect(cancelled.body.data.map((item) => item.bookingCode)).toEqual(['CVN-ME31CAN']);
  });
});
