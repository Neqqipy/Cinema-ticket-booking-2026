import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { NGUYEN_VAN_CU_SLUG } from '../src/db/seeds/02_cinemas_auditoriums_seats.js';
import { createAccessGuards } from '../src/http/rbac.js';
import { createAnalyticsService } from '../src/modules/analytics/analytics.service.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!DB_URL)('Analytics API (PostgreSQL 17)', () => {
  let db;
  let app;
  let fixtures;
  const tokens = {};

  const auth = (key) => ({ Authorization: `Bearer ${tokens[key]}` });

  async function seedShowtime({ movieId, auditoriumId, cinemaId, startsAt, status = 'on_sale' }) {
    const startDate = new Date(startsAt);
    const endDate = new Date(startDate.getTime() + 135 * 60 * 1000);
    const [row] = await db('showtimes')
      .insert({
        movie_id: movieId,
        auditorium_id: auditoriumId,
        cinema_id: cinemaId,
        starts_at: startDate,
        ends_at: endDate,
        format: '2D',
        status,
      })
      .returning(['id']);
    return row.id;
  }

  async function seedBooking({
    showtimeId,
    bookingCode,
    totalAmountVnd,
    status,
    activeSeatIds = [],
    inactiveSeatIds = [],
  }) {
    const [booking] = await db('bookings')
      .insert({
        booking_code: bookingCode,
        showtime_id: showtimeId,
        user_id: fixtures.customerId,
        customer_name: 'Khách Kiểm Thử Analytics',
        customer_email: 'analytics.test@example.com',
        total_amount_vnd: totalAmountVnd,
        status,
      })
      .returning(['id']);

    const seatRows = [
      ...activeSeatIds.map((seatId) => ({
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
    return booking.id;
  }

  beforeAll(async () => {
    db = createDb(DB_URL);
    vi.stubEnv('BCRYPT_ROUNDS', '4');

    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();

    const cinemaA = await db('cinemas').where({ slug: NGUYEN_VAN_CU_SLUG }).first('id');
    const cinemaB = await db('cinemas').where({ slug: 'cinemavn-thao-dien' }).first('id');
    const audA = await db('auditoriums').where({ cinema_id: cinemaA.id, format: '2D' }).first('id');
    const audB = await db('auditoriums').where({ cinema_id: cinemaB.id, format: '2D' }).first('id');
    const seatsA = await db('seats').where({ auditorium_id: audA.id, is_active: true }).orderBy('id').select('id');
    const seatsB = await db('seats').where({ auditorium_id: audB.id, is_active: true }).orderBy('id').select('id');
    const movies = await db('movies').orderBy('slug').limit(2).select('id', 'title', 'slug');
    const users = await db('users').select('id', 'email', 'role', 'cinema_id');
    const byEmail = new Map(users.map((u) => [u.email, u]));

    fixtures = {
      cinemaA,
      cinemaB,
      audA,
      audB,
      seatCountA: seatsA.length,
      seatCountB: seatsB.length,
      movie1: movies[0],
      movie2: movies[1],
      customerId: byEmail.get('customer01@cinemavn.demo').id,
    };

    const accessTokens = createAccessTokenService({
      secret: 'analytics-integration-test-secret-0123456789abcdef',
      issuer: 'cinema-api-test',
      audience: 'cinema-web-test',
    });
    tokens.admin = await accessTokens.sign(byEmail.get('admin@cinemavn.demo'));
    tokens.managerA = await accessTokens.sign(byEmail.get('manager.nvc@cinemavn.demo'));
    tokens.staffA = await accessTokens.sign(byEmail.get('staff.nvc@cinemavn.demo'));

    // Suất A1: 2027-03-10 01:00 VN (2027-03-09T18:00:00Z) để kiểm chứng gom nhóm theo múi giờ Asia/Ho_Chi_Minh.
    const stA1 = await seedShowtime({
      movieId: fixtures.movie1.id,
      auditoriumId: audA.id,
      cinemaId: cinemaA.id,
      startsAt: '2027-03-09T18:00:00Z',
    });
    // Suất A bị hủy: không được cộng vào showtimeCount hay seatCapacity.
    await seedShowtime({
      movieId: fixtures.movie1.id,
      auditoriumId: audA.id,
      cinemaId: cinemaA.id,
      startsAt: '2027-03-10T10:00:00Z',
      status: 'cancelled',
    });
    // Suất B1: 2027-03-11 19:00 VN (2027-03-11T12:00:00Z).
    const stB1 = await seedShowtime({
      movieId: fixtures.movie2.id,
      auditoriumId: audB.id,
      cinemaId: cinemaB.id,
      startsAt: '2027-03-11T12:00:00Z',
    });

    // Đơn confirmed nhiều ghế (kiểm tra KHÔNG bị nhân bản doanh thu theo số ghế)
    await seedBooking({
      showtimeId: stA1,
      bookingCode: 'ANL-CONF-001',
      totalAmountVnd: 250000,
      status: 'confirmed',
      activeSeatIds: [seatsA[0].id, seatsA[1].id, seatsA[2].id],
      inactiveSeatIds: [seatsA[3].id],
    });
    // Đơn pending_payment / cancelled / expired: tuyệt đối không tính vào doanh thu hay số vé
    await seedBooking({
      showtimeId: stA1,
      bookingCode: 'ANL-PEND-001',
      totalAmountVnd: 999000,
      status: 'pending_payment',
      activeSeatIds: [seatsA[4].id],
    });
    await seedBooking({
      showtimeId: stA1,
      bookingCode: 'ANL-CANC-001',
      totalAmountVnd: 888000,
      status: 'cancelled',
      inactiveSeatIds: [seatsA[5].id],
    });
    await seedBooking({
      showtimeId: stA1,
      bookingCode: 'ANL-EXP-001',
      totalAmountVnd: 777000,
      status: 'expired',
      inactiveSeatIds: [seatsA[6].id],
    });

    // Đơn confirmed tại cụm rạp B
    await seedBooking({
      showtimeId: stB1,
      bookingCode: 'ANL-CONF-B01',
      totalAmountVnd: 400000,
      status: 'confirmed',
      activeSeatIds: [seatsB[0].id, seatsB[1].id],
    });

    const { analyticsGuard } = createAccessGuards(accessTokens);
    app = createApp({
      analyticsService: createAnalyticsService({ db }),
      analyticsGuard,
    });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('Admin xem tổng hợp toàn chuỗi khớp tuyệt đối đơn confirmed, không fan-out và đúng múi giờ VN', async () => {
    const res = await request(app)
      .get('/api/v1/analytics/overview?from=2027-03-10&to=2027-03-11&groupBy=day')
      .set(auth('admin'));

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');

    const totalCapacity = fixtures.seatCountA + fixtures.seatCountB;
    const expectedOccupancy = Number(((5 * 100) / totalCapacity).toFixed(2));
    expect(res.body.data.summary).toEqual({
      revenueVnd: 650000,
      ticketsSold: 5,
      bookingCount: 2,
      showtimeCount: 2,
      seatCapacity: totalCapacity,
      occupancyRate: expectedOccupancy,
    });

    // Suất A1 (2027-03-09T18:00:00Z) phải rơi vào ngày 2027-03-10 theo giờ Việt Nam
    expect(res.body.data.byTime.map((p) => [p.period, p.revenueVnd, p.ticketsSold])).toEqual([
      ['2027-03-10', 250000, 3],
      ['2027-03-11', 400000, 2],
    ]);

    expect(res.body.data.byMovie).toHaveLength(2);
    expect(res.body.data.byMovie[0].movieId).toBe(fixtures.movie2.id);
    expect(res.body.data.byMovie[0].revenueVnd).toBe(400000);
    expect(res.body.data.byMovie[1].movieId).toBe(fixtures.movie1.id);
    expect(res.body.data.byMovie[1].revenueVnd).toBe(250000);
    expect(res.body.data.byMovie[1].ticketsSold).toBe(3);

    expect(res.body.data.byCinema).toHaveLength(2);
    expect(res.body.data.byCinema[0].cinemaId).toBe(fixtures.cinemaB.id);
    expect(res.body.data.byCinema[1].cinemaId).toBe(fixtures.cinemaA.id);
  });

  it('Manager chỉ thấy số liệu cụm rạp mình; truyền cinemaId rạp khác trả rỗng', async () => {
    const own = await request(app)
      .get('/api/v1/analytics/overview?from=2027-03-10&to=2027-03-11')
      .set(auth('managerA'));
    expect(own.status).toBe(200);
    expect(own.body.data.summary).toEqual({
      revenueVnd: 250000,
      ticketsSold: 3,
      bookingCount: 1,
      showtimeCount: 1,
      seatCapacity: fixtures.seatCountA,
      occupancyRate: Number(((3 * 100) / fixtures.seatCountA).toFixed(2)),
    });
    expect(own.body.data.byCinema).toHaveLength(1);
    expect(own.body.data.byCinema[0].cinemaId).toBe(fixtures.cinemaA.id);

    const foreign = await request(app)
      .get('/api/v1/analytics/overview?from=2027-03-10&to=2027-03-11')
      .query({ cinemaId: fixtures.cinemaB.id })
      .set(auth('managerA'));
    expect(foreign.status).toBe(200);
    expect(foreign.body.data.summary.revenueVnd).toBe(0);
    expect(foreign.body.data.byMovie).toEqual([]);
    expect(foreign.body.data.byCinema).toEqual([]);
  });

  it('Staff bị chặn 403 FORBIDDEN và endpoint /movies, /cinemas phân trang đúng', async () => {
    await request(app).get('/api/v1/analytics/overview').set(auth('staffA')).expect(403);

    const movies = await request(app)
      .get('/api/v1/analytics/movies?from=2027-03-10&to=2027-03-11&page=1&pageSize=1&sort=-ticketsSold')
      .set(auth('admin'));
    expect(movies.status).toBe(200);
    expect(movies.body.meta).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    expect(movies.body.data[0].movieId).toBe(fixtures.movie1.id);

    const cinemas = await request(app)
      .get('/api/v1/analytics/cinemas?from=2027-03-10&to=2027-03-11&sort=revenueVnd')
      .set(auth('admin'));
    expect(cinemas.status).toBe(200);
    expect(cinemas.body.data[0].cinemaId).toBe(fixtures.cinemaA.id);
    expect(cinemas.body.data[1].cinemaId).toBe(fixtures.cinemaB.id);
  });
});
