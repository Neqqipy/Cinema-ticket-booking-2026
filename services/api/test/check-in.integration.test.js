import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { NGUYEN_VAN_CU_SLUG } from '../src/db/seeds/02_cinemas_auditoriums_seats.js';
import { createAccessGuards } from '../src/http/rbac.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { createCheckInService } from '../src/modules/check-in/check-in.service.js';
import { signQrTicket } from '../src/modules/check-in/qr-signature.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const TEST_QR_SECRET = 'integration-test-qr-hmac-secret-0123456789abcdef';

const qrBody = (bookingCode, showtimeId = null) => ({
  qrPayload: signQrTicket({ bookingCode, showtimeId, secret: TEST_QR_SECRET }).qrPayload,
});

describe.skipIf(!DB_URL)('Staff Check-in & Attendees API (PostgreSQL 17)', () => {
  let db;
  let app;
  let fixtures;
  const tokens = {};
  const usersByEmail = new Map();

  const auth = (key) => ({ Authorization: `Bearer ${tokens[key]}` });

  async function seedShowtime({ auditoriumId, cinemaId, status = 'on_sale', startsAt }) {
    const startDate = new Date(startsAt);
    const endDate = new Date(startDate.getTime() + 135 * 60 * 1000);
    const [showtime] = await db('showtimes')
      .insert({
        movie_id: fixtures.movie.id,
        auditorium_id: auditoriumId,
        cinema_id: cinemaId,
        starts_at: startDate,
        ends_at: endDate,
        format: '2D',
        status,
      })
      .returning(['id', 'cinema_id', 'auditorium_id']);
    return showtime;
  }

  async function seedBooking({
    showtimeId,
    bookingCode,
    status = 'confirmed',
    seatIds = [],
    inactiveSeatIds = [],
    concession = null,
    checkedInAt = null,
    checkedInBy = null,
  }) {
    const [booking] = await db('bookings')
      .insert({
        booking_code: bookingCode,
        showtime_id: showtimeId,
        user_id: usersByEmail.get('customer01@cinemavn.demo').id,
        customer_name: 'Nguyễn Văn An',
        customer_email: 'an.private@example.com',
        customer_phone: '0901234567',
        total_amount_vnd: 190000,
        status,
        checked_in_at: checkedInAt,
        checked_in_by: checkedInBy,
      })
      .returning(['id', 'booking_code']);

    const seatRows = [
      ...seatIds.map((seatId) => ({
        booking_id: booking.id,
        showtime_id: showtimeId,
        seat_id: seatId,
        price_vnd: 95000,
        is_active: true,
      })),
      ...inactiveSeatIds.map((seatId) => ({
        booking_id: booking.id,
        showtime_id: showtimeId,
        seat_id: seatId,
        price_vnd: 95000,
        is_active: false,
      })),
    ];
    if (seatRows.length > 0) {
      await db('booking_seats').insert(seatRows);
    }
    if (concession) {
      await db('booking_concessions').insert({
        booking_id: booking.id,
        concession_id: concession.id,
        quantity: concession.quantity,
        unit_price_vnd: concession.price_vnd,
      });
    }
    return booking;
  }

  async function cleanupTestData() {
    const testShowtimeIds = db('showtimes').where('starts_at', '>=', new Date('2027-06-01T00:00:00Z')).select('id');
    await db('booking_concessions')
      .whereIn('booking_id', db('bookings').whereIn('showtime_id', testShowtimeIds).select('id'))
      .del();
    await db('booking_seats').whereIn('showtime_id', testShowtimeIds).del();
    await db('bookings').whereIn('showtime_id', testShowtimeIds).del();
    await db('showtimes').where('starts_at', '>=', new Date('2027-06-01T00:00:00Z')).del();
  }

  beforeAll(async () => {
    db = createDb(DB_URL);
    vi.stubEnv('BCRYPT_ROUNDS', '4');

    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();

    const nvcCinema = await db('cinemas').where({ slug: NGUYEN_VAN_CU_SLUG }).first('id');
    const otherCinema = await db('cinemas').where({ slug: 'cinemavn-thao-dien' }).first('id');
    const nvcAud = await db('auditoriums').where({ cinema_id: nvcCinema.id, format: '2D' }).first('id');
    const otherAud = await db('auditoriums').where({ cinema_id: otherCinema.id, format: '2D' }).first('id');
    const nvcSeats = await db('seats')
      .where({ auditorium_id: nvcAud.id })
      .orderBy('row_label', 'asc')
      .orderBy('seat_number', 'asc')
      .limit(4)
      .select('id');
    const otherSeats = await db('seats')
      .where({ auditorium_id: otherAud.id })
      .orderBy('row_label', 'asc')
      .orderBy('seat_number', 'asc')
      .limit(2)
      .select('id');
    const movie = await db('movies').where({ slug: 'dat-rung-phuong-nam' }).first('id');
    const concession = await db('concessions').first('id', 'name', 'price_vnd');
    fixtures = { nvcCinema, otherCinema, nvcAud, otherAud, nvcSeats, otherSeats, movie, concession };

    const users = await db('users').select('id', 'email', 'role', 'cinema_id');
    for (const user of users) usersByEmail.set(user.email, user);

    const accessTokens = createAccessTokenService({
      secret: 'check-in-integration-test-secret-0123456789abcdef',
      issuer: 'cinema-api-test',
      audience: 'cinema-web-test',
    });
    tokens.admin = await accessTokens.sign(usersByEmail.get('admin@cinemavn.demo'));
    tokens.manager = await accessTokens.sign(usersByEmail.get('manager.nvc@cinemavn.demo'));
    tokens.staff = await accessTokens.sign(usersByEmail.get('staff.nvc@cinemavn.demo'));
    tokens.customer = await accessTokens.sign(usersByEmail.get('customer01@cinemavn.demo'));

    const { staffCheckInGuard } = createAccessGuards(accessTokens);
    app = createApp({
      checkInService: createCheckInService({ db, qrHmacSecret: TEST_QR_SECRET }),
      staffCheckInGuard,
      checkInRateLimitMax: 100,
      checkInRateLimitWindowMs: 60000,
    });
  });

  beforeEach(cleanupTestData);

  afterAll(async () => {
    await cleanupTestData();
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('check-in lần 1 thành công (200), quét lại lần 2 trả 409 kèm thời điểm đã soát và ẩn PII', async () => {
    const showtime = await seedShowtime({
      auditoriumId: fixtures.nvcAud.id,
      cinemaId: fixtures.nvcCinema.id,
      startsAt: '2027-06-10T12:00:00Z',
    });
    await seedBooking({
      showtimeId: showtime.id,
      bookingCode: 'CVN-CI-0001',
      seatIds: [fixtures.nvcSeats[0].id, fixtures.nvcSeats[1].id],
      concession: fixtures.concession ? { ...fixtures.concession, quantity: 1 } : null,
    });

    const first = await request(app).post('/api/v1/staff/check-in').set(auth('staff')).send(qrBody('cvn-ci-0001'));

    expect(first.status).toBe(200);
    expect(first.headers['cache-control']).toBe('no-store');
    expect(first.body.data.bookingCode).toBe('CVN-CI-0001');
    expect(first.body.data.seatCount).toBe(2);
    expect(first.body.data.checkedInBy).toBe(usersByEmail.get('staff.nvc@cinemavn.demo').id);
    expect(first.body.data.checkedInAt).toBeTruthy();
    expect(first.body.data).not.toHaveProperty('customerEmail');
    expect(first.body.data).not.toHaveProperty('customerPhone');

    const second = await request(app)
      .post('/api/v1/staff/check-in')
      .set(auth('staff'))
      .send(qrBody('CVN-CI-0001', showtime.id));

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('ALREADY_CHECKED_IN');
    expect(second.body.error.details).toEqual(
      expect.arrayContaining([{ field: 'checkedInAt', message: first.body.data.checkedInAt }]),
    );
  });

  it('từ chối mã QR sai chữ ký HMAC hoặc lệch showtimeId (422 INVALID_QR_SIGNATURE) và không cập nhật CSDL', async () => {
    const showtime = await seedShowtime({
      auditoriumId: fixtures.nvcAud.id,
      cinemaId: fixtures.nvcCinema.id,
      startsAt: '2027-06-10T15:00:00Z',
    });
    await seedBooking({
      showtimeId: showtime.id,
      bookingCode: 'CVN-CI-BADSIG',
      seatIds: [fixtures.nvcSeats[0].id],
    });

    const badSig = await request(app)
      .post('/api/v1/staff/check-in')
      .set(auth('staff'))
      .send({ bookingCode: 'CVN-CI-BADSIG', signature: 'f'.repeat(64) });
    expect(badSig.status).toBe(422);
    expect(badSig.body.error.code).toBe('INVALID_QR_SIGNATURE');

    const wrongShowtime = await request(app)
      .post('/api/v1/staff/check-in')
      .set(auth('staff'))
      .send(qrBody('CVN-CI-BADSIG', '99999999-9999-4999-8999-999999999999'));
    expect(wrongShowtime.status).toBe(422);
    expect(wrongShowtime.body.error.code).toBe('INVALID_QR_SIGNATURE');

    const row = await db('bookings').where({ booking_code: 'CVN-CI-BADSIG' }).first('checked_in_at');
    expect(row.checked_in_at).toBeNull();
  });

  it('cho phép nhân viên rạp soát vé nhập tay bằng bookingCode (method manual)', async () => {
    const showtime = await seedShowtime({
      auditoriumId: fixtures.nvcAud.id,
      cinemaId: fixtures.nvcCinema.id,
      startsAt: '2027-06-10T18:00:00Z',
    });
    await seedBooking({
      showtimeId: showtime.id,
      bookingCode: 'CVN-CI-MANUAL',
      seatIds: [fixtures.nvcSeats[0].id],
    });

    const res = await request(app)
      .post('/api/v1/staff/check-in')
      .set(auth('staff'))
      .send({ bookingCode: 'cvn-ci-manual' });
    expect(res.status).toBe(200);
    expect(res.body.data.bookingCode).toBe('CVN-CI-MANUAL');
  });

  it('2 request quét cùng 1 mã vé đồng thời chỉ đúng 1 request 200 và 1 request 409', async () => {
    const showtime = await seedShowtime({
      auditoriumId: fixtures.nvcAud.id,
      cinemaId: fixtures.nvcCinema.id,
      startsAt: '2027-06-11T12:00:00Z',
    });
    await seedBooking({
      showtimeId: showtime.id,
      bookingCode: 'CVN-CI-RACE',
      seatIds: [fixtures.nvcSeats[0].id],
    });

    const payload = qrBody('CVN-CI-RACE');
    const [resA, resB] = await Promise.all([
      request(app).post('/api/v1/staff/check-in').set(auth('staff')).send(payload),
      request(app).post('/api/v1/staff/check-in').set(auth('manager')).send(payload),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    const conflict = resA.status === 409 ? resA : resB;
    expect(conflict.body.error.code).toBe('ALREADY_CHECKED_IN');
  });

  it('staff rạp khác bị chặn 404, admin soát được liên rạp', async () => {
    const otherShowtime = await seedShowtime({
      auditoriumId: fixtures.otherAud.id,
      cinemaId: fixtures.otherCinema.id,
      startsAt: '2027-06-12T12:00:00Z',
    });
    await seedBooking({
      showtimeId: otherShowtime.id,
      bookingCode: 'CVN-CI-OTHER',
      seatIds: [fixtures.otherSeats[0].id],
    });

    const denied = await request(app).post('/api/v1/staff/check-in').set(auth('staff')).send(qrBody('CVN-CI-OTHER'));
    expect(denied.status).toBe(404);
    expect(denied.body.error.code).toBe('BOOKING_NOT_FOUND');

    const deniedAttendees = await request(app)
      .get(`/api/v1/staff/showtimes/${otherShowtime.id}/attendees`)
      .set(auth('staff'));
    expect(deniedAttendees.status).toBe(404);

    const adminCheckIn = await request(app)
      .post('/api/v1/staff/check-in')
      .set(auth('admin'))
      .send(qrBody('CVN-CI-OTHER'));
    expect(adminCheckIn.status).toBe(200);
  });

  it('chặn vé chưa thanh toán, đã hủy, hết hạn hoặc suất chiếu đã hủy', async () => {
    const onSale = await seedShowtime({
      auditoriumId: fixtures.nvcAud.id,
      cinemaId: fixtures.nvcCinema.id,
      startsAt: '2027-06-13T12:00:00Z',
    });
    const cancelledShowtime = await seedShowtime({
      auditoriumId: fixtures.nvcAud.id,
      cinemaId: fixtures.nvcCinema.id,
      status: 'cancelled',
      startsAt: '2027-06-14T12:00:00Z',
    });

    await seedBooking({ showtimeId: onSale.id, bookingCode: 'CVN-PENDING', status: 'pending_payment' });
    await seedBooking({ showtimeId: onSale.id, bookingCode: 'CVN-CANCEL', status: 'cancelled' });
    await seedBooking({ showtimeId: onSale.id, bookingCode: 'CVN-EXPIRE', status: 'expired' });
    await seedBooking({ showtimeId: cancelledShowtime.id, bookingCode: 'CVN-SHOW-CXL', status: 'confirmed' });

    const cases = [
      ['CVN-PENDING', 'BOOKING_NOT_PAID'],
      ['CVN-CANCEL', 'BOOKING_CANCELLED'],
      ['CVN-EXPIRE', 'BOOKING_EXPIRED'],
      ['CVN-SHOW-CXL', 'SHOWTIME_CANCELLED'],
    ];
    for (const [code, expectedCode] of cases) {
      const res = await request(app).post('/api/v1/staff/check-in').set(auth('staff')).send(qrBody(code));
      expect(res.status, code).toBe(409);
      expect(res.body.error.code, code).toBe(expectedCode);
    }
  });

  it('danh sách khán giả lọc đúng checkedIn, chỉ đếm ghế active và trả summary chính xác', async () => {
    const showtime = await seedShowtime({
      auditoriumId: fixtures.nvcAud.id,
      cinemaId: fixtures.nvcCinema.id,
      startsAt: '2027-06-15T12:00:00Z',
    });
    const staffId = usersByEmail.get('staff.nvc@cinemavn.demo').id;

    await seedBooking({
      showtimeId: showtime.id,
      bookingCode: 'CVN-ATT-01',
      seatIds: [fixtures.nvcSeats[0].id, fixtures.nvcSeats[1].id],
      checkedInAt: new Date('2027-06-15T11:40:00Z'),
      checkedInBy: staffId,
    });
    await seedBooking({
      showtimeId: showtime.id,
      bookingCode: 'CVN-ATT-02',
      seatIds: [fixtures.nvcSeats[2].id],
      inactiveSeatIds: [fixtures.nvcSeats[3].id],
    });
    await seedBooking({
      showtimeId: showtime.id,
      bookingCode: 'CVN-ATT-03',
      status: 'cancelled',
    });

    const allRes = await request(app).get(`/api/v1/staff/showtimes/${showtime.id}/attendees`).set(auth('staff'));
    expect(allRes.status).toBe(200);
    expect(allRes.body.summary).toEqual({
      totalBookings: 3,
      totalConfirmed: 2,
      checkedInCount: 1,
      pendingCheckInCount: 1,
      totalSeatsConfirmed: 3,
      checkedInSeatsCount: 2,
    });
    expect(allRes.body.data[0]).not.toHaveProperty('customerEmail');

    const checkedRes = await request(app)
      .get(`/api/v1/staff/showtimes/${showtime.id}/attendees?checkedIn=true`)
      .set(auth('staff'));
    expect(checkedRes.body.data.map((item) => item.bookingCode)).toEqual(['CVN-ATT-01']);
    expect(checkedRes.body.data[0].checkedInByName).toBe('Lê Thu Soát');

    const pendingRes = await request(app)
      .get(`/api/v1/staff/showtimes/${showtime.id}/attendees?checkedIn=false&status=confirmed`)
      .set(auth('staff'));
    expect(pendingRes.body.data.map((item) => item.bookingCode)).toEqual(['CVN-ATT-02']);
    expect(pendingRes.body.data[0].seatCount).toBe(1);
  });
});
