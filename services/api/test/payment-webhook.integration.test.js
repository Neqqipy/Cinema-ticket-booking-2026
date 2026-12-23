import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WEBHOOK_HEADERS, signWebhookPayload } from '@cinema/shared-schemas/webhook';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createPaymentWebhookService } from '../src/modules/webhooks/payment-webhook.service.js';

/**
 * Kiểm thử tích hợp Webhook thanh toán ký HMAC-SHA256 chống phát lại trên PostgreSQL 17 thật:
 * - Xác thực chữ ký + cập nhật nguyên tử `bookings` (`pending_payment` -> `confirmed`) và `processed_webhook_events`.
 * - Gửi lặp cùng `event_id` (tuần tự và đồng thời `Promise.all`) -> trả `200 OK` idempotent, không gọi lặp callback gửi email.
 * - `payment.failed` -> chuyển `bookings` sang `expired` và nhả ghế `booking_seats.is_active = false`.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const SECRET = 'change_me_hmac_sha256_webhook_secret_key_32_chars';

describe.skipIf(!DB_URL)('Payment Webhook HMAC & Replay Protection (PostgreSQL 17)', () => {
  let db;
  let app;
  let onBookingConfirmed;
  let showtime;
  let seatA1;

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { max: 6 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();
  });

  beforeEach(async () => {
    await db('processed_webhook_events').del();
    await db('seat_holds').del();
    await db('booking_seats').del();
    await db('bookings').del();

    showtime = await db('showtimes')
      .where({ status: 'on_sale' })
      .orderBy('starts_at', 'asc')
      .first('id', 'auditorium_id');
    seatA1 = await db('seats')
      .where({ auditorium_id: showtime.auditorium_id, row_label: 'A', seat_number: 1 })
      .first('id');

    onBookingConfirmed = vi.fn();
    const paymentWebhookService = createPaymentWebhookService({
      db,
      secret: SECRET,
      toleranceSeconds: 300,
      onBookingConfirmed,
    });
    app = createApp({ paymentWebhookService });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  function signRequest(payload) {
    const rawJson = JSON.stringify(payload);
    const ts = Math.floor(Date.now() / 1000);
    const sig = signWebhookPayload({
      secret: SECRET,
      timestamp: ts,
      rawBody: Buffer.from(rawJson, 'utf8'),
    });
    return { rawJson, ts: String(ts), sig };
  }

  it('cập nhật bookings sang confirmed, xóa seat_holds, và chống phát lại (tuần tự + đồng thời) cùng event_id', async () => {
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-2026-3001',
        showtime_id: showtime.id,
        customer_name: 'Khách Webhook',
        customer_email: 'webhook@example.com',
        total_amount_vnd: 95000,
        status: 'pending_payment',
      })
      .returning(['id']);

    await db('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: showtime.id,
      seat_id: seatA1.id,
      price_vnd: 95000,
      is_active: true,
    });

    await db('seat_holds').insert({
      showtime_id: showtime.id,
      seat_id: seatA1.id,
      hold_token: 'hold-token-before-webhook-000001',
      expires_at: new Date(Date.now() + 5 * 60 * 1000),
    });

    const payload = {
      eventId: 'evt_pay_pg_001',
      eventType: 'payment.succeeded',
      transactionId: '66666666-6666-4666-8666-666666666601',
      bookingCode: 'CVN-2026-3001',
      amountVnd: 95000,
      providerRef: 'MOCK-PG3001',
      occurredAt: new Date().toISOString(),
    };
    const { rawJson, ts, sig } = signRequest(payload);

    // Bắn đồng thời 2 request giống hệt nhau (race replay) -> đúng 1 xử lý thật, 1 duplicate: true
    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/webhooks/payment')
        .set('content-type', 'application/json')
        .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
        .set(WEBHOOK_HEADERS.TIMESTAMP, ts)
        .set(WEBHOOK_HEADERS.SIGNATURE, sig)
        .send(rawJson),
      request(app)
        .post('/api/v1/webhooks/payment')
        .set('content-type', 'application/json')
        .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
        .set(WEBHOOK_HEADERS.TIMESTAMP, ts)
        .set(WEBHOOK_HEADERS.SIGNATURE, sig)
        .send(rawJson),
    ]);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect([resA.body.data.duplicate, resB.body.data.duplicate].sort()).toEqual([false, true]);
    expect(onBookingConfirmed).toHaveBeenCalledTimes(1);

    const updatedBooking = await db('bookings').where({ id: booking.id }).first('status');
    expect(updatedBooking.status).toBe('confirmed');

    const remainingHolds = await db('seat_holds').where({ showtime_id: showtime.id, seat_id: seatA1.id });
    expect(remainingHolds).toHaveLength(0);

    // Phát lại lần 3 tuần tự -> vẫn 200 duplicate: true và không gọi lại callback gửi email
    const replayRes = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, ts)
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.duplicate).toBe(true);
    expect(onBookingConfirmed).toHaveBeenCalledTimes(1);
  });

  it('payment.failed chuyển đơn pending_payment sang expired và giải phóng ghế booking_seats (is_active = false)', async () => {
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-2026-3002',
        showtime_id: showtime.id,
        customer_name: 'Khách Thanh Toán Lỗi',
        customer_email: 'failed@example.com',
        total_amount_vnd: 95000,
        status: 'pending_payment',
      })
      .returning(['id']);

    await db('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: showtime.id,
      seat_id: seatA1.id,
      price_vnd: 95000,
      is_active: true,
    });

    const payload = {
      eventId: 'evt_pay_pg_002',
      eventType: 'payment.failed',
      transactionId: '66666666-6666-4666-8666-666666666602',
      bookingCode: 'CVN-2026-3002',
      amountVnd: 95000,
      providerRef: 'MOCK-PG3002',
      occurredAt: new Date().toISOString(),
    };
    const { rawJson, ts, sig } = signRequest(payload);

    const res = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, ts)
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ received: true, duplicate: false, bookingStatus: 'expired' });

    const updatedBooking = await db('bookings').where({ id: booking.id }).first('status');
    expect(updatedBooking.status).toBe('expired');

    const bookingSeat = await db('booking_seats')
      .where({ booking_id: booking.id, seat_id: seatA1.id })
      .first('is_active');
    expect(bookingSeat.is_active).toBe(false);
  });

  it('từ chối 422 WEBHOOK_AMOUNT_MISMATCH và rollback transaction nếu số tiền thanh toán không khớp đơn đặt vé', async () => {
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-2026-3003',
        showtime_id: showtime.id,
        customer_name: 'Khách Lệch Tiền',
        customer_email: 'mismatch@example.com',
        total_amount_vnd: 190000,
        status: 'pending_payment',
      })
      .returning(['id']);

    const payload = {
      eventId: 'evt_pay_pg_003',
      eventType: 'payment.succeeded',
      transactionId: '66666666-6666-4666-8666-666666666603',
      bookingCode: 'CVN-2026-3003',
      amountVnd: 10000,
      providerRef: 'MOCK-PG3003',
      occurredAt: new Date().toISOString(),
    };
    const { rawJson, ts, sig } = signRequest(payload);

    const res = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, ts)
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('WEBHOOK_AMOUNT_MISMATCH');

    const unchanged = await db('bookings').where({ id: booking.id }).first('status');
    expect(unchanged.status).toBe('pending_payment');
    const processed = await db('processed_webhook_events').where({ event_id: payload.eventId }).first();
    expect(processed).toBeUndefined();
  });

  it('payment.succeeded tới lúc đơn đã expired giữ nguyên trạng thái expired, trả 200 và không gọi callback xác nhận', async () => {
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-2026-3004',
        showtime_id: showtime.id,
        customer_name: 'Khách Thanh Toán Muộn',
        customer_email: 'late-pg@example.com',
        total_amount_vnd: 95000,
        status: 'expired',
      })
      .returning(['id']);

    const payload = {
      eventId: 'evt_pay_pg_004',
      eventType: 'payment.succeeded',
      transactionId: '66666666-6666-4666-8666-666666666604',
      bookingCode: 'CVN-2026-3004',
      amountVnd: 95000,
      providerRef: 'MOCK-PG3004',
      occurredAt: new Date().toISOString(),
    };
    const { rawJson, ts, sig } = signRequest(payload);

    const res = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, payload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, ts)
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ received: true, duplicate: false, bookingStatus: 'expired' });
    expect(onBookingConfirmed).not.toHaveBeenCalled();

    const unchanged = await db('bookings').where({ id: booking.id }).first('status');
    expect(unchanged.status).toBe('expired');
    const processed = await db('processed_webhook_events').where({ event_id: payload.eventId }).first();
    expect(processed?.event_id).toBe(payload.eventId);
  });
});
