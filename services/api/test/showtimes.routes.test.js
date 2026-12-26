import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createLogger, requestLogger } from '@cinema/observability';
import {
  ErrorResponseSchema,
  ShowtimeBookingListResponseSchema,
  ShowtimeDetailResponseSchema,
  ShowtimeListResponseSchema,
} from '@cinema/shared-schemas';
import { createApp } from '../src/app.js';
import { HttpError, errorHandler, notFoundHandler } from '../src/http/errors.js';
import { createShowtimesRouter } from '../src/modules/showtimes/showtimes.routes.js';

const MOVIE_ID = '550e8400-e29b-41d4-a716-446655440001';
const AUDITORIUM_ID = '550e8400-e29b-41d4-a716-446655440002';
const CINEMA_ID = '550e8400-e29b-41d4-a716-446655440003';
const SHOWTIME_ID = '550e8400-e29b-41d4-a716-446655440004';
const BOOKING_ID = '550e8400-e29b-41d4-a716-446655440099';

const sampleShowtime = {
  id: SHOWTIME_ID,
  movieId: MOVIE_ID,
  auditoriumId: AUDITORIUM_ID,
  cinemaId: CINEMA_ID,
  startsAt: '2026-12-22T12:00:00.000Z',
  endsAt: '2026-12-22T14:05:00.000Z',
  format: '2D',
  status: 'draft',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const sampleBooking = {
  id: BOOKING_ID,
  bookingCode: 'CNM-20261222-ABCD',
  showtimeId: SHOWTIME_ID,
  cinemaId: CINEMA_ID,
  auditoriumId: AUDITORIUM_ID,
  auditoriumName: 'Phòng 1 - 2D',
  movieId: MOVIE_ID,
  movieTitle: 'Đất Rừng Phương Nam',
  showtimeStartsAt: '2026-12-22T12:00:00.000Z',
  showtimeStatus: 'on_sale',
  userId: null,
  customerName: 'Nguyễn Văn An',
  customerEmail: 'an@example.com',
  customerPhone: '0901234567',
  totalAmountVnd: 190000,
  status: 'confirmed',
  seatCount: 2,
  seats: ['A1', 'A2'],
  checkedInAt: null,
  createdAt: '2026-12-21T10:00:00.000Z',
  updatedAt: '2026-12-21T10:00:00.000Z',
};

const allowWriteGuard = (_req, _res, next) => next();

function buildApp(overrides = {}, options = {}) {
  const showtimeService = {
    list: vi.fn(async () => ({
      data: [sampleShowtime],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    })),
    getById: vi.fn(async () => sampleShowtime),
    create: vi.fn(async () => sampleShowtime),
    update: vi.fn(async () => sampleShowtime),
    remove: vi.fn(async () => undefined),
    transitionStatus: vi.fn(async () => ({ ...sampleShowtime, status: 'on_sale' })),
    listBookings: vi.fn(async () => ({
      data: [sampleBooking],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    })),
    listBookingsByShowtime: vi.fn(async () => ({
      data: [sampleBooking],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    })),
    ...overrides,
  };
  const showtimeWriteGuard = 'writeGuard' in options ? options.writeGuard : allowWriteGuard;
  return { app: createApp({ showtimeService, showtimeWriteGuard }), showtimeService };
}

describe('Showtimes routes (tầng HTTP)', () => {
  describe('Authorization guard fail-closed cho write routes', () => {
    it('không truyền writeGuard: GET công khai (200), còn POST/PATCH/DELETE chưa xác thực bị chặn 401', async () => {
      const { app, showtimeService } = buildApp({}, { writeGuard: undefined });

      await request(app).get('/api/v1/showtimes').expect(200);
      await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}`).expect(200);

      const postRes = await request(app).post('/api/v1/showtimes').send({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T12:00:00.000Z',
      });
      expect(postRes.status).toBe(401);
      expect(postRes.headers['www-authenticate']).toBe('Bearer');
      expect(ErrorResponseSchema.parse(postRes.body).error.code).toBe('AUTH_REQUIRED');

      const patchRes = await request(app)
        .patch(`/api/v1/showtimes/${SHOWTIME_ID}`)
        .send({ startsAt: '2026-12-22T15:00:00.000Z' });
      expect(patchRes.status).toBe(401);

      const delRes = await request(app).delete(`/api/v1/showtimes/${SHOWTIME_ID}`);
      expect(delRes.status).toBe(401);

      expect(showtimeService.create).not.toHaveBeenCalled();
      expect(showtimeService.update).not.toHaveBeenCalled();
      expect(showtimeService.remove).not.toHaveBeenCalled();
    });

    it('không truyền writeGuard nhưng request đã có req.auth: trả 403 FORBIDDEN (fail-closed)', async () => {
      const showtimeService = {
        list: vi.fn(async () => ({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } })),
        getById: vi.fn(async () => sampleShowtime),
        create: vi.fn(async () => sampleShowtime),
        update: vi.fn(async () => sampleShowtime),
        remove: vi.fn(async () => undefined),
      };

      const authedApp = express();
      authedApp.use(requestLogger({ logger: createLogger({ service: 'api', level: 'silent' }) }));
      authedApp.use(express.json());
      authedApp.use((req, _res, next) => {
        req.auth = { userId: 'u-1', role: 'customer', cinemaId: null };
        next();
      });
      authedApp.use('/api/v1/showtimes', createShowtimesRouter({ showtimeService }));
      authedApp.use(notFoundHandler);
      authedApp.use(errorHandler);

      const postRes = await request(authedApp).post('/api/v1/showtimes').send({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T12:00:00.000Z',
      });
      expect(postRes.status).toBe(403);
      expect(ErrorResponseSchema.parse(postRes.body).error.code).toBe('FORBIDDEN');

      await request(authedApp)
        .patch(`/api/v1/showtimes/${SHOWTIME_ID}`)
        .send({ startsAt: '2026-12-22T15:00:00.000Z' })
        .expect(403);
      await request(authedApp).delete(`/api/v1/showtimes/${SHOWTIME_ID}`).expect(403);

      expect(showtimeService.create).not.toHaveBeenCalled();
      expect(showtimeService.update).not.toHaveBeenCalled();
      expect(showtimeService.remove).not.toHaveBeenCalled();
    });

    it('writeGuard được tiêm từ ngoài có thể chặn 403 khi không đủ quyền', async () => {
      const denyGuard = (_req, _res, next) =>
        next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
      const { app, showtimeService } = buildApp({}, { writeGuard: denyGuard });

      const res = await request(app).post('/api/v1/showtimes').send({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T12:00:00.000Z',
      });

      expect(res.status).toBe(403);
      expect(showtimeService.create).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/v1/showtimes', () => {
    it('201: tạo suất chiếu hợp lệ, loại trường lạ và khớp ShowtimeDetailResponseSchema', async () => {
      const { app, showtimeService } = buildApp();

      const res = await request(app).post('/api/v1/showtimes').send({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T12:00:00.000Z',
        status: 'on_sale',
        endsAt: '2026-12-22T13:00:00.000Z',
      });

      expect(res.status).toBe(201);
      expect(ShowtimeDetailResponseSchema.parse(res.body).data.id).toBe(SHOWTIME_ID);
      expect(showtimeService.create).toHaveBeenCalledWith(
        {
          movieId: MOVIE_ID,
          auditoriumId: AUDITORIUM_ID,
          startsAt: '2026-12-22T12:00:00.000Z',
        },
        {},
      );
    });

    it('409: trả đúng SHOWTIME_CONFLICT khi trùng khung giờ phòng chiếu', async () => {
      const { app } = buildApp({
        create: vi
          .fn()
          .mockRejectedValue(
            new HttpError(
              409,
              'SHOWTIME_CONFLICT',
              'Khung giờ chiếu bị trùng với một suất chiếu khác trong cùng phòng chiếu',
            ),
          ),
      });

      const res = await request(app).post('/api/v1/showtimes').set('x-request-id', 'trace-conflict-409').send({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T12:30:00.000Z',
      });

      expect(res.status).toBe(409);
      const parsed = ErrorResponseSchema.parse(res.body);
      expect(parsed.error.code).toBe('SHOWTIME_CONFLICT');
      expect(parsed.error.requestId).toBe('trace-conflict-409');
    });

    it('422: chặn đầu vào sai trước khi gọi service', async () => {
      const { app, showtimeService } = buildApp();

      const res = await request(app).post('/api/v1/showtimes').send({
        movieId: 'not-a-uuid',
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T19:00:00',
      });

      expect(res.status).toBe(422);
      const parsed = ErrorResponseSchema.parse(res.body);
      expect(parsed.error.code).toBe('VALIDATION_ERROR');
      expect(parsed.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['movieId', 'startsAt']));
      expect(showtimeService.create).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/v1/showtimes', () => {
    it('200: trả danh sách phân trang chuẩn và chuyển đủ bộ lọc cho service', async () => {
      const { app, showtimeService } = buildApp();

      const res = await request(app).get('/api/v1/showtimes').query({
        cinemaId: CINEMA_ID,
        movieId: MOVIE_ID,
        status: 'on_sale',
        format: '2D',
        page: '2',
        pageSize: '25',
        sortBy: 'endsAt',
        sortDir: 'desc',
      });

      expect(res.status).toBe(200);
      expect(ShowtimeListResponseSchema.parse(res.body).data).toHaveLength(1);
      expect(showtimeService.list).toHaveBeenCalledWith(
        {
          cinemaId: CINEMA_ID,
          movieId: MOVIE_ID,
          status: 'on_sale',
          format: '2D',
          page: 2,
          pageSize: 25,
          sortBy: 'endsAt',
          sortDir: 'desc',
        },
        { includeDraft: false },
      );
    });

    it('422: chặn pageSize > 100, cột sort ngoài whitelist và from > to', async () => {
      const { app, showtimeService } = buildApp();

      const res = await request(app).get('/api/v1/showtimes').query({
        pageSize: '101',
        sortBy: 'password_hash',
        from: '2026-12-23T00:00:00Z',
        to: '2026-12-22T00:00:00Z',
      });

      expect(res.status).toBe(422);
      expect(ErrorResponseSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
      expect(showtimeService.list).not.toHaveBeenCalled();
    });
  });

  describe('GET / PATCH / DELETE /api/v1/showtimes/:id', () => {
    it('GET /:id trả 200 khi hợp lệ và 422 khi UUID sai', async () => {
      const { app, showtimeService } = buildApp();

      const okRes = await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}`);
      expect(okRes.status).toBe(200);
      expect(ShowtimeDetailResponseSchema.parse(okRes.body).data.id).toBe(SHOWTIME_ID);

      const badRes = await request(app).get('/api/v1/showtimes/khong-hop-le');
      expect(badRes.status).toBe(422);
      expect(showtimeService.getById).toHaveBeenCalledTimes(1);
    });

    it('PATCH /:id trả 200 khi cập nhật hợp lệ và 422 khi body rỗng', async () => {
      const { app, showtimeService } = buildApp();

      const emptyRes = await request(app).patch(`/api/v1/showtimes/${SHOWTIME_ID}`).send({});
      expect(emptyRes.status).toBe(422);
      expect(showtimeService.update).not.toHaveBeenCalled();

      const okRes = await request(app)
        .patch(`/api/v1/showtimes/${SHOWTIME_ID}`)
        .send({ startsAt: '2026-12-22T15:00:00.000Z' });
      expect(okRes.status).toBe(200);
      expect(showtimeService.update).toHaveBeenCalledWith(SHOWTIME_ID, { startsAt: '2026-12-22T15:00:00.000Z' }, {});
    });

    it('DELETE /:id trả 204 không có nội dung body', async () => {
      const { app, showtimeService } = buildApp();

      const res = await request(app).delete(`/api/v1/showtimes/${SHOWTIME_ID}`);
      expect(res.status).toBe(204);
      expect(res.text).toBe('');
      expect(showtimeService.remove).toHaveBeenCalledWith(SHOWTIME_ID, {});
    });
  });

  describe('PATCH /:id/status và GET bookings (vòng đời suất chiếu & đơn đặt chỗ)', () => {
    it('fail-closed: không truyền writeGuard thì PATCH /:id/status, GET /bookings, GET /:id/bookings đều trả 401', async () => {
      const { app, showtimeService } = buildApp({}, { writeGuard: undefined });

      await request(app).patch(`/api/v1/showtimes/${SHOWTIME_ID}/status`).send({ status: 'on_sale' }).expect(401);
      await request(app).get('/api/v1/showtimes/bookings').expect(401);
      await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}/bookings`).expect(401);

      expect(showtimeService.transitionStatus).not.toHaveBeenCalled();
      expect(showtimeService.listBookings).not.toHaveBeenCalled();
      expect(showtimeService.listBookingsByShowtime).not.toHaveBeenCalled();
    });

    it('PATCH /:id/status trả 200 khi hợp lệ, 422 khi trạng thái sai hoặc vi phạm máy trạng thái', async () => {
      const { app, showtimeService } = buildApp();

      const okRes = await request(app).patch(`/api/v1/showtimes/${SHOWTIME_ID}/status`).send({ status: 'on_sale' });
      expect(okRes.status).toBe(200);
      expect(ShowtimeDetailResponseSchema.parse(okRes.body).data.status).toBe('on_sale');
      expect(showtimeService.transitionStatus).toHaveBeenCalledWith(SHOWTIME_ID, { status: 'on_sale' }, {});

      const invalidEnumRes = await request(app)
        .patch(`/api/v1/showtimes/${SHOWTIME_ID}/status`)
        .send({ status: 'archived' });
      expect(invalidEnumRes.status).toBe(422);
      expect(ErrorResponseSchema.parse(invalidEnumRes.body).error.code).toBe('VALIDATION_ERROR');

      const { app: rejectApp } = buildApp({
        transitionStatus: vi
          .fn()
          .mockRejectedValue(
            new HttpError(422, 'INVALID_SHOWTIME_STATUS_TRANSITION', 'Không thể chuyển trạng thái suất chiếu'),
          ),
      });
      const invalidTransitionRes = await request(rejectApp)
        .patch(`/api/v1/showtimes/${SHOWTIME_ID}/status`)
        .send({ status: 'draft' });
      expect(invalidTransitionRes.status).toBe(422);
      expect(ErrorResponseSchema.parse(invalidTransitionRes.body).error.code).toBe(
        'INVALID_SHOWTIME_STATUS_TRANSITION',
      );
    });

    it('GET /api/v1/showtimes/bookings không bị khớp nhầm /:id và truyền đủ bộ lọc cho service', async () => {
      const { app, showtimeService } = buildApp();

      const res = await request(app).get('/api/v1/showtimes/bookings').query({
        cinemaId: CINEMA_ID,
        showtimeId: SHOWTIME_ID,
        status: 'confirmed',
        bookingCode: 'CNM-2026',
        page: '1',
        pageSize: '10',
        sortBy: 'totalAmountVnd',
        sortDir: 'asc',
      });

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(ShowtimeBookingListResponseSchema.parse(res.body).data).toHaveLength(1);
      expect(showtimeService.getById).not.toHaveBeenCalled();
      expect(showtimeService.listBookings).toHaveBeenCalledWith(
        {
          cinemaId: CINEMA_ID,
          showtimeId: SHOWTIME_ID,
          status: 'confirmed',
          bookingCode: 'CNM-2026',
          page: 1,
          pageSize: 10,
          sortBy: 'totalAmountVnd',
          sortDir: 'asc',
        },
        {},
      );
    });

    it('GET /api/v1/showtimes/bookings trả 422 khi pageSize > 100 hoặc sortBy ngoài whitelist', async () => {
      const { app, showtimeService } = buildApp();

      const res = await request(app).get('/api/v1/showtimes/bookings').query({
        pageSize: '150',
        sortBy: 'customer_email',
      });

      expect(res.status).toBe(422);
      expect(ErrorResponseSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
      expect(showtimeService.listBookings).not.toHaveBeenCalled();
    });

    it('GET /api/v1/showtimes/:id/bookings trả 200 khi hợp lệ và 422 khi UUID sai', async () => {
      const { app, showtimeService } = buildApp();

      const okRes = await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}/bookings`).query({ status: 'confirmed' });
      expect(okRes.status).toBe(200);
      expect(okRes.headers['cache-control']).toBe('no-store');
      expect(ShowtimeBookingListResponseSchema.parse(okRes.body).data[0].bookingCode).toBe('CNM-20261222-ABCD');
      expect(showtimeService.listBookingsByShowtime).toHaveBeenCalledWith(
        SHOWTIME_ID,
        { page: 1, pageSize: 20, status: 'confirmed', sortBy: 'createdAt', sortDir: 'desc' },
        {},
      );

      const badRes = await request(app).get('/api/v1/showtimes/khong-hop-le/bookings');
      expect(badRes.status).toBe(422);
      expect(showtimeService.listBookingsByShowtime).toHaveBeenCalledTimes(1);
    });
  });

  describe('Tương thích middleware scopeToCinema (#25)', () => {
    it('truyền req.scopedCinemaId xuống toàn bộ thao tác của showtimeService', async () => {
      const showtimeService = {
        list: vi.fn(async () => ({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } })),
        getById: vi.fn(async () => sampleShowtime),
        create: vi.fn(async () => sampleShowtime),
        update: vi.fn(async () => sampleShowtime),
        remove: vi.fn(async () => undefined),
        transitionStatus: vi.fn(async () => ({ ...sampleShowtime, status: 'on_sale' })),
        listBookings: vi.fn(async () => ({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } })),
        listBookingsByShowtime: vi.fn(async () => ({
          data: [],
          meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        })),
      };

      const scopedApp = express();
      scopedApp.use(express.json());
      scopedApp.use((req, _res, next) => {
        req.scopedCinemaId = CINEMA_ID;
        next();
      });
      scopedApp.use('/api/v1/showtimes', createShowtimesRouter({ showtimeService, writeGuard: allowWriteGuard }));
      scopedApp.use(notFoundHandler);
      scopedApp.use(errorHandler);

      await request(scopedApp).get('/api/v1/showtimes').expect(200);
      await request(scopedApp).get(`/api/v1/showtimes/${SHOWTIME_ID}`).expect(200);
      await request(scopedApp)
        .post('/api/v1/showtimes')
        .send({ movieId: MOVIE_ID, auditoriumId: AUDITORIUM_ID, startsAt: '2026-12-22T12:00:00Z' })
        .expect(201);
      await request(scopedApp)
        .patch(`/api/v1/showtimes/${SHOWTIME_ID}`)
        .send({ startsAt: '2026-12-22T15:00:00Z' })
        .expect(200);
      await request(scopedApp).patch(`/api/v1/showtimes/${SHOWTIME_ID}/status`).send({ status: 'on_sale' }).expect(200);
      await request(scopedApp).get('/api/v1/showtimes/bookings').expect(200);
      await request(scopedApp).get(`/api/v1/showtimes/${SHOWTIME_ID}/bookings`).expect(200);
      await request(scopedApp).delete(`/api/v1/showtimes/${SHOWTIME_ID}`).expect(204);

      expect(showtimeService.list).toHaveBeenCalledWith(expect.any(Object), {
        scopedCinemaId: CINEMA_ID,
        includeDraft: true,
      });
      expect(showtimeService.getById).toHaveBeenCalledWith(SHOWTIME_ID, {
        scopedCinemaId: CINEMA_ID,
        includeDraft: true,
      });
      expect(showtimeService.create).toHaveBeenCalledWith(expect.any(Object), { scopedCinemaId: CINEMA_ID });
      expect(showtimeService.update).toHaveBeenCalledWith(SHOWTIME_ID, expect.any(Object), {
        scopedCinemaId: CINEMA_ID,
      });
      expect(showtimeService.transitionStatus).toHaveBeenCalledWith(
        SHOWTIME_ID,
        { status: 'on_sale' },
        { scopedCinemaId: CINEMA_ID },
      );
      expect(showtimeService.listBookings).toHaveBeenCalledWith(expect.any(Object), { scopedCinemaId: CINEMA_ID });
      expect(showtimeService.listBookingsByShowtime).toHaveBeenCalledWith(SHOWTIME_ID, expect.any(Object), {
        scopedCinemaId: CINEMA_ID,
      });
      expect(showtimeService.remove).toHaveBeenCalledWith(SHOWTIME_ID, { scopedCinemaId: CINEMA_ID });
    });

    it('GET công khai ẩn suất draft; Bearer token Admin/Manager mở includeDraft đúng phạm vi cụm rạp', async () => {
      const accessTokens = {
        verify: vi.fn(async (token) => {
          if (token === 'admin.jwt.token') return { userId: 'u-admin', role: 'admin', cinemaId: null };
          if (token === 'manager.jwt.token') return { userId: 'u-mgr', role: 'manager', cinemaId: CINEMA_ID };
          return { userId: 'u-cust', role: 'customer', cinemaId: null };
        }),
      };
      const showtimeService = {
        list: vi.fn(async () => ({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } })),
        getById: vi.fn(async () => sampleShowtime),
      };
      const app = createApp({ showtimeService, showtimeWriteGuard: allowWriteGuard, accessTokens });

      await request(app).get('/api/v1/showtimes').expect(200);
      expect(showtimeService.list).toHaveBeenLastCalledWith(expect.any(Object), { includeDraft: false });

      await request(app).get('/api/v1/showtimes').set('Authorization', 'Bearer customer.jwt.token').expect(200);
      expect(showtimeService.list).toHaveBeenLastCalledWith(expect.any(Object), { includeDraft: false });

      await request(app).get('/api/v1/showtimes').set('Authorization', 'Bearer admin.jwt.token').expect(200);
      expect(showtimeService.list).toHaveBeenLastCalledWith(expect.any(Object), { includeDraft: true });

      await request(app)
        .get(`/api/v1/showtimes/${SHOWTIME_ID}`)
        .set('Authorization', 'Bearer manager.jwt.token')
        .expect(200);
      expect(showtimeService.getById).toHaveBeenLastCalledWith(SHOWTIME_ID, {
        includeDraft: false,
        draftCinemaId: CINEMA_ID,
      });
    });
  });
});
