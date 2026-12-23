import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/http/errors.js';
import { createAccessGuards } from '../src/http/rbac.js';
import { signQrTicket } from '../src/modules/check-in/qr-signature.js';

const CINEMA_A = '11111111-1111-4111-8111-111111111111';
const SHOWTIME_ID = '22222222-2222-4222-8222-222222222222';
const STAFF_A = '33333333-3333-4333-8333-333333333333';
const STAFF_B = '44444444-4444-4444-8444-444444444444';
const MANAGER_A = '55555555-5555-4555-8555-555555555555';
const ADMIN_ID = '66666666-6666-4666-8666-666666666666';
const TEST_QR_SECRET = 'route-test-qr-hmac-secret-0123456789abcdef';

const PRINCIPALS = {
  staffA: { userId: STAFF_A, role: 'staff', cinemaId: CINEMA_A },
  staffB: { userId: STAFF_B, role: 'staff', cinemaId: CINEMA_A },
  staffNoCinema: { userId: '77777777-7777-4777-8777-777777777777', role: 'staff', cinemaId: null },
  managerA: { userId: MANAGER_A, role: 'manager', cinemaId: CINEMA_A },
  admin: { userId: ADMIN_ID, role: 'admin', cinemaId: null },
  customer: { userId: '88888888-8888-4888-8888-888888888888', role: 'customer', cinemaId: null },
};

const accessTokens = {
  async verify(token) {
    const principal = PRINCIPALS[token.split('.')[0]];
    if (!principal) throw new HttpError(401, 'TOKEN_INVALID', 'Access token không hợp lệ');
    return principal;
  },
};

const bearer = (key) => ({ Authorization: `Bearer ${key}.payload.sig` });
const signed = (bookingCode, showtimeId = null) => signQrTicket({ bookingCode, showtimeId, secret: TEST_QR_SECRET });

function createMockService() {
  return {
    checkIn: vi.fn(async ({ bookingCode, staffUserId, scopedCinemaId }) => ({
      bookingId: '99999999-9999-4999-8999-999999999999',
      bookingCode,
      showtimeId: SHOWTIME_ID,
      cinemaId: scopedCinemaId ?? CINEMA_A,
      cinemaName: 'CinemaVN Nguyễn Văn Cừ',
      auditoriumId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      auditoriumName: 'Phòng 1 - 2D',
      movieId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      movieTitle: 'Đất Rừng Phương Nam',
      showtimeStartsAt: '2026-12-23T12:00:00.000Z',
      showtimeEndsAt: '2026-12-23T14:05:00.000Z',
      showtimeStatus: 'on_sale',
      customerName: 'Nguyễn Văn An',
      totalAmountVnd: 190000,
      status: 'confirmed',
      seatCount: 2,
      seats: ['A1', 'A2'],
      concessions: [],
      checkedInAt: '2026-12-23T11:50:00.000Z',
      checkedInBy: staffUserId,
      checkedInByName: 'Lê Thu Soát',
    })),
    listAttendees: vi.fn(async () => ({
      data: [],
      summary: {
        totalBookings: 0,
        totalConfirmed: 0,
        checkedInCount: 0,
        pendingCheckInCount: 0,
        totalSeatsConfirmed: 0,
        checkedInSeatsCount: 0,
      },
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    })),
  };
}

function buildTestApp({ checkInService, guard, checkInRateLimitMax = 60, checkInRateLimitWindowMs = 60000 } = {}) {
  return createApp({
    checkInService,
    staffCheckInGuard: guard ?? createAccessGuards(accessTokens).staffCheckInGuard,
    checkInRateLimitMax,
    checkInRateLimitWindowMs,
  });
}

