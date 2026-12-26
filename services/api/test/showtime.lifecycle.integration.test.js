import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ErrorResponseSchema,
  ShowtimeBookingListResponseSchema,
  ShowtimeDetailResponseSchema,
} from '@cinema/shared-schemas';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { NGUYEN_VAN_CU_SLUG } from '../src/db/seeds/02_cinemas_auditoriums_seats.js';
import { HttpError, errorHandler, notFoundHandler } from '../src/http/errors.js';
import { createShowtimeService } from '../src/modules/showtimes/showtime.service.js';
import { createShowtimesRouter } from '../src/modules/showtimes/showtimes.routes.js';

/**
 * Kiểm thử tích hợp vòng đời trạng thái suất chiếu, chặn đặt vé ngoài `on_sale`
 * và danh sách đơn đặt chỗ theo suất chiếu / cụm rạp trên PostgreSQL 17 thật.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const allowWriteGuard = (_req, _res, next) => next();

function createScopedApp(showtimeService, scopedCinemaId) {
  const scopedApp = express();
  scopedApp.use(express.json());
  scopedApp.use((req, _res, next) => {
    if (scopedCinemaId) req.scopedCinemaId = scopedCinemaId;
    next();
  });
  scopedApp.use('/api/v1/showtimes', createShowtimesRouter({ showtimeService, writeGuard: allowWriteGuard }));
  scopedApp.use(notFoundHandler);
  scopedApp.use(errorHandler);
  return scopedApp;
}

describe.skipIf(!DB_URL)('Showtime lifecycle & Manager bookings API (PostgreSQL 17)', () => {
  let db;
  let showtimeService;
  let app;
  let fixtures;

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { min: 2, max: 6 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');

    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();

    const nvcCinema = await db('cinemas').where({ slug: NGUYEN_VAN_CU_SLUG }).first('id');
    const otherCinema = await db('cinemas').where({ slug: 'cinemavn-thao-dien' }).first('id');
    const aud2d = await db('auditoriums').where({ cinema_id: nvcCinema.id, format: '2D' }).first();
    const otherAud2d = await db('auditoriums').where({ cinema_id: otherCinema.id, format: '2D' }).first();
    const movie = await db('movies').where({ slug: 'dat-rung-phuong-nam' }).first();
    const seats = await db('seats')
      .where({ auditorium_id: aud2d.id, is_active: true })
      .orderBy('row_label', 'asc')
      .orderBy('seat_number', 'asc')
      .limit(3);
    const otherSeats = await db('seats')
      .where({ auditorium_id: otherAud2d.id, is_active: true })
      .orderBy('row_label', 'asc')
      .orderBy('seat_number', 'asc')
      .limit(2);

    fixtures = { nvcCinema, otherCinema, aud2d, otherAud2d, movie, seats, otherSeats };
    showtimeService = createShowtimeService({
      db,
      cleaningMinutes: 15,
      now: () => new Date('2026-12-20T00:00:00.000Z'),
    });
    app = createApp({ showtimeService, showtimeWriteGuard: allowWriteGuard });
  });

  beforeEach(async () => {
    await db('booking_concessions').del();
    await db('booking_seats').del();
    await db('bookings').del();
    await db('seat_holds').del();
    await db('showtimes').del();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  async function createDraftShowtime(auditoriumId = fixtures.aud2d.id, startsAt = '2026-12-25T12:00:00.000Z') {
    const res = await request(app)
      .post('/api/v1/showtimes')
      .send({ movieId: fixtures.movie.id, auditoriumId, startsAt })
      .expect(201);
    return res.body.data;
  }

  it('chuyển trạng thái trọn vòng đời hợp lệ draft -> on_sale -> started -> completed và chặn đặt vé ngoài on_sale', async () => {
    const showtime = await createDraftShowtime();

    // draft -> không thể đặt vé
    await expect(showtimeService.assertBookable(showtime.id)).rejects.toMatchObject({
      status: 422,
      code: 'SHOWTIME_NOT_ON_SALE',
    });

    // draft -> on_sale
    const onSaleRes = await request(app)
      .patch(`/api/v1/showtimes/${showtime.id}/status`)
      .send({ status: 'on_sale' })
      .expect(200);
    expect(ShowtimeDetailResponseSchema.parse(onSaleRes.body).data.status).toBe('on_sale');

    // on_sale -> cho phép đặt vé
    const bookable = await showtimeService.assertBookable(showtime.id);
    expect(bookable.status).toBe('on_sale');

    // Giả lập khách đang giữ ghế tạm thời trước khi suất chiếu bắt đầu
    await db('seat_holds').insert({
      showtime_id: showtime.id,
      seat_id: fixtures.seats[0].id,
      hold_token: 'hold-token-before-start',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    });

    // on_sale -> started: giải phóng toàn bộ seat_holds và lập tức chặn đặt vé mới
    const startedRes = await request(app)
      .patch(`/api/v1/showtimes/${showtime.id}/status`)
      .send({ status: 'started' })
      .expect(200);
    expect(startedRes.body.data.status).toBe('started');

    const remainingHolds = await db('seat_holds').where({ showtime_id: showtime.id });
    expect(remainingHolds).toHaveLength(0);

    await expect(showtimeService.assertBookable(showtime.id)).rejects.toMatchObject({
      status: 422,
      code: 'SHOWTIME_NOT_ON_SALE',
    });

    // started -> completed
    const completedRes = await request(app)
      .patch(`/api/v1/showtimes/${showtime.id}/status`)
      .send({ status: 'completed' })
      .expect(200);
    expect(completedRes.body.data.status).toBe('completed');

    await expect(showtimeService.assertBookable(showtime.id)).rejects.toMatchObject({
      status: 422,
      code: 'SHOWTIME_NOT_ON_SALE',
    });
  });

  it('chặn 422 mọi bước chuyển trạng thái ngược, nhảy cóc, trùng trạng thái hoặc từ trạng thái kết thúc', async () => {
    const showtime = await createDraftShowtime();

    // Nhảy cóc draft -> started / completed hoặc trùng draft -> draft
    for (const badTarget of ['draft', 'started', 'completed']) {
      const res = await request(app)
        .patch(`/api/v1/showtimes/${showtime.id}/status`)
        .send({ status: badTarget })
        .expect(422);
      expect(ErrorResponseSchema.parse(res.body).error.code).toBe('INVALID_SHOWTIME_STATUS_TRANSITION');
    }

    // Chuyển lên on_sale rồi thử chuyển ngược về draft hoặc nhảy cóc sang completed
    await request(app).patch(`/api/v1/showtimes/${showtime.id}/status`).send({ status: 'on_sale' }).expect(200);
    for (const badTarget of ['draft', 'on_sale', 'completed']) {
      const res = await request(app)
        .patch(`/api/v1/showtimes/${showtime.id}/status`)
        .send({ status: badTarget })
        .expect(422);
      expect(res.body.error.code).toBe('INVALID_SHOWTIME_STATUS_TRANSITION');
    }

    // Chuyển lên started rồi thử chuyển ngược về on_sale hoặc hủy sau khi đã chiếu
    await request(app).patch(`/api/v1/showtimes/${showtime.id}/status`).send({ status: 'started' }).expect(200);
    for (const badTarget of ['draft', 'on_sale', 'started', 'cancelled']) {
      const res = await request(app)
        .patch(`/api/v1/showtimes/${showtime.id}/status`)
        .send({ status: badTarget })
        .expect(422);
      expect(res.body.error.code).toBe('INVALID_SHOWTIME_STATUS_TRANSITION');
    }

    // Chuyển sang completed (terminal) rồi thử chuyển sang mọi trạng thái khác
    await request(app).patch(`/api/v1/showtimes/${showtime.id}/status`).send({ status: 'completed' }).expect(200);
    for (const badTarget of ['draft', 'on_sale', 'started', 'completed', 'cancelled']) {
      const res = await request(app)
        .patch(`/api/v1/showtimes/${showtime.id}/status`)
        .send({ status: badTarget })
        .expect(422);
      expect(res.body.error.code).toBe('INVALID_SHOWTIME_STATUS_TRANSITION');
    }
  });

  it('nhánh hủy on_sale -> cancelled dọn seat_holds, chặn đặt vé và giải phóng khung giờ xếp lịch mới', async () => {
    const showtime = await createDraftShowtime();
    await request(app).patch(`/api/v1/showtimes/${showtime.id}/status`).send({ status: 'on_sale' }).expect(200);

    await db('seat_holds').insert({
      showtime_id: showtime.id,
      seat_id: fixtures.seats[0].id,
      hold_token: 'hold-before-cancel',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    });

    const cancelRes = await request(app)
      .patch(`/api/v1/showtimes/${showtime.id}/status`)
      .send({ status: 'cancelled' })
      .expect(200);
    expect(cancelRes.body.data.status).toBe('cancelled');
    expect(await db('seat_holds').where({ showtime_id: showtime.id })).toHaveLength(0);

    await expect(showtimeService.assertBookable(showtime.id)).rejects.toBeInstanceOf(HttpError);

    // Khung giờ phòng chiếu đã được giải phóng để xếp lịch mới
    await request(app)
      .post('/api/v1/showtimes')
      .send({
        movieId: fixtures.movie.id,
        auditoriumId: fixtures.aud2d.id,
        startsAt: '2026-12-25T12:00:00.000Z',
      })
      .expect(201);
  });

  it('GET /bookings và GET /:id/bookings trả danh sách kèm ghế, lọc/sắp xếp và cô lập cứng theo scopedCinemaId', async () => {
    const showtimeNvc = await createDraftShowtime(fixtures.aud2d.id, '2026-12-25T12:00:00.000Z');
    const showtimeOther = await createDraftShowtime(fixtures.otherAud2d.id, '2026-12-25T12:00:00.000Z');

    await request(app).patch(`/api/v1/showtimes/${showtimeNvc.id}/status`).send({ status: 'on_sale' }).expect(200);
    await request(app).patch(`/api/v1/showtimes/${showtimeOther.id}/status`).send({ status: 'on_sale' }).expect(200);

    const [booking1] = await db('bookings')
      .insert({
        booking_code: 'CNM-NVC-0001',
        showtime_id: showtimeNvc.id,
        customer_name: 'Nguyễn Văn An',
        customer_email: 'an@example.com',
        customer_phone: '0901234567',
        total_amount_vnd: 190000,
        status: 'confirmed',
      })
      .returning('*');

    const [booking2] = await db('bookings')
      .insert({
        booking_code: 'CNM-NVC-0002',
        showtime_id: showtimeNvc.id,
        customer_name: 'Trần Thị Bình',
        customer_email: 'binh@example.com',
        customer_phone: null,
        total_amount_vnd: 95000,
        status: 'cancelled',
      })
      .returning('*');

    const [bookingOther] = await db('bookings')
      .insert({
        booking_code: 'CNM-TD-0001',
        showtime_id: showtimeOther.id,
        customer_name: 'Lê Minh Cường',
        customer_email: 'cuong@example.com',
        customer_phone: '0911111111',
        total_amount_vnd: 120000,
        status: 'confirmed',
      })
      .returning('*');

    await db('booking_seats').insert([
      {
        booking_id: booking1.id,
        showtime_id: showtimeNvc.id,
        seat_id: fixtures.seats[0].id,
        price_vnd: 95000,
        is_active: true,
      },
      {
        booking_id: booking1.id,
        showtime_id: showtimeNvc.id,
        seat_id: fixtures.seats[1].id,
        price_vnd: 95000,
        is_active: true,
      },
      {
        booking_id: booking2.id,
        showtime_id: showtimeNvc.id,
        seat_id: fixtures.seats[2].id,
        price_vnd: 95000,
        is_active: false,
      },
      {
        booking_id: bookingOther.id,
        showtime_id: showtimeOther.id,
        seat_id: fixtures.otherSeats[0].id,
        price_vnd: 120000,
        is_active: true,
      },
    ]);

    // Admin xem toàn hệ thống, lọc theo status và sắp xếp theo totalAmountVnd
    const adminRes = await request(app)
      .get('/api/v1/showtimes/bookings')
      .query({ status: 'confirmed', sortBy: 'totalAmountVnd', sortDir: 'asc' })
      .expect(200);
    const adminParsed = ShowtimeBookingListResponseSchema.parse(adminRes.body);
    expect(adminParsed.data.map((b) => b.bookingCode)).toEqual(['CNM-TD-0001', 'CNM-NVC-0001']);
    expect(adminParsed.data[1].seatCount).toBe(2);
    expect(adminParsed.data[1].seats).toEqual([
      `${fixtures.seats[0].row_label}${fixtures.seats[0].seat_number}`,
      `${fixtures.seats[1].row_label}${fixtures.seats[1].seat_number}`,
    ]);

    // Manager cụm rạp NVC chỉ thấy đơn của NVC, không thấy đơn của Thảo Điền
    const managerApp = createScopedApp(showtimeService, fixtures.nvcCinema.id);
    const managerList = await request(managerApp).get('/api/v1/showtimes/bookings').expect(200);
    expect(managerList.body.meta.total).toBe(2);
    expect(managerList.body.data.every((b) => b.cinemaId === fixtures.nvcCinema.id)).toBe(true);

    // Manager cố truyền cinemaId của Thảo Điền -> trả danh sách rỗng
    const crossCinema = await request(managerApp)
      .get('/api/v1/showtimes/bookings')
      .query({ cinemaId: fixtures.otherCinema.id })
      .expect(200);
    expect(crossCinema.body.data).toEqual([]);
    expect(crossCinema.body.meta.total).toBe(0);

    // Manager xem đơn theo suất chiếu của rạp mình (200) kèm lọc bookingCode
    const byShowtime = await request(managerApp)
      .get(`/api/v1/showtimes/${showtimeNvc.id}/bookings`)
      .query({ bookingCode: 'cnm-nvc-0001' })
      .expect(200);
    expect(byShowtime.body.data).toHaveLength(1);
    expect(byShowtime.body.data[0].bookingCode).toBe('CNM-NVC-0001');

    // Manager cố xem đơn theo suất chiếu của cụm rạp khác -> 404 chống IDOR
    await request(managerApp).get(`/api/v1/showtimes/${showtimeOther.id}/bookings`).expect(404);

    // Manager cố chuyển trạng thái suất chiếu của cụm rạp khác -> 404 chống IDOR
    await request(managerApp)
      .patch(`/api/v1/showtimes/${showtimeOther.id}/status`)
      .send({ status: 'started' })
      .expect(404);
  });
});
