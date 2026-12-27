import { WEBHOOK_HEADERS, signWebhookPayload } from '@cinema/shared-schemas/webhook';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { createBookingsService } from '../src/modules/bookings/bookings.service.js';
import { createSeatHoldsService } from '../src/modules/seat-holds/seat-holds.service.js';
import { createPaymentWebhookService } from '../src/modules/webhooks/payment-webhook.service.js';

/**
 * Kiểm thử tích hợp bổ sung cho Task #45 (PostgreSQL 17 thật):
 * - Ma trận mã lỗi 400 / 401 / 404 / 409 / 422 cho toàn bộ luồng Holds, Bookings, Lookup, Cancel.
 * - Bảo mật Webhook HMAC: sai chữ ký (401), replay > 5 phút (401), lặp eventId (200 idempotent),
 *   và Late Payment khi ghế đã bị khách khác đặt mới (giữ expired + tự hoàn tiền).
 * - Concurrency: hủy vé kép đồng thời (khóa blocker ép 2 request va chạm khóa) -> đúng 1 trả 200, 1 trả 409, refund 1 lần.
 * - Chống IDOR: khách A không thể dùng holdToken của B, không thấy đơn của B ở /me, không hủy được đơn của B (404 thống nhất).
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const JWT_SECRET = 'test_jwt_secret_key_for_task45_booking_payment_e2e_32b';
const WEBHOOK_SECRET = 'test_webhook_hmac_secret_for_task45_e2e_32_chars_min';
const QR_SECRET = 'test_qr_hmac_secret_for_task45_e2e_32_chars_minimum';

describe.skipIf(!DB_URL)('Booking & Payment Security, Concurrency & Error Matrix (PostgreSQL 17 - #45)', () => {
  let db;
  let accessTokens;
  let userA;
  let userB;
  let jwtA;
  let jwtB;
  let showtime;
  let seatA1;
  let seatA2;

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { max: 8 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();

    accessTokens = createAccessTokenService({
      secret: JWT_SECRET,
      issuer: 'cinema-core-api',
      audience: 'cinema-web-client',
    });

    const customers = await db('users').where({ role: 'customer' }).orderBy('email', 'asc').limit(2);
    userA = customers[0];
    if (customers.length >= 2) {
      userB = customers[1];
    } else {
      const [inserted] = await db('users')
        .insert({
          email: 'task45.customer.b@cinemavn.test',
          password_hash: userA.password_hash,
          full_name: 'Khách Hàng B Task 45',
          phone: '0909876543',
          role: 'customer',
          email_verified_at: new Date(),
        })
        .returning('*');
      userB = inserted;
    }
    jwtA = await accessTokens.sign(userA);
    jwtB = await accessTokens.sign(userB);

    showtime = await db('showtimes').where({ status: 'on_sale' }).orderBy('starts_at', 'asc').first();
    const seats = await db('seats')
      .where({ auditorium_id: showtime.auditorium_id, row_label: 'A', is_active: true })
      .orderBy('seat_number', 'asc')
      .limit(2);
    seatA1 = seats[0];
    seatA2 = seats[1];
  });

  beforeEach(async () => {
    await db('processed_webhook_events').del();
    await db('seat_holds').del();
    await db('booking_concessions').del();
    await db('booking_seats').del();
    await db('bookings').del();

    const futureStart = new Date(Date.now() + 6 * 60 * 60 * 1000);
    const futureEnd = new Date(futureStart.getTime() + 2 * 60 * 60 * 1000);
    await db('showtimes')
      .where({ id: showtime.id })
      .update({ starts_at: futureStart, ends_at: futureEnd, status: 'on_sale' });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  function buildApp({ paymentClient, notificationClient, onBookingConfirmed } = {}) {
    const mockPayment = paymentClient ?? {
      createSession: vi.fn().mockResolvedValue({
        id: '99999999-9999-4999-8999-999999999901',
        status: 'pending',
        amountVnd: 190000,
        checkoutUrl: '/checkout/99999999-9999-4999-8999-999999999901?token=tok',
      }),
      listPayments: vi.fn().mockResolvedValue([{ id: '99999999-9999-4999-8999-999999999901', status: 'succeeded' }]),
      refund: vi.fn().mockResolvedValue({ id: '99999999-9999-4999-8999-999999999901', status: 'refunded' }),
    };
    const mockNotification = notificationClient ?? {
      sendBookingCancelled: vi.fn().mockResolvedValue(undefined),
    };

    const seatHoldsService = createSeatHoldsService({ db });
    const bookingsService = createBookingsService({
      db,
      paymentClient: mockPayment,
      notificationClient: mockNotification,
      qrHmacSecret: QR_SECRET,
      cancelMinMinutesBeforeShowtime: 120,
    });
    const paymentWebhookService = createPaymentWebhookService({
      db,
      secret: WEBHOOK_SECRET,
      toleranceSeconds: 300,
      paymentClient: mockPayment,
      qrHmacSecret: QR_SECRET,
      onBookingConfirmed,
    });

    const app = createApp({
      seatHoldsService,
      bookingsService,
      paymentWebhookService,
      accessTokens,
    });

    return { app, mockPayment, mockNotification };
  }

  function signWebhook(payload, { timestamp = Math.floor(Date.now() / 1000), secret = WEBHOOK_SECRET } = {}) {
    const rawJson = JSON.stringify(payload);
    const sig = signWebhookPayload({
      secret,
      timestamp,
      rawBody: Buffer.from(rawJson, 'utf8'),
    });
    return { rawJson, ts: String(timestamp), sig };
  }

  it('ma trận lỗi 400 / 401 / 404 / 422 cho Holds, Bookings và /bookings/me', async () => {
    const { app } = buildApp();

    // 400: JSON lỗi cú pháp trên POST /api/v1/holds
    const badJson = await request(app)
      .post('/api/v1/holds')
      .set('content-type', 'application/json')
      .send('{"showtimeId":');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');

    // 422: mảng seatIds rỗng
    const emptySeats = await request(app).post('/api/v1/holds').send({ showtimeId: showtime.id, seatIds: [] });
    expect(emptySeats.status).toBe(422);
    expect(emptySeats.body.error.code).toBe('VALIDATION_ERROR');

    // 404: showtimeId hợp lệ dạng UUID nhưng không tồn tại
    const notFoundShowtime = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: '00000000-0000-4000-8000-000000000000', seatIds: [seatA1.id] });
    expect(notFoundShowtime.status).toBe(404);

    // 401: truy cập GET /api/v1/bookings/me không có token
    const unauthMe = await request(app).get('/api/v1/bookings/me');
    expect(unauthMe.status).toBe(401);

    // 422: POST /api/v1/bookings thiếu X-Hold-Token
    const missingHold = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${jwtA}`)
      .send({ showtimeId: showtime.id });
    expect(missingHold.status).toBe(422);
    expect(missingHold.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('Webhook HMAC: từ chối 401 khi sai chữ ký hoặc replay > 5 phút và giữ nguyên DB pending_payment', async () => {
    const onBookingConfirmed = vi.fn();
    const { app } = buildApp({ onBookingConfirmed });

    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-T45WH01',
        user_id: userA.id,
        showtime_id: showtime.id,
        customer_name: 'Khách Webhook',
        customer_email: userA.email,
        total_amount_vnd: 95000,
        status: 'pending_payment',
      })
      .returning('*');

    await db('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: showtime.id,
      seat_id: seatA1.id,
      price_vnd: 95000,
      is_active: true,
    });

    const payload = {
      eventId: 'evt_task45_invalid_01',
      eventType: 'payment.succeeded',
      transactionId: '99999999-9999-4999-8999-999999999911',
      bookingCode: booking.booking_code,
      amountVnd: 95000,
      providerRef: 'MOCK-T45-1',
      occurredAt: new Date().toISOString(),
    };

    // 1. Sai chữ ký HMAC -> 401
    const badSig = signWebhook(payload, { secret: 'wrong_webhook_secret_key_for_task45_32_chars' });
    const resBadSig = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, badSig.ts)
      .set(WEBHOOK_HEADERS.SIGNATURE, badSig.sig)
      .send(badSig.rawJson);
    expect(resBadSig.status).toBe(401);

    // 2. Replay quá 5 phút (360 giây trước) -> 401
    const expiredTs = Math.floor(Date.now() / 1000) - 360;
    const expired = signWebhook(payload, { timestamp: expiredTs });
    const resExpired = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, expired.ts)
      .set(WEBHOOK_HEADERS.SIGNATURE, expired.sig)
      .send(expired.rawJson);
    expect(resExpired.status).toBe(401);

    const unchanged = await db('bookings').where({ id: booking.id }).first('status');
    expect(unchanged.status).toBe('pending_payment');
    expect(onBookingConfirmed).not.toHaveBeenCalled();

    // 3. Chữ ký hợp lệ + gửi lặp eventId -> chỉ xác nhận 1 lần
    const valid = signWebhook(payload);
    const ok1 = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, valid.ts)
      .set(WEBHOOK_HEADERS.SIGNATURE, valid.sig)
      .send(valid.rawJson);
    expect(ok1.status).toBe(200);

    const ok2 = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, valid.ts)
      .set(WEBHOOK_HEADERS.SIGNATURE, valid.sig)
      .send(valid.rawJson);
    expect(ok2.status).toBe(200);
    expect(onBookingConfirmed).toHaveBeenCalledTimes(1);
  });

  it('Late Payment khi ghế đã bị khách B đặt mới: giữ đơn A ở trạng thái expired, bảo toàn ghế khách B và tự gọi refund()', async () => {
    const { app, mockPayment } = buildApp();

    // Đơn A đã expired (ghế A1 đã giải phóng is_active = false)
    const [bookingA] = await db('bookings')
      .insert({
        booking_code: 'CVN-T45LATEA',
        user_id: userA.id,
        showtime_id: showtime.id,
        customer_name: 'Khách A',
        customer_email: userA.email,
        total_amount_vnd: 95000,
        status: 'expired',
      })
      .returning('*');
    await db('booking_seats').insert({
      booking_id: bookingA.id,
      showtime_id: showtime.id,
      seat_id: seatA1.id,
      price_vnd: 95000,
      is_active: false,
    });

    // Khách B đã đặt thành công đúng ghế A1 (confirmed, is_active = true)
    const [bookingB] = await db('bookings')
      .insert({
        booking_code: 'CVN-T45SEATB',
        user_id: userB.id,
        showtime_id: showtime.id,
        customer_name: 'Khách B',
        customer_email: userB.email,
        total_amount_vnd: 95000,
        status: 'confirmed',
      })
      .returning('*');
    await db('booking_seats').insert({
      booking_id: bookingB.id,
      showtime_id: showtime.id,
      seat_id: seatA1.id,
      price_vnd: 95000,
      is_active: true,
    });

    // Webhook payment.succeeded về muộn cho đơn A
    const latePayload = {
      eventId: 'evt_task45_late_payment_01',
      eventType: 'payment.succeeded',
      transactionId: '99999999-9999-4999-8999-999999999922',
      bookingCode: bookingA.booking_code,
      amountVnd: 95000,
      providerRef: 'MOCK-LATE-01',
      occurredAt: new Date().toISOString(),
    };
    const signed = signWebhook(latePayload);
    const res = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, latePayload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, signed.ts)
      .set(WEBHOOK_HEADERS.SIGNATURE, signed.sig)
      .send(signed.rawJson);

    expect(res.status).toBe(200);
    const rowA = await db('bookings').where({ id: bookingA.id }).first('status');
    const rowB = await db('bookings').where({ id: bookingB.id }).first('status');
    const activeSeatB = await db('booking_seats').where({ booking_id: bookingB.id, seat_id: seatA1.id }).first();
    expect(rowA.status).toBe('expired');
    expect(rowB.status).toBe('confirmed');
    expect(activeSeatB.is_active).toBe(true);
    expect(mockPayment.refund).toHaveBeenCalledTimes(1);
    expect(mockPayment.refund).toHaveBeenCalledWith(
      '99999999-9999-4999-8999-999999999922',
      expect.objectContaining({ reason: expect.any(String) }),
    );
  });

  it('Concurrency: bấm hủy vé kép đồng thời (Promise.all) -> đúng 1 trả 200, 1 trả 409 và chỉ gọi refund() đúng 1 lần', async () => {
    const { app, mockPayment } = buildApp();

    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-T45DBL1',
        user_id: userA.id,
        showtime_id: showtime.id,
        customer_name: 'Khách A',
        customer_email: userA.email,
        total_amount_vnd: 190000,
        status: 'confirmed',
      })
      .returning('*');

    await db('booking_seats').insert([
      { booking_id: booking.id, showtime_id: showtime.id, seat_id: seatA1.id, price_vnd: 95000, is_active: true },
      { booking_id: booking.id, showtime_id: showtime.id, seat_id: seatA2.id, price_vnd: 95000, is_active: true },
    ]);

    // Khóa dòng đơn trước để ép cả 2 request hủy cùng chạm khóa hàng đồng thời rồi mới thả
    const blocker = await db.transaction();
    let blockerReleased = false;
    let res1;
    let res2;
    try {
      await blocker('bookings').where({ id: booking.id }).forUpdate().first('id');
      const pending = Promise.all([
        request(app)
          .post('/api/v1/bookings/cancel')
          .set('Authorization', `Bearer ${jwtA}`)
          .send({ bookingCode: booking.booking_code, reason: 'Hủy lần 1' }),
        request(app)
          .post('/api/v1/bookings/cancel')
          .set('Authorization', `Bearer ${jwtA}`)
          .send({ bookingCode: booking.booking_code, reason: 'Hủy lần 2' }),
      ]);

      await vi.waitFor(
        async () => {
          const { rows } = await db.raw(
            "select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
          );
          expect(rows[0].n).toBe(2);
        },
        { timeout: 5000 },
      );

      await blocker.commit();
      blockerReleased = true;
      [res1, res2] = await pending;
    } finally {
      if (!blockerReleased) {
        await blocker.rollback();
      }
    }

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    expect(mockPayment.refund).toHaveBeenCalledTimes(1);

    const activeSeats = await db('booking_seats').where({ booking_id: booking.id, is_active: true });
    expect(activeSeats).toHaveLength(0);
  });

  it('Chống IDOR toàn luồng: khách A không thể dùng holdToken của B, không thấy đơn B ở /me và bị chặn 404 khi hủy đơn B', async () => {
    const { app, mockPayment } = buildApp();

    // 1. Khách B giữ ghế A1-A2 -> Khách A cố lấy holdToken của B để đặt vé -> bị chặn 409
    const holdResB = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${jwtB}`)
      .send({ showtimeId: showtime.id, seatIds: [seatA1.id, seatA2.id] });
    expect(holdResB.status).toBe(201);

    const hijackBooking = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${jwtA}`)
      .set('X-Hold-Token', holdResB.body.data.holdToken)
      .send({ showtimeId: showtime.id });
    expect(hijackBooking.status).toBe(409);

    // 2. Tạo đơn confirmed thuộc sở hữu của Khách B
    const [bookingB] = await db('bookings')
      .insert({
        booking_code: 'CVN-T45IDORB',
        user_id: userB.id,
        showtime_id: showtime.id,
        customer_name: 'Khách B',
        customer_email: userB.email,
        total_amount_vnd: 95000,
        status: 'confirmed',
      })
      .returning('*');
    await db('booking_seats').insert({
      booking_id: bookingB.id,
      showtime_id: showtime.id,
      seat_id: seatA1.id,
      price_vnd: 95000,
      is_active: true,
    });

    // Khách A gọi /bookings/me -> không được thấy đơn của B
    const meA = await request(app).get('/api/v1/bookings/me').set('Authorization', `Bearer ${jwtA}`);
    expect(meA.status).toBe(200);
    expect(meA.body.data.some((b) => b.bookingCode === bookingB.booking_code)).toBe(false);

    // Khách A tra cứu đơn của B bằng email của A -> 404 thống nhất
    const lookupWrong = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: bookingB.booking_code, email: userA.email });
    expect(lookupWrong.status).toBe(404);

    // Khách A gọi hủy đơn của B (không có email của B) -> 404 thống nhất (chống dò mã đơn), đơn B giữ nguyên confirmed
    const cancelIdor = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', `Bearer ${jwtA}`)
      .send({ bookingCode: bookingB.booking_code, reason: 'IDOR attempt' });
    expect(cancelIdor.status).toBe(404);
    expect(mockPayment.refund).not.toHaveBeenCalled();

    const rowB = await db('bookings').where({ id: bookingB.id }).first('status');
    expect(rowB.status).toBe('confirmed');
  });
});