describe('/api/v1/staff check-in & attendees routes', () => {
  it('mặc định fail-closed khi không truyền staffCheckInGuard', async () => {
    const checkInService = createMockService();
    const app = createApp({ checkInService });
    const ticket = signed('CVN-2026-0001');

    await request(app).post('/api/v1/staff/check-in').send({ qrPayload: ticket.qrPayload }).expect(401);
    await request(app).get(`/api/v1/staff/showtimes/${SHOWTIME_ID}/attendees`).expect(401);
    expect(checkInService.checkIn).not.toHaveBeenCalled();
  });

  it('chặn customer (403 FORBIDDEN) và staff thiếu cinemaId (403 CINEMA_SCOPE_REQUIRED)', async () => {
    const checkInService = createMockService();
    const app = buildTestApp({ checkInService });
    const ticket = signed('CVN-2026-0001');

    const customerRes = await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('customer'))
      .send({ qrPayload: ticket.qrPayload });
    expect(customerRes.status).toBe(403);
    expect(customerRes.body.error.code).toBe('FORBIDDEN');

    const noCinemaRes = await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffNoCinema'))
      .send({ qrPayload: ticket.qrPayload });
    expect(noCinemaRes.status).toBe(403);
    expect(noCinemaRes.body.error.code).toBe('CINEMA_SCOPE_REQUIRED');

    expect(checkInService.checkIn).not.toHaveBeenCalled();
  });

  it('cho phép staff, manager và admin soát vé đã ký (qr) hoặc nhập tay bookingCode (manual) kèm no-store', async () => {
    const checkInService = createMockService();
    const app = buildTestApp({ checkInService });
    const t1 = signed('cvn-2026-0001');
    const t2 = signed('cvn-2026-0002', SHOWTIME_ID);
    const t3 = signed('cvn-2026-0003');

    const staffRes = await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffA'))
      .send({ bookingCode: 'cvn-2026-0001', signature: t1.signature });
    expect(staffRes.status).toBe(200);
    expect(staffRes.headers['cache-control']).toBe('no-store');
    expect(checkInService.checkIn).toHaveBeenLastCalledWith({
      bookingCode: 'CVN-2026-0001',
      showtimeId: null,
      signature: t1.signature,
      method: 'qr',
      staffUserId: STAFF_A,
      scopedCinemaId: CINEMA_A,
    });

    await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('managerA'))
      .send({ qrPayload: t2.qrPayload })
      .expect(200);
    expect(checkInService.checkIn).toHaveBeenLastCalledWith({
      bookingCode: 'CVN-2026-0002',
      showtimeId: SHOWTIME_ID,
      signature: t2.signature,
      method: 'qr',
      staffUserId: MANAGER_A,
      scopedCinemaId: CINEMA_A,
    });

    await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffB'))
      .send({ bookingCode: 'cvn-2026-0009' })
      .expect(200);
    expect(checkInService.checkIn).toHaveBeenLastCalledWith({
      bookingCode: 'CVN-2026-0009',
      showtimeId: null,
      signature: null,
      method: 'manual',
      staffUserId: STAFF_B,
      scopedCinemaId: CINEMA_A,
    });

    await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('admin'))
      .send({ qrPayload: t3.qrPayload })
      .expect(200);
    expect(checkInService.checkIn).toHaveBeenLastCalledWith({
      bookingCode: 'CVN-2026-0003',
      showtimeId: null,
      signature: t3.signature,
      method: 'qr',
      staffUserId: ADMIN_ID,
      scopedCinemaId: undefined,
    });
  });

  it('trả 422 khi body rỗng, qrPayload thiếu chữ ký hoặc payload QR sai định dạng', async () => {
    const checkInService = createMockService();
    const app = buildTestApp({ checkInService });

    await request(app).post('/api/v1/staff/check-in').set(bearer('staffA')).send({}).expect(422);
    await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffA'))
      .send({ qrPayload: '{"bookingCode":"CVN-2026-0001"}' })
      .expect(422);
    await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffA'))
      .send({ qrPayload: 'CVN-2026-0001' })
      .expect(422);
    await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffA'))
      .send({ qrPayload: '{not-json' })
      .expect(422);
    expect(checkInService.checkIn).not.toHaveBeenCalled();
  });

  it('áp dụng rate limit riêng theo từng tài khoản nhân viên (không chặn nhầm quầy khác cùng IP)', async () => {
    const checkInService = createMockService();
    const app = buildTestApp({ checkInService, checkInRateLimitMax: 2, checkInRateLimitWindowMs: 60000 });

    await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffA'))
      .send({ qrPayload: signed('CVN-2026-0001').qrPayload })
      .expect(200);
    await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffA'))
      .send({ qrPayload: signed('CVN-2026-0002').qrPayload })
      .expect(200);

    const limited = await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffA'))
      .send({ qrPayload: signed('CVN-2026-0003').qrPayload });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('CHECK_IN_RATE_LIMITED');
    expect(limited.headers['retry-after']).toBeDefined();

    await request(app)
      .post('/api/v1/staff/check-in')
      .set(bearer('staffB'))
      .send({ qrPayload: signed('CVN-2026-0004').qrPayload })
      .expect(200);
  });

  it('GET /showtimes/:id/attendees chuyển đúng cờ checkedIn boolean và gắn no-store', async () => {
    const checkInService = createMockService();
    const app = buildTestApp({ checkInService });

    const res = await request(app)
      .get(`/api/v1/staff/showtimes/${SHOWTIME_ID}/attendees?checkedIn=true&page=2&pageSize=10`)
      .set(bearer('staffA'));
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(checkInService.listAttendees).toHaveBeenCalledWith(
      SHOWTIME_ID,
      expect.objectContaining({
        page: 2,
        pageSize: 10,
        checkedIn: true,
        sortBy: 'createdAt',
        sortDir: 'desc',
      }),
      { scopedCinemaId: CINEMA_A },
    );
  });
});
