import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/http/errors.js';
import { mapShowtimeSeatRows } from '../src/modules/seat-holds/seat-holds.service.js';

const SHOWTIME_ID = '55555555-5555-4555-8555-555555555501';
const SEAT_1 = '33333333-3333-4333-8333-333333333301';
const SEAT_2 = '33333333-3333-4333-8333-333333333302';
const VALID_TOKEN = '9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d';
const VALID_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyMSJ9.sig';

const accessTokens = {
  verify: vi.fn(async (token) => {
    if (token === VALID_JWT) {
      return { userId: '11111111-1111-4111-8111-111111111111', role: 'customer', cinemaId: null };
    }
    throw new HttpError(401, 'TOKEN_INVALID', 'Access token không hợp lệ');
  }),
};

describe('mapShowtimeSeatRows', () => {
  it('xác định đúng độ ưu tiên trạng thái ghế và cờ heldByMe', () => {
    const expiresAt = new Date('2026-12-25T12:07:00.000Z');
    const { seats, summary } = mapShowtimeSeatRows(
      [
        {
          id: SEAT_1,
          row_label: 'A',
          seat_number: 1,
          seat_type: 'standard',
          couple_group: null,
          is_active: true,
          booked_seat_id: null,
          hold_token: null,
          hold_expires_at: null,
        },
        {
          id: SEAT_2,
          row_label: 'A',
          seat_number: 2,
          seat_type: 'standard',
          couple_group: null,
          is_active: true,
          booked_seat_id: null,
          hold_token: VALID_TOKEN,
          hold_expires_at: expiresAt,
        },
        {
          id: '33333333-3333-4333-8333-333333333303',
          row_label: 'A',
          seat_number: 3,
          seat_type: 'vip',
          couple_group: null,
          is_active: true,
          booked_seat_id: 'booking-seat-1',
          hold_token: 'other-hold-token-1234',
          hold_expires_at: expiresAt,
        },
        {
          id: '33333333-3333-4333-8333-333333333304',
          row_label: 'A',
          seat_number: 4,
          seat_type: 'standard',
          couple_group: null,
          is_active: false,
          booked_seat_id: null,
          hold_token: null,
          hold_expires_at: null,
        },
      ],
      { holdToken: VALID_TOKEN },
    );

    expect(summary).toEqual({ total: 4, available: 1, held: 1, booked: 1, unavailable: 1 });
    expect(seats[0]).toMatchObject({ status: 'available', heldByMe: false, holdExpiresAt: null });
    expect(seats[1]).toMatchObject({ status: 'held', heldByMe: true, holdExpiresAt: expiresAt.toISOString() });
    expect(seats[2]).toMatchObject({ status: 'booked', heldByMe: false, holdExpiresAt: null });
    expect(seats[3]).toMatchObject({ status: 'unavailable', heldByMe: false, holdExpiresAt: null });
  });
});

