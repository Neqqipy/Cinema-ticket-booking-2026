import { BookingLookupResponseSchema } from '@cinema/shared-schemas/bookings';
import { parseQrTicketInput } from '@cinema/shared-schemas/check-in';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createBookingsService } from '../src/modules/bookings/bookings.service.js';
import { verifyQrTicketSignature } from '../src/modules/check-in/qr-signature.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const QR_SECRET = 'test_qr_hmac_secret_key_for_lookup_integration_32bytes';

describe.skipIf(!DB_URL)('GET /api/v1/bookings/lookup (PostgreSQL 17 - #40)', () => {
  let db;
  let app;
  let showtime;
  let seats;
  let concession;

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { max: 4 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();

    showtime = await db('showtimes').where({ status: 'on_sale' }).orderBy('starts_at', 'asc').first();
    seats = await db('seats')
      .where({ auditorium_id: showtime.auditorium_id, is_active: true })
      .orderBy('row_label', 'asc')
      .orderBy('seat_number', 'asc')
      .limit(2);
    concession = await db('concessions').where({ is_available: true }).first();

    const bookingsService = createBookingsService({
      db,
      paymentClient: { createSession: vi.fn(), refund: vi.fn() },
      qrHmacSecret: QR_SECRET,
    });
    app = createApp({ bookingsService });
  });

  beforeEach(async () => {
    await db('booking_concessions').del();
    await db('booking_seats').del();
    await db('bookings').del();
  });

  afterAll(async () => {
    await db?.destroy();
  });

  it('tra cứu thành công đơn confirmed: mask email/SĐT, có Cache-Control: no-store và qrPayload hợp lệ', async () => {
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-LK40CONF',
        showtime_id: showtime.id,
        customer_name: 'Nguyễn Văn An',
        customer_email: 'nguyenvanan@example.com',
        customer_phone: '0901234567',
        total_amount_vnd: 190000 + Number(concession.price_vnd),
        status: 'confirmed',
      })
      .returning('*');

    await db('booking_seats').insert(
      seats.map((seat) => ({
        booking_id: booking.id,
        showtime_id: showtime.id,
        seat_id: seat.id,
        price_vnd: 95000,
        is_active: true,
      })),
    );
    await db('booking_concessions').insert({
      booking_id: booking.id,
      concession_id: concession.id,
      quantity: 1,
      unit_price_vnd: concession.price_vnd,
    });

    const res = await request(app).get('/api/v1/bookings/lookup').query({ bookingCode: 'cvn-lk40conf' });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(BookingLookupResponseSchema.parse(res.body)).toEqual(res.body);

    const { data } = res.body;
    expect(data.customer).toEqual({
      name: 'Nguyễn Văn An',
      emailMasked: 'ng***n@e***.com',
      phoneMasked: '090****567',
    });
    expect(JSON.stringify(res.body)).not.toContain('nguyenvanan@example.com');
    expect(JSON.stringify(res.body)).not.toContain('0901234567');
    expect(data.tickets).toHaveLength(2);
    expect(data.concessions).toHaveLength(1);
    expect(data.qrPayload).toBeTruthy();

    const parsedQr = parseQrTicketInput(data.qrPayload);
    expect(parsedQr.ok).toBe(true);
    expect(
      verifyQrTicketSignature({
        bookingCode: parsedQr.bookingCode,
        showtimeId: parsedQr.showtimeId,
        signature: parsedQr.signature,
        secret: QR_SECRET,
      }),
    ).toBe(true);
  });

  it('đơn cancelled trả qrPayload = null và vẫn hiển thị danh sách ghế từng đặt (is_active = false)', async () => {
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-LK40CANC',
        showtime_id: showtime.id,
        customer_name: 'Trần Thị Bình',
        customer_email: 'binh@example.com',
        customer_phone: null,
        total_amount_vnd: 95000,
        status: 'cancelled',
      })
      .returning('*');

    await db('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: showtime.id,
      seat_id: seats[0].id,
      price_vnd: 95000,
      is_active: false,
    });

    const res = await request(app).get('/api/v1/bookings/lookup').query({ bookingCode: 'CVN-LK40CANC' });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.status).toBe('cancelled');
    expect(res.body.data.qrPayload).toBeNull();
    expect(res.body.data.customer.phoneMasked).toBeNull();
    expect(res.body.data.tickets).toHaveLength(1);
  });

  it('trả 404 BOOKING_NOT_FOUND khi không có mã đặt chỗ (chống IDOR)', async () => {
    const res = await request(app).get('/api/v1/bookings/lookup').query({ bookingCode: 'CVN-NOTFOUND' });

    expect(res.status).toBe(404);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.error.code).toBe('BOOKING_NOT_FOUND');
  });
});
