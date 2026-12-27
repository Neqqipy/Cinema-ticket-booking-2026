import { createLogger } from '@cinema/observability';
import { CancelBookingResponseSchema } from '@cinema/shared-schemas/bookings';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { PaymentServiceError } from '../src/clients/payment-client.js';
import { createDb } from '../src/db/knex.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { createBookingsService } from '../src/modules/bookings/bookings.service.js';
import { createSeatHoldsService } from '../src/modules/seat-holds/seat-holds.service.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const JWT_SECRET = 'test_jwt_secret_key_for_booking_cancel_integration_32b';

describe.skipIf(!DB_URL)('POST /api/v1/bookings/cancel (PostgreSQL 17 - #43)', () => {
  let db;
  let accessTokens;
  let customerUser;
  let customerJwt;
  let otherUserJwt;
  let showtime;
  let seats;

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

    customerUser = await db('users').where({ role: 'customer' }).first();
    const otherUser = await db('users').whereNot({ id: customerUser.id }).first();
    customerJwt = await accessTokens.sign(customerUser);
    otherUserJwt = await accessTokens.sign(otherUser);

    showtime = await db('showtimes').where({ status: 'on_sale' }).orderBy('starts_at', 'asc').first();
    seats = await db('seats')
      .where({ auditorium_id: showtime.auditorium_id, is_active: true })
      .orderBy('row_label', 'asc')
      .orderBy('seat_number', 'asc')
      .limit(2);
  });

  beforeEach(async () => {
    await db('seat_holds').del();
    await db('booking_concessions').del();
    await db('booking_seats').del();
    await db('bookings').del();
  });

  afterAll(async () => {
    await db?.destroy();
  });

  async function seedConfirmedBooking({
    bookingCode,
    userId = customerUser.id,
    email = customerUser.email,
    hoursUntilShowtime = 5,
    checkedInAt = null,
    status = 'confirmed',
  }) {
    const startsAt = new Date(Date.now() + hoursUntilShowtime * 60 * 60 * 1000);
    const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);
    await db('showtimes')
      .where({ id: showtime.id })
      .update({ starts_at: startsAt, ends_at: endsAt, status: 'on_sale' });

    const [booking] = await db('bookings')
      .insert({
        booking_code: bookingCode,
        user_id: userId,
        showtime_id: showtime.id,
        customer_name: 'Nguyễn Văn An',
        customer_email: email,
        customer_phone: '0901234567',
        total_amount_vnd: 190000,
        status,
        checked_in_at: checkedInAt,
      })
      .returning('*');

    await db('booking_seats').insert(
      seats.map((seat) => ({
        booking_id: booking.id,
        showtime_id: showtime.id,
        seat_id: seat.id,
        price_vnd: 95000,
        is_active: status === 'confirmed',
      })),
    );
    return booking;
  }

  it('hủy vé hợp lệ: giải phóng ghế trên SeatMap, hoàn tiền Payment kèm idempotencyKey và gửi email hủy kèm ticket', async () => {
    const booking = await seedConfirmedBooking({ bookingCode: 'CVN-CAN43OK1', hoursUntilShowtime: 6 });
    const paymentClient = {
      listPayments: vi.fn().mockResolvedValue([{ id: '99999999-9999-4999-8999-999999999901', status: 'succeeded' }]),
      refund: vi.fn().mockResolvedValue({ id: '99999999-9999-4999-8999-999999999901', status: 'refunded' }),
    };
    const notificationClient = {
      sendBookingCancelled: vi.fn().mockResolvedValue(undefined),
    };
    const bookingsService = createBookingsService({
      db,
      paymentClient,
      notificationClient,
      cancelMinMinutesBeforeShowtime: 120,
    });
    const seatHoldsService = createSeatHoldsService({ db });
    const app = createApp({ bookingsService, seatHoldsService, accessTokens });

    const res = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', `Bearer ${customerJwt}`)
      .send({ bookingCode: 'CVN-CAN43OK1', reason: 'Đổi kế hoạch' });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(CancelBookingResponseSchema.parse(res.body)).toEqual(res.body);
    expect(res.body.data).toMatchObject({
      bookingCode: 'CVN-CAN43OK1',
      status: 'cancelled',
      refundAmountVnd: 190000,
      refunded: true,
      refundStatus: 'refunded',
      releasedSeatCount: 2,
    });

    // Kiểm tra ghế trên SeatMap (API trạng thái ghế) đã trống (available) trở lại ngay
    const seatsRes = await request(app).get(`/api/v1/showtimes/${showtime.id}/seats`);
    expect(seatsRes.status).toBe(200);
    const releasedSeats = seatsRes.body.data.seats.filter((s) => seats.some((target) => target.id === s.id));
    expect(releasedSeats.every((s) => s.status === 'available')).toBe(true);

    expect(paymentClient.refund).toHaveBeenCalledTimes(1);
    expect(paymentClient.refund).toHaveBeenCalledWith('99999999-9999-4999-8999-999999999901', {
      reason: 'Đổi kế hoạch',
      idempotencyKey: `cancel-booking:${booking.id}`,
    });

    expect(notificationClient.sendBookingCancelled).toHaveBeenCalledWith(
      expect.objectContaining({
        to: customerUser.email,
        bookingCode: 'CVN-CAN43OK1',
        refundAmountVnd: 190000,
        refunded: true,
        ticket: expect.objectContaining({
          seats: expect.arrayContaining([`${seats[0].row_label}${seats[0].seat_number}`]),
        }),
      }),
    );
  });

  it('chống hoàn tiền kép: 2 request hủy gửi song song chỉ 1 request thành công và chỉ gọi refund đúng 1 lần', async () => {
    await seedConfirmedBooking({ bookingCode: 'CVN-CAN43DBL', userId: null, email: 'guest@example.com' });
    const paymentClient = {
      listPayments: vi.fn().mockResolvedValue([{ id: '99999999-9999-4999-8999-999999999902', status: 'succeeded' }]),
      refund: vi.fn().mockResolvedValue({ id: '99999999-9999-4999-8999-999999999902', status: 'refunded' }),
    };
    const notificationClient = { sendBookingCancelled: vi.fn().mockResolvedValue(undefined) };
    const bookingsService = createBookingsService({ db, paymentClient, notificationClient });
    const app = createApp({ bookingsService, accessTokens });

    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/bookings/cancel').send({ bookingCode: 'CVN-CAN43DBL', email: 'guest@example.com' }),
      request(app).post('/api/v1/bookings/cancel').send({ bookingCode: 'CVN-CAN43DBL', email: 'guest@example.com' }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    expect(paymentClient.refund).toHaveBeenCalledTimes(1);
    expect(notificationClient.sendBookingCancelled).toHaveBeenCalledTimes(1);
  });

  it('khi Payment Service lỗi giữa chừng: vẫn hủy đơn + nhả ghế, ghi log đối soát và trả refunded=false', async () => {
    await seedConfirmedBooking({ bookingCode: 'CVN-CAN43REC', userId: null, email: 'rec@example.com' });
    const paymentClient = {
      listPayments: vi.fn().mockResolvedValue([{ id: '99999999-9999-4999-8999-999999999903', status: 'succeeded' }]),
      refund: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    };
    const notificationClient = { sendBookingCancelled: vi.fn().mockResolvedValue(undefined) };
    const logEntries = [];
    const logger = createLogger({
      service: 'api',
      level: 'info',
      destination: { write: (line) => logEntries.push(JSON.parse(line)) },
    });
    const bookingsService = createBookingsService({
      db,
      paymentClient,
      notificationClient,
      logger,
      refundRetryDelaysMs: [0, 0],
    });
    const app = createApp({ bookingsService, accessTokens, logger });

    const res = await request(app)
      .post('/api/v1/bookings/cancel')
      .send({ bookingCode: 'CVN-CAN43REC', email: 'rec@example.com' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: 'cancelled',
      refunded: false,
      refundStatus: 'pending_reconciliation',
      releasedSeatCount: 2,
    });
    expect(logEntries).toContainEqual(
      expect.objectContaining({
        level: 'error',
        reconciliationRequired: true,
        bookingCode: 'CVN-CAN43REC',
      }),
    );
    expect(notificationClient.sendBookingCancelled).toHaveBeenCalledWith(
      expect.objectContaining({ bookingCode: 'CVN-CAN43REC', refunded: false }),
    );
  });

  it('retry hoàn tiền khi lần 1 timeout và lần 2 trả 409 PAYMENT_ALREADY_REFUNDED -> refunded=true', async () => {
    const booking = await seedConfirmedBooking({ bookingCode: 'CVN-CAN43RTY', hoursUntilShowtime: 6 });
    const txId = '99999999-9999-4999-8999-999999999904';
    const timeoutErr = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    const paymentClient = {
      listPayments: vi.fn().mockResolvedValue([{ id: txId, status: 'succeeded' }]),
      refund: vi
        .fn()
        .mockRejectedValueOnce(timeoutErr)
        .mockRejectedValueOnce(new PaymentServiceError(409, 'PAYMENT_ALREADY_REFUNDED')),
    };
    const notificationClient = { sendBookingCancelled: vi.fn().mockResolvedValue(undefined) };
    const bookingsService = createBookingsService({
      db,
      paymentClient,
      notificationClient,
      refundRetryDelaysMs: [0, 0],
    });
    const app = createApp({ bookingsService, accessTokens });

    const res = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', `Bearer ${customerJwt}`)
      .send({ bookingCode: 'CVN-CAN43RTY' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      bookingCode: 'CVN-CAN43RTY',
      status: 'cancelled',
      refunded: true,
      refundStatus: 'refunded',
    });
    expect(paymentClient.refund).toHaveBeenCalledTimes(2);
    expect(paymentClient.refund).toHaveBeenNthCalledWith(1, txId, {
      reason: 'Khách hàng hủy vé theo chính sách trước giờ chiếu',
      idempotencyKey: `cancel-booking:${booking.id}`,
    });
    expect(paymentClient.refund).toHaveBeenNthCalledWith(2, txId, {
      reason: 'Khách hàng hủy vé theo chính sách trước giờ chiếu',
      idempotencyKey: `cancel-booking:${booking.id}`,
    });
    expect(notificationClient.sendBookingCancelled).toHaveBeenCalledWith(
      expect.objectContaining({ bookingCode: 'CVN-CAN43RTY', refunded: true }),
    );
  });

  it('đang đăng nhập tài khoản B: sai/thiếu email của A trả 404, đúng mã + email của A vẫn hủy được 200', async () => {
    await seedConfirmedBooking({
      bookingCode: 'CVN-CAN43OWN',
      userId: customerUser.id,
      email: customerUser.email,
      hoursUntilShowtime: 6,
    });
    const paymentClient = {
      listPayments: vi.fn().mockResolvedValue([{ id: '99999999-9999-4999-8999-999999999905', status: 'succeeded' }]),
      refund: vi.fn().mockResolvedValue({ id: '99999999-9999-4999-8999-999999999905', status: 'refunded' }),
    };
    const notificationClient = { sendBookingCancelled: vi.fn().mockResolvedValue(undefined) };
    const bookingsService = createBookingsService({ db, paymentClient, notificationClient });
    const app = createApp({ bookingsService, accessTokens });

    const noEmail = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', `Bearer ${otherUserJwt}`)
      .send({ bookingCode: 'CVN-CAN43OWN' });
    expect(noEmail.status).toBe(404);

    const wrongEmail = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', `Bearer ${otherUserJwt}`)
      .send({ bookingCode: 'CVN-CAN43OWN', email: 'sai@example.com' });
    expect(wrongEmail.status).toBe(404);

    const matchedEmail = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', `Bearer ${otherUserJwt}`)
      .send({ bookingCode: 'CVN-CAN43OWN', email: customerUser.email.toUpperCase() });
    expect(matchedEmail.status).toBe(200);
    expect(matchedEmail.body.data.status).toBe('cancelled');
    expect(matchedEmail.body.data.refunded).toBe(true);
  });

  it('chặn hủy sát giờ chiếu (< 120 phút), vé đã check-in (409) và sai quyền sở hữu (404 chống IDOR)', async () => {
    const paymentClient = { listPayments: vi.fn(), refund: vi.fn() };
    const bookingsService = createBookingsService({ db, paymentClient, cancelMinMinutesBeforeShowtime: 120 });
    const app = createApp({ bookingsService, accessTokens });

    // 1. Sát giờ chiếu (chỉ còn 45 phút) -> 409 BOOKING_CANCEL_CUTOFF_PASSED
    await seedConfirmedBooking({ bookingCode: 'CVN-CAN43LATE', hoursUntilShowtime: 0.75 });
    const lateRes = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', `Bearer ${customerJwt}`)
      .send({ bookingCode: 'CVN-CAN43LATE' });
    expect(lateRes.status).toBe(409);
    expect(lateRes.body.error.code).toBe('BOOKING_CANCEL_CUTOFF_PASSED');

    // 2. Sai quyền sở hữu (tài khoản khác cố hủy) -> 404 BOOKING_NOT_FOUND
    const idorRes = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', `Bearer ${otherUserJwt}`)
      .send({ bookingCode: 'CVN-CAN43LATE' });
    expect(idorRes.status).toBe(404);
    expect(idorRes.body.error.code).toBe('BOOKING_NOT_FOUND');

    // 3. Đã check-in -> 409 BOOKING_ALREADY_CHECKED_IN (dọn ghế cũ để không trùng uq_booking_seats_active_showtime_seat)
    await db('booking_seats').del();
    await db('bookings').del();
    await seedConfirmedBooking({
      bookingCode: 'CVN-CAN43CHK',
      hoursUntilShowtime: 6,
      checkedInAt: new Date(),
    });
    const checkedInRes = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', `Bearer ${customerJwt}`)
      .send({ bookingCode: 'CVN-CAN43CHK' });
    expect(checkedInRes.status).toBe(409);
    expect(checkedInRes.body.error.code).toBe('BOOKING_ALREADY_CHECKED_IN');

    expect(paymentClient.refund).not.toHaveBeenCalled();
  });
});