describe('Seat holds & showtime seats routes', () => {
  function buildTestApp({ rateLimitMax = 20, newSessionRateLimitMax = 5 } = {}) {
    const seatHoldsService = {
      getShowtimeSeats: vi.fn().mockResolvedValue({
        showtimeId: SHOWTIME_ID,
        auditoriumId: '22222222-2222-4222-8222-222222222201',
        format: '2D',
        startsAt: '2026-12-25T12:00:00.000Z',
        status: 'on_sale',
        summary: { total: 0, available: 0, held: 0, booked: 0, unavailable: 0 },
        seats: [],
      }),
      createHold: vi.fn().mockResolvedValue({
        holdToken: VALID_TOKEN,
        showtimeId: SHOWTIME_ID,
        seatIds: [SEAT_1],
        expiresAt: '2026-12-25T12:07:00.000Z',
        ttlSeconds: 420,
      }),
      releaseHold: vi.fn().mockResolvedValue({ releasedCount: 1 }),
    };

    const app = createApp({
      seatHoldsService,
      accessTokens,
      seatHoldRateLimitMax: rateLimitMax,
      seatHoldRateLimitWindowMs: 60000,
      seatHoldNewSessionRateLimitMax: newSessionRateLimitMax,
    });

    return { app, seatHoldsService };
  }

  it('GET /api/v1/showtimes/:id/seats chỉ nhận X-Hold-Token qua header và bỏ qua query ?holdToken=', async () => {
    const { app, seatHoldsService } = buildTestApp();

    const headerRes = await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}/seats`).set('X-Hold-Token', VALID_TOKEN);
    expect(headerRes.status).toBe(200);
    expect(seatHoldsService.getShowtimeSeats).toHaveBeenCalledWith(SHOWTIME_ID, { holdToken: VALID_TOKEN });

    seatHoldsService.getShowtimeSeats.mockClear();
    const queryRes = await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}/seats?holdToken=${VALID_TOKEN}`);
    expect(queryRes.status).toBe(200);
    expect(seatHoldsService.getShowtimeSeats).toHaveBeenCalledWith(SHOWTIME_ID, { holdToken: undefined });
  });

  it('GET /api/v1/showtimes/:id/seats từ chối UUID hoặc header X-Hold-Token không hợp lệ với 422', async () => {
    const { app } = buildTestApp();
    const invalidIdRes = await request(app).get('/api/v1/showtimes/invalid-id/seats');
    expect(invalidIdRes.status).toBe(422);

    const invalidHeaderRes = await request(app)
      .get(`/api/v1/showtimes/${SHOWTIME_ID}/seats`)
      .set('X-Hold-Token', 'short');
    expect(invalidHeaderRes.status).toBe(422);
    expect(invalidHeaderRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/v1/holds hỗ trợ cả Guest (không token) và Customer đăng nhập (Bearer)', async () => {
    const { app, seatHoldsService } = buildTestApp();

    const guestRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] });
    expect(guestRes.status).toBe(201);
    expect(seatHoldsService.createHold).toHaveBeenLastCalledWith({
      showtimeId: SHOWTIME_ID,
      seatIds: [SEAT_1],
      holdToken: undefined,
      userId: null,
    });

    const authRes = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', `Bearer ${VALID_JWT}`)
      .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1], holdToken: VALID_TOKEN });
    expect(authRes.status).toBe(201);
    expect(seatHoldsService.createHold).toHaveBeenLastCalledWith({
      showtimeId: SHOWTIME_ID,
      seatIds: [SEAT_1],
      holdToken: VALID_TOKEN,
      userId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('POST /api/v1/holds trả 401 khi gửi Authorization Bearer không hợp lệ', async () => {
    const { app } = buildTestApp();
    const res = await request(app)
      .post('/api/v1/holds')
      .set('Authorization', 'Bearer token-sai')
      .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] });
    expect(res.status).toBe(401);
  });

  it('POST /api/v1/holds áp dụng rate limit chống spam giữ ghế ảo (429 + Retry-After)', async () => {
    const { app } = buildTestApp({ rateLimitMax: 5, newSessionRateLimitMax: 2 });

    // Không gửi holdToken (tạo phiên mới) bị siết ở ngưỡng newSessionRateLimitMax = 2
    const r1 = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] });
    const r2 = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] });
    const r3 = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1] });

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('SEAT_HOLD_RATE_LIMITED');
    expect(Number(r3.headers['retry-after'])).toBeGreaterThanOrEqual(1);

    // Phiên đã có holdToken vẫn được thao tác tiếp tới ngưỡng rateLimitMax
    const r4 = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1], holdToken: VALID_TOKEN });
    expect(r4.status).toBe(201);
  });

  it('DELETE /api/v1/holds/:holdToken nhả ghế thành công với 204', async () => {
    const { app, seatHoldsService } = buildTestApp();

    const res = await request(app).delete(`/api/v1/holds/${VALID_TOKEN}?showtimeId=${SHOWTIME_ID}`);

    expect(res.status).toBe(204);
    expect(seatHoldsService.releaseHold).toHaveBeenCalledWith({
      holdToken: VALID_TOKEN,
      showtimeId: SHOWTIME_ID,
      userId: null,
    });
  });
});
