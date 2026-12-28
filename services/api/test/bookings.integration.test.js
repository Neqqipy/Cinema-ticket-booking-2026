import { calculateOrderTotal } from '@cinema/shared-schemas/pricing';
import { WEBHOOK_HEADERS, signWebhookPayload } from '@cinema/shared-schemas/webhook';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { UNPAID_BOOKING_TTL_MS, createBookingsService } from '../src/modules/bookings/bookings.service.js';
import { verifyQrTicketSignature } from '../src/modules/check-in/qr-signature.js';
import { createSeatHoldsService } from '../src/modules/seat-holds/seat-holds.service.js';
import { createPaymentWebhookService } from '../src/modules/webhooks/payment-webhook.service.js';

/**
 * Kiểm thử tích hợp toàn luồng Đặt vé Customer & Guest Checkout trên PostgreSQL 17 (Issue #32):
 * - Customer đăng nhập tự gắn user_id & lấy thông tin từ bảng users, mua kèm combo, tổng tiền khớp bảng giá.
 * - Guest Checkout (user_id = null) với ghế đôi (couple - FB-008) và bỏ qua giá giả từ client.
 * - Chặn đặt ghế người khác giữ, hold hết hạn, và race condition 2 request checkout cùng lúc.
 * - Rollback bù trừ khi Payment Service lỗi (502 -> nhả ghế ngay).
 * - Đơn bỏ ngang quá hạn thanh toán tự chuyển sang expired và trả ghế.
 * - Webhook payment.succeeded xác nhận đơn + sinh QR HMAC không chứa PII; Late Payment tự động gọi refund().
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const JWT_SECRET = 'test_jwt_secret_key_for_bookings_integration_32bytes';
const WEBHOOK_SECRET = 'test_webhook_hmac_secret_key_for_bookings_32bytes';
const QR_SECRET = 'test_qr_hmac_secret_key_for_bookings_32bytes_long';

describe.skipIf(!DB_URL)('Bookings Checkout & Late Payment (PostgreSQL 17)', () => {
  let db;
  let accessTokens;
  let onSaleShowtime;
  let customerUser;
  let customerJwt;
  let standardSeats;
  let coupleSeats;
  let soloConcession;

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

    // Đảm bảo có suất chiếu on_sale trong tương lai
    const future = await db('showtimes')
      .where({ status: 'on_sale' })
      .andWhere('starts_at', '>', new Date())
      .first('id');
    if (!future) {
      const target = await db('showtimes').where({ status: 'on_sale' }).orderBy('starts_at', 'desc').first();
      const durationMs = new Date(target.ends_at).getTime() - new Date(target.starts_at).getTime();
      const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await db('showtimes')
        .where({ id: target.id })
        .update({ starts_at: startsAt, ends_at: new Date(startsAt.getTime() + durationMs) });
    }

    customerUser = await db('users').where({ role: 'customer' }).first();
    customerJwt = await accessTokens.sign(customerUser);
    soloConcession = await db('concessions').where({ is_available: true }).orderBy('code', 'asc').first();
  });

  beforeEach(async () => {
    await db('processed_webhook_events').del();
    await db('seat_holds').del();
    await db('booking_concessions').del();
    await db('booking_seats').del();
    await db('bookings').del();

    onSaleShowtime = await db('showtimes')
      .where({ status: 'on_sale' })
      .andWhere('starts_at', '>', new Date())
      .orderBy('starts_at', 'asc')
      .first();

    standardSeats = await db('seats')
      .where({ auditorium_id: onSaleShowtime.auditorium_id, seat_type: 'standard', is_active: true })
      .orderBy([
        { column: 'row_label', order: 'asc' },
        { column: 'seat_number', order: 'asc' },
      ])
      .limit(4);

    coupleSeats = await db('seats')
      .where({ auditorium_id: onSaleShowtime.auditorium_id, seat_type: 'couple', is_active: true })
      .whereNotNull('couple_group')
      .orderBy([
        { column: 'couple_group', order: 'asc' },
        { column: 'seat_number', order: 'asc' },
      ])
      .limit(2);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (db) await db.destroy();
  });

  function buildTestStack({
    paymentClientOverrides = {},
    onBookingConfirmed,
    onLatePaymentRefunded,
    generateCode,
    onSeatsChanged,
  } = {}) {
    const paymentClient = {
      createSession: vi.fn(async ({ bookingCode, amountVnd }) => ({
        id: '99999999-9999-4999-8999-999999999901',
        bookingCode,
        amountVnd,
        status: 'pending',
        checkoutUrl: `/checkout/99999999-9999-4999-8999-999999999901?token=mock-token-${bookingCode}`,
      })),
      refund: vi.fn(async (id) => ({ id, status: 'refunded' })),
      ...paymentClientOverrides,
    };

    const seatHoldsService = createSeatHoldsService({ db, ttlSeconds: 420, maxSeatsPerSession: 8 });
    const bookingsService = createBookingsService({
      db,
      paymentClient,
      maxSeatsPerSession: 8,
      generateCode,
      onSeatsChanged,
    });
    const paymentWebhookService = createPaymentWebhookService({
      db,
      secret: WEBHOOK_SECRET,
      toleranceSeconds: 300,
      paymentClient,
      qrHmacSecret: QR_SECRET,
      onBookingConfirmed,
      onLatePaymentRefunded,
    });

    const app = createApp({
      seatHoldsService,
      bookingsService,
      paymentWebhookService,
      accessTokens,
      seatHoldRateLimitMax: 100,
      seatHoldNewSessionRateLimitMax: 100,
      bookingRateLimitMax: 100,
    });

    return { app, paymentClient, bookingsService };
  }

  it('Customer đặt vé kèm combo bắp nước: tự gắn user_id, tự tính giá từ DB và chốt confirmed + QR HMAC qua Webhook', async () => {
    const onBookingConfirmed = vi.fn();
    const { app, paymentClient } = buildTestStack({ onBookingConfirmed });

    const holdRes = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${customerJwt}`)
      .send({ showtimeId: onSaleShowtime.id, seatIds: [standardSeats[0].id, standardSeats[1].id] });
    expect(holdRes.status).toBe(201);
    const { holdToken } = holdRes.body.data;

    // Gửi kèm totalAmountVnd giả mạo để kiểm chứng server bỏ qua và tự tính lại từ DB
    const checkoutRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerJwt}`)
      .set('X-Hold-Token', holdToken)
      .send({
        showtimeId: onSaleShowtime.id,
        concessions: [{ concessionId: soloConcession.id, quantity: 2 }],
        totalAmountVnd: 1,
      });

    expect(checkoutRes.status).toBe(201);
    expect(checkoutRes.headers['cache-control']).toBe('no-store');

    const rules = await db('pricing_rules').where({ format: onSaleShowtime.format, is_active: true });
    const expected = calculateOrderTotal({
      format: onSaleShowtime.format,
      startsAt: onSaleShowtime.starts_at,
      seats: [
        { seatId: standardSeats[0].id, seatType: 'standard' },
        { seatId: standardSeats[1].id, seatType: 'standard' },
      ],
      concessions: [{ concessionId: soloConcession.id, priceVnd: Number(soloConcession.price_vnd), quantity: 2 }],
      pricingRules: rules,
    });

    const booking = checkoutRes.body.data;
    expect(booking.userId).toBe(customerUser.id);
    expect(booking.customerEmail).toBe(customerUser.email);
    expect(booking.status).toBe('pending_payment');
    expect(booking.totalAmountVnd).toBe(expected.totalAmountVnd);
    expect(booking.payment.checkoutUrl).toContain('?token=');
    expect(paymentClient.createSession).toHaveBeenCalledWith({
      bookingCode: booking.bookingCode,
      amountVnd: expected.totalAmountVnd,
    });

    // Giả lập Payment Service gửi Webhook payment.succeeded ký HMAC-SHA256
    const ts = Math.floor(Date.now() / 1000);
    const webhookBody = JSON.stringify({
      eventId: 'evt_checkout_confirmed_01',
      eventType: 'payment.succeeded',
      transactionId: booking.payment.id,
      bookingCode: booking.bookingCode,
      amountVnd: expected.totalAmountVnd,
      providerRef: 'MOCK-CHECKOUT-01',
      occurredAt: new Date().toISOString(),
    });
    const sig = signWebhookPayload({
      secret: WEBHOOK_SECRET,
      timestamp: ts,
      rawBody: Buffer.from(webhookBody, 'utf8'),
    });

    const whRes = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, 'evt_checkout_confirmed_01')
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(ts))
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(webhookBody);

    expect(whRes.status).toBe(200);
    expect(whRes.body.data.bookingStatus).toBe('confirmed');
    expect(onBookingConfirmed).toHaveBeenCalledOnce();

    // Kiểm tra qrPayload ký HMAC hợp lệ và KHÔNG nhúng PII (email/SĐT/tên)
    const confirmedArg = onBookingConfirmed.mock.calls[0][0];
    expect(confirmedArg.qrPayload).toBeTruthy();
    expect(confirmedArg.qrPayload).not.toContain(customerUser.email);
    const qrParsed = JSON.parse(confirmedArg.qrPayload);
    expect(
      verifyQrTicketSignature({
        bookingCode: qrParsed.bookingCode,
        showtimeId: qrParsed.showtimeId,
        signature: qrParsed.sig,
        secret: QR_SECRET,
      }),
    ).toBe(true);
  });

  it('Guest Checkout đặt cặp ghế đôi (couple - FB-008): userId = null, chia đều giá cặp xuống 2 booking_seats', async () => {
    expect(coupleSeats.length).toBeGreaterThanOrEqual(2);
    const { app } = buildTestStack();

    const holdRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [coupleSeats[0].id, coupleSeats[1].id] });
    expect(holdRes.status).toBe(201);

    const res = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', holdRes.body.data.holdToken)
      .send({
        showtimeId: onSaleShowtime.id,
        customer: { name: 'Trần Khách Vãng Lai', email: 'guest@example.com', phone: '0912345678' },
      });

    expect(res.status).toBe(201);
    expect(res.body.data.userId).toBeNull();
    expect(res.body.data.tickets).toHaveLength(2);
    const sumSeatPrices = res.body.data.tickets.reduce((sum, t) => sum + t.priceVnd, 0);
    expect(sumSeatPrices).toBe(res.body.data.totalAmountVnd);
  });

  it('giải phóng ghế ngay (rollback bù trừ) khi Payment Service lỗi 502 và xử lý Late Payment tự động gọi refund()', async () => {
    const onLatePaymentRefunded = vi.fn();
    const { app, paymentClient } = buildTestStack({
      paymentClientOverrides: {
        createSession: vi.fn().mockRejectedValueOnce(new Error('Payment timeout')),
      },
      onLatePaymentRefunded,
    });

    const holdRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [standardSeats[0].id] });
    expect(holdRes.status).toBe(201);

    // 1. Payment Service lỗi -> trả 502 và giải phóng ghế (booking -> expired, booking_seats.is_active -> false)
    const failRes = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', holdRes.body.data.holdToken)
      .send({
        showtimeId: onSaleShowtime.id,
        customer: { name: 'Khách Lỗi Thanh Toán', email: 'late@example.com' },
      });

    expect(failRes.status).toBe(502);
    expect(failRes.body.error.code).toBe('PAYMENT_SERVICE_UNAVAILABLE');

    const expiredBooking = await db('bookings').orderBy('created_at', 'desc').first();
    expect(expiredBooking.status).toBe('expired');
    const activeBookingSeats = await db('booking_seats').where({ booking_id: expiredBooking.id, is_active: true });
    expect(activeBookingSeats).toHaveLength(0);

    // 2. Late Payment: webhook payment.succeeded về muộn cho đơn đã expired -> tự động gọi refund()
    const ts = Math.floor(Date.now() / 1000);
    const lateTxId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const lateBody = JSON.stringify({
      eventId: 'evt_late_payment_01',
      eventType: 'payment.succeeded',
      transactionId: lateTxId,
      bookingCode: expiredBooking.booking_code,
      amountVnd: Number(expiredBooking.total_amount_vnd),
      providerRef: 'MOCK-LATE-01',
      occurredAt: new Date().toISOString(),
    });
    const sig = signWebhookPayload({
      secret: WEBHOOK_SECRET,
      timestamp: ts,
      rawBody: Buffer.from(lateBody, 'utf8'),
    });

    const whRes = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, 'evt_late_payment_01')
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(ts))
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(lateBody);

    expect(whRes.status).toBe(200);
    expect(paymentClient.refund).toHaveBeenCalledWith(lateTxId, {
      reason: 'LATE_PAYMENT_BOOKING_EXPIRED',
      idempotencyKey: 'late-refund:evt_late_payment_01',
    });
    expect(onLatePaymentRefunded).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingCode: expiredBooking.booking_code,
        transactionId: lateTxId,
        refunded: true,
      }),
    );
  });

  describe('đơn tạo xong nhưng không thanh toán', () => {
    const holdSeats = (app, seatIds) =>
      request(app).post('/api/v1/holds').send({ showtimeId: onSaleShowtime.id, seatIds });

    async function createUnpaidBooking(app, { ageMs, seatIds = [standardSeats[0].id] }) {
      const holdRes = await holdSeats(app, seatIds);
      const res = await request(app)
        .post('/api/v1/bookings')
        .set('X-Hold-Token', holdRes.body.data.holdToken)
        .send({ showtimeId: onSaleShowtime.id, customer: { name: 'Khách Bỏ Ngang', email: 'unpaid@example.com' } });
      expect(res.status).toBe(201);
      const { id } = res.body.data;
      await db('bookings')
        .where({ id })
        .update({ created_at: new Date(Date.now() - ageMs) });
      return id;
    }

    const statusOf = async (id) => (await db('bookings').where({ id }).first('status')).status;

    it('quá hạn thì chuyển sang expired, báo realtime và người khác giữ lại được ghế', async () => {
      const onSeatsChanged = vi.fn();
      const { app, bookingsService } = buildTestStack({ onSeatsChanged });
      const id = await createUnpaidBooking(app, { ageMs: UNPAID_BOOKING_TTL_MS + 1000 });
      expect((await holdSeats(app, [standardSeats[0].id])).status).toBe(409);
      onSeatsChanged.mockClear();

      expect(await bookingsService.expireUnpaidBookings()).toBe(1);

      expect(await statusOf(id)).toBe('expired');
      expect(onSeatsChanged).toHaveBeenCalledExactlyOnceWith({
        showtimeId: onSaleShowtime.id,
        reason: 'booking_released',
      });
      expect((await holdSeats(app, [standardSeats[0].id])).status).toBe(201);
      expect(await bookingsService.expireUnpaidBookings()).toBe(0);
    });

    it('giữ nguyên đơn còn hạn và đơn đã thanh toán', async () => {
      const { app, bookingsService } = buildTestStack();
      const recentId = await createUnpaidBooking(app, { ageMs: UNPAID_BOOKING_TTL_MS - 60_000 });
      const paidId = await createUnpaidBooking(app, {
        ageMs: UNPAID_BOOKING_TTL_MS + 1000,
        seatIds: [standardSeats[1].id],
      });
      await db('bookings').where({ id: paidId }).update({ status: 'confirmed' });

      expect(await bookingsService.expireUnpaidBookings()).toBe(0);

      expect(await statusOf(recentId)).toBe('pending_payment');
      expect(await statusOf(paidId)).toBe('confirmed');
      expect(await db('booking_seats').where({ is_active: true })).toHaveLength(2);
    });

    it('bỏ qua đơn đang được webhook thanh toán khóa để không hủy nhầm đơn vừa trả tiền', async () => {
      const { app, bookingsService } = buildTestStack();
      const id = await createUnpaidBooking(app, { ageMs: UNPAID_BOOKING_TTL_MS + 1000 });

      await db.transaction(async (trx) => {
        await trx('bookings').where({ id }).forUpdate().first('id');
        expect(await bookingsService.expireUnpaidBookings()).toBe(0);
        await trx('bookings').where({ id }).update({ status: 'confirmed' });
      });

      expect(await bookingsService.expireUnpaidBookings()).toBe(0);
      expect(await statusOf(id)).toBe('confirmed');
    });
  });

  it('chặn đặt ghế đang bị người khác giữ và chặn phiên giữ ghế đã hết hạn (409 HOLD_EXPIRED_OR_INVALID)', async () => {
    const { app } = buildTestStack();

    const otherUser = await db('users').whereNot({ id: customerUser.id }).first();
    const otherJwt = await accessTokens.sign(otherUser);

    const holdRes = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${customerJwt}`)
      .send({ showtimeId: onSaleShowtime.id, seatIds: [standardSeats[0].id] });
    expect(holdRes.status).toBe(201);
    const { holdToken } = holdRes.body.data;

    // Guest cố dùng holdToken của Customer A -> 409 HOLD_EXPIRED_OR_INVALID
    const guestStealRes = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', holdToken)
      .send({
        showtimeId: onSaleShowtime.id,
        customer: { name: 'Khách Lạ', email: 'stranger@example.com' },
      });
    expect(guestStealRes.status).toBe(409);
    expect(guestStealRes.body.error.code).toBe('HOLD_EXPIRED_OR_INVALID');

    // Customer B cố dùng holdToken của Customer A -> 409 HOLD_EXPIRED_OR_INVALID
    const otherUserRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${otherJwt}`)
      .set('X-Hold-Token', holdToken)
      .send({ showtimeId: onSaleShowtime.id });
    expect(otherUserRes.status).toBe(409);
    expect(otherUserRes.body.error.code).toBe('HOLD_EXPIRED_OR_INVALID');

    // Hết hạn hold -> chính Customer A cũng không thể checkout
    await db('seat_holds')
      .where({ showtime_id: onSaleShowtime.id, hold_token: holdToken })
      .update({ expires_at: new Date(Date.now() - 60_000) });

    const expiredRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerJwt}`)
      .set('X-Hold-Token', holdToken)
      .send({ showtimeId: onSaleShowtime.id });
    expect(expiredRes.status).toBe(409);
    expect(expiredRes.body.error.code).toBe('HOLD_EXPIRED_OR_INVALID');
  });

  it('xử lý concurrency khi gửi đồng thời 2 request checkout trên cùng holdToken: đúng 1 thành công 201 và 1 bị chặn 409', async () => {
    const { app } = buildTestStack();

    const holdRes = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${customerJwt}`)
      .send({ showtimeId: onSaleShowtime.id, seatIds: [standardSeats[0].id, standardSeats[1].id] });
    expect(holdRes.status).toBe(201);
    const { holdToken } = holdRes.body.data;

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${customerJwt}`)
        .set('X-Hold-Token', holdToken)
        .send({ showtimeId: onSaleShowtime.id }),
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${customerJwt}`)
        .set('X-Hold-Token', holdToken)
        .send({ showtimeId: onSaleShowtime.id }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const [{ count }] = await db('bookings').count({ count: '*' });
    expect(Number(count)).toBe(1);
  });

  it('retry sinh booking_code qua SAVEPOINT khi lần đầu vấp 23505 trùng mã đã tồn tại', async () => {
    await db('bookings').insert({
      booking_code: 'CVN-COLLIDE1',
      showtime_id: onSaleShowtime.id,
      customer_name: 'Đơn Có Sẵn',
      customer_email: 'existing@example.com',
      total_amount_vnd: 85000,
      status: 'expired',
    });

    const generateCode = vi.fn().mockReturnValueOnce('CVN-COLLIDE1').mockReturnValueOnce('CVN-RETRY002');
    const { app } = buildTestStack({ generateCode });

    const holdRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [standardSeats[0].id] });
    expect(holdRes.status).toBe(201);

    const res = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', holdRes.body.data.holdToken)
      .send({
        showtimeId: onSaleShowtime.id,
        customer: { name: 'Khách Retry', email: 'retry@example.com' },
      });

    expect(res.status).toBe(201);
    expect(res.body.data.bookingCode).toBe('CVN-RETRY002');
    expect(generateCode).toHaveBeenCalledTimes(2);
  });

  it('Guest Checkout thiếu customer.name hoặc customer.email bị từ chối 422 VALIDATION_ERROR', async () => {
    const { app } = buildTestStack();

    const holdRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [standardSeats[0].id] });
    expect(holdRes.status).toBe(201);
    const { holdToken } = holdRes.body.data;

    const noCustomerRes = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', holdToken)
      .send({ showtimeId: onSaleShowtime.id });
    expect(noCustomerRes.status).toBe(422);
    expect(noCustomerRes.body.error.code).toBe('VALIDATION_ERROR');

    const missingEmailRes = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', holdToken)
      .send({
        showtimeId: onSaleShowtime.id,
        customer: { name: 'Khách Thiếu Email' },
      });
    expect(missingEmailRes.status).toBe(422);
    expect(missingEmailRes.body.error.code).toBe('VALIDATION_ERROR');
  });
});
