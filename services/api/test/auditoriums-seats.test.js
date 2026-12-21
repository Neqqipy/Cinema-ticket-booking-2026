import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import {
  CreateAuditoriumBodySchema,
  ReplaceSeatLayoutBodySchema,
  SeatMatrixResponseSchema,
  UpdateAuditoriumBodySchema,
} from '@cinema/shared-schemas/auditorium';
import { createApp } from '../src/app.js';
import { authenticate } from '../src/http/authenticate.js';
import { HttpError } from '../src/http/errors.js';
import { createAdminGuard } from '../src/modules/auditoriums/auditorium.http.js';
import { createAuditoriumsService } from '../src/modules/auditoriums/auditoriums.service.js';
import {
  buildSeatMatrix,
  generateSeatLayout,
  validateRowZones,
  validateSeatLayout,
} from '../src/modules/auditoriums/seat-layout.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';

const CINEMA_ID = '11111111-1111-4111-8111-111111111101';
const AUDITORIUM_ID = '22222222-2222-4222-8222-222222222201';
const SEAT_ID = '33333333-3333-4333-8333-333333333301';

const SAMPLE_AUDITORIUM = {
  id: AUDITORIUM_ID,
  cinemaId: CINEMA_ID,
  name: 'Phòng 1 - IMAX',
  format: 'IMAX',
  rowCount: 8,
  colCount: 10,
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

function makeAdminGuard(role = 'admin') {
  return (req, _res, next) => {
    const auth = req.headers.authorization;
    if (!auth) return next(new HttpError(401, 'UNAUTHORIZED', 'Yêu cầu đăng nhập'));
    if (auth === 'Bearer customer-token' || role !== 'admin') {
      return next(new HttpError(403, 'FORBIDDEN', 'Chỉ Admin mới có quyền thực hiện'));
    }
    return next();
  };
}

describe('Seat layout generator & validator (unit)', () => {
  it('sinh phòng 8x10 mặc định đúng 80 ghế gồm standard, vip, couple với 5 cặp ghế đôi liền kề', () => {
    const seats = generateSeatLayout({ rowCount: 8, colCount: 10 });
    expect(seats).toHaveLength(80);

    const standard = seats.filter((s) => s.seatType === 'standard');
    const vip = seats.filter((s) => s.seatType === 'vip');
    const couple = seats.filter((s) => s.seatType === 'couple');

    expect(standard.length).toBeGreaterThan(0);
    expect(vip.length).toBeGreaterThan(0);
    expect(couple).toHaveLength(10);

    const groups = new Map();
    for (const s of couple) {
      expect(s.coupleGroup).toBeTruthy();
      if (!groups.has(s.coupleGroup)) groups.set(s.coupleGroup, []);
      groups.get(s.coupleGroup).push(s);
    }
    expect(groups.size).toBe(5);
    for (const pair of groups.values()) {
      expect(pair).toHaveLength(2);
      expect(pair[0].rowLabel).toBe(pair[1].rowLabel);
      expect(Math.abs(pair[0].seatNumber - pair[1].seatNumber)).toBe(1);
    }

    expect(() => validateSeatLayout(seats, { rowCount: 8, colCount: 10 })).not.toThrow();
  });

  it('tôn trọng cấu hình vipRows và coupleRows khi quản trị viên truyền tường minh', () => {
    const seats = generateSeatLayout({
      rowCount: 4,
      colCount: 6,
      vipRows: ['B'],
      coupleRows: ['C', 'D'],
    });
    expect(seats).toHaveLength(24);
    expect(seats.filter((s) => s.rowLabel === 'A').every((s) => s.seatType === 'standard')).toBe(true);
    expect(seats.filter((s) => s.rowLabel === 'B').every((s) => s.seatType === 'vip')).toBe(true);
    expect(seats.filter((s) => s.rowLabel === 'C' || s.rowLabel === 'D').every((s) => s.seatType === 'couple')).toBe(
      true,
    );
    expect(() => validateSeatLayout(seats, { rowCount: 4, colCount: 6 })).not.toThrow();
  });

  it('từ chối 422 INVALID_COUPLE_GROUP nếu quản trị viên chỉ định tường minh coupleRows trên phòng có số cột lẻ', () => {
    expect(() =>
      generateSeatLayout({
        rowCount: 4,
        colCount: 5,
        coupleRows: ['D'],
      }),
    ).toThrowError(HttpError);

    try {
      generateSeatLayout({ rowCount: 4, colCount: 5, coupleRows: ['D'] });
    } catch (err) {
      expect(err.status).toBe(422);
      expect(err.code).toBe('INVALID_COUPLE_GROUP');
    }
  });

  it('ở chế độ sinh mặc định trên số cột lẻ, ghế cuối hàng đôi chuyển thành standard để mọi coupleGroup đúng 2 ghế', () => {
    const seats = generateSeatLayout({ rowCount: 4, colCount: 5 });
    const rowD = seats.filter((s) => s.rowLabel === 'D');
    expect(rowD).toHaveLength(5);
    expect(rowD.slice(0, 4).every((s) => s.seatType === 'couple' && s.coupleGroup)).toBe(true);
    expect(rowD[4]).toMatchObject({ seatNumber: 5, seatType: 'standard', coupleGroup: null });
    expect(() => validateSeatLayout(seats, { rowCount: 4, colCount: 5 })).not.toThrow();
  });

  it('validateSeatLayout bắt trùng vị trí ghế với 409 SEAT_DUPLICATE', () => {
    expect(() =>
      validateSeatLayout(
        [
          { rowLabel: 'A', seatNumber: 1, seatType: 'standard', coupleGroup: null },
          { rowLabel: 'A', seatNumber: 1, seatType: 'vip', coupleGroup: null },
        ],
        { rowCount: 8, colCount: 10 },
      ),
    ).toThrowError(/Trùng vị trí ghế A1/);
  });

  it('validateSeatLayout bắt rowLabel vượt quá rowCount (hàng I hoặc Z trong phòng 8 hàng) với 422', () => {
    for (const badRow of ['I', 'Z']) {
      try {
        validateSeatLayout([{ rowLabel: badRow, seatNumber: 1, seatType: 'standard', coupleGroup: null }], {
          rowCount: 8,
          colCount: 10,
        });
        expect.unreachable('Phải ném lỗi 422');
      } catch (err) {
        expect(err).toBeInstanceOf(HttpError);
        expect(err.status).toBe(422);
        expect(err.code).toBe('VALIDATION_ERROR');
      }
    }
  });

  it('validateRowZones và CreateAuditoriumBodySchema từ chối vipRows và coupleRows trùng nhau hoặc vượt rowCount', () => {
    expect(() => validateRowZones(8, { vipRows: ['G', 'H'], coupleRows: ['H'] })).toThrowError(
      /không thể đồng thời thuộc cả vipRows và coupleRows/,
    );
    expect(() => validateRowZones(8, { vipRows: ['I'] })).toThrowError(/vượt quá số hàng/);

    const overlapParsed = CreateAuditoriumBodySchema.safeParse({
      cinemaId: CINEMA_ID,
      name: 'Phòng Trùng',
      format: '2D',
      rowCount: 8,
      colCount: 10,
      vipRows: ['H'],
      coupleRows: ['H'],
    });
    expect(overlapParsed.success).toBe(false);

    const outOfBoundsParsed = CreateAuditoriumBodySchema.safeParse({
      cinemaId: CINEMA_ID,
      name: 'Phòng Quá Hàng',
      format: '2D',
      rowCount: 8,
      colCount: 10,
      vipRows: ['I'],
    });
    expect(outOfBoundsParsed.success).toBe(false);
  });

  it('ReplaceSeatLayoutBodySchema từ chối body rỗng {}, từ chối thiếu autoGenerate, và từ chối trộn seats với autoGenerate', () => {
    expect(ReplaceSeatLayoutBodySchema.safeParse({}).success).toBe(false);
    expect(ReplaceSeatLayoutBodySchema.safeParse({ vipRows: ['C'] }).success).toBe(false);
    expect(
      ReplaceSeatLayoutBodySchema.safeParse({
        autoGenerate: true,
        seats: [{ rowLabel: 'A', seatNumber: 1, seatType: 'standard', coupleGroup: null }],
      }).success,
    ).toBe(false);
    expect(
      ReplaceSeatLayoutBodySchema.safeParse({
        autoGenerate: true,
        vipRows: ['D'],
        coupleRows: ['D'],
      }).success,
    ).toBe(false);
    expect(
      ReplaceSeatLayoutBodySchema.safeParse({
        autoGenerate: true,
        vipRows: ['C', 'D'],
        coupleRows: ['H'],
      }).success,
    ).toBe(true);
  });

  it('validateSeatLayout bắt couple_group không đủ 2 ghế hoặc không liền kề với 422 INVALID_COUPLE_GROUP', () => {
    expect(() =>
      validateSeatLayout(
        [
          { rowLabel: 'H', seatNumber: 1, seatType: 'couple', coupleGroup: 'H-01' },
          { rowLabel: 'H', seatNumber: 3, seatType: 'couple', coupleGroup: 'H-01' },
        ],
        { rowCount: 8, colCount: 10 },
      ),
    ).toThrowError(/liền kề/);

    expect(() =>
      validateSeatLayout([{ rowLabel: 'H', seatNumber: 1, seatType: 'couple', coupleGroup: 'H-01' }], {
        rowCount: 8,
        colCount: 10,
      }),
    ).toThrowError(/đúng 2 ghế/);
  });

  it('UpdateAuditoriumBodySchema không tự chèn isActive khi PATCH không truyền isActive', () => {
    const parsed = UpdateAuditoriumBodySchema.parse({ name: 'Phòng VIP' });
    expect(parsed).toEqual({ name: 'Phòng VIP' });
    expect('isActive' in parsed).toBe(false);
  });
});

describe('Auditoriums & Seats API (Supertest)', () => {
  function buildServiceMock() {
    const generated8x10 = generateSeatLayout({ rowCount: 8, colCount: 10 }).map((s, idx) => ({
      id: `33333333-3333-4333-8333-${String(idx + 1).padStart(12, '0')}`,
      auditoriumId: AUDITORIUM_ID,
      ...s,
    }));
    const matrixPayload = {
      auditorium: SAMPLE_AUDITORIUM,
      ...buildSeatMatrix(generated8x10),
    };

    return {
      list: vi.fn().mockResolvedValue({
        data: [SAMPLE_AUDITORIUM],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }),
      getById: vi.fn().mockResolvedValue({
        data: SAMPLE_AUDITORIUM,
        seatSummary: matrixPayload.summary,
      }),
      create: vi.fn().mockResolvedValue({
        data: SAMPLE_AUDITORIUM,
        seatSummary: matrixPayload.summary,
      }),
      update: vi.fn().mockResolvedValue({ ...SAMPLE_AUDITORIUM, name: 'Phòng 1 - Updated' }),
      remove: vi.fn().mockResolvedValue(undefined),
      getSeatMatrix: vi.fn().mockResolvedValue(matrixPayload),
      replaceSeatLayout: vi.fn().mockResolvedValue(matrixPayload),
      updateSeat: vi.fn().mockResolvedValue({
        id: SEAT_ID,
        auditoriumId: AUDITORIUM_ID,
        rowLabel: 'A',
        seatNumber: 1,
        seatType: 'standard',
        coupleGroup: null,
        isActive: false,
      }),
    };
  }

  it('fail-closed trả 401 khi tạo app không truyền requireAdmin và req.user vắng mặt trên route quản trị', async () => {
    const auditoriumsService = buildServiceMock();
    const app = createApp({ auditoriumsService });

    const res = await request(app).post('/api/v1/auditoriums').send({
      cinemaId: CINEMA_ID,
      name: 'Phòng 1',
      format: '2D',
      rowCount: 8,
      colCount: 10,
    });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(auditoriumsService.create).not.toHaveBeenCalled();
  });

  it('GET /api/v1/auditoriums phân trang, lọc và chặn pageSize > 100 hoặc sort SQL injection', async () => {
    const auditoriumsService = buildServiceMock();
    const app = createApp({ auditoriumsService, requireAdmin: makeAdminGuard() });

    const ok = await request(app).get(
      `/api/v1/auditoriums?cinemaId=${CINEMA_ID}&format=IMAX&isActive=true&page=1&pageSize=20&sort=-createdAt`,
    );
    expect(ok.status).toBe(200);
    expect(ok.body.data).toHaveLength(1);
    expect(ok.body.meta).toMatchObject({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
    expect(auditoriumsService.list).toHaveBeenCalledWith({
      cinemaId: CINEMA_ID,
      format: 'IMAX',
      isActive: true,
      page: 1,
      pageSize: 20,
      sort: '-createdAt',
    });

    const badSize = await request(app).get('/api/v1/auditoriums?pageSize=500');
    expect(badSize.status).toBe(422);
    expect(badSize.body.error.code).toBe('VALIDATION_ERROR');

    const badSort = await request(app).get("/api/v1/auditoriums?sort=name';DROP TABLE seats;--");
    expect(badSort.status).toBe(422);
    expect(badSort.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/v1/auditoriums/:id trả 200 kèm seatSummary, 404 khi không tồn tại, 422 khi UUID sai', async () => {
    const auditoriumsService = buildServiceMock();
    const app = createApp({ auditoriumsService, requireAdmin: makeAdminGuard() });

    const ok = await request(app).get(`/api/v1/auditoriums/${AUDITORIUM_ID}`);
    expect(ok.status).toBe(200);
    expect(ok.body.seatSummary.total).toBe(80);

    const invalidUuid = await request(app).get('/api/v1/auditoriums/not-a-uuid');
    expect(invalidUuid.status).toBe(422);

    auditoriumsService.getById.mockRejectedValueOnce(new HttpError(404, 'AUDITORIUM_NOT_FOUND', 'Không tìm thấy'));
    const notFound = await request(app).get(`/api/v1/auditoriums/${AUDITORIUM_ID}`);
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('AUDITORIUM_NOT_FOUND');
  });

  it('POST /api/v1/auditoriums kiểm tra 401, 403, 422 (kích thước, format, vipRows/coupleRows trùng hoặc quá hàng), 404, 409 và 201', async () => {
    const auditoriumsService = buildServiceMock();
    const app = createApp({ auditoriumsService, requireAdmin: makeAdminGuard() });

    const payload = {
      cinemaId: CINEMA_ID,
      name: 'Phòng 1 - IMAX',
      format: 'IMAX',
      rowCount: 8,
      colCount: 10,
    };

    const unauth = await request(app).post('/api/v1/auditoriums').send(payload);
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer customer-token')
      .send(payload);
    expect(forbidden.status).toBe(403);

    const invalidDim = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-token')
      .send({ ...payload, rowCount: 27 });
    expect(invalidDim.status).toBe(422);

    const invalidFormat = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-token')
      .send({ ...payload, format: '4DX' });
    expect(invalidFormat.status).toBe(422);

    const overlapRows = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-token')
      .send({ ...payload, vipRows: ['G', 'H'], coupleRows: ['H'] });
    expect(overlapRows.status).toBe(422);

    const rowTooHigh = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-token')
      .send({ ...payload, vipRows: ['I'] });
    expect(rowTooHigh.status).toBe(422);

    auditoriumsService.create.mockRejectedValueOnce(new HttpError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp'));
    const missingCinema = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-token')
      .send(payload);
    expect(missingCinema.status).toBe(404);

    auditoriumsService.create.mockRejectedValueOnce(
      new HttpError(409, 'AUDITORIUM_NAME_CONFLICT', 'Trùng tên phòng chiếu'),
    );
    const conflict = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-token')
      .send(payload);
    expect(conflict.status).toBe(409);

    const created = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-token')
      .send(payload);
    expect(created.status).toBe(201);
    expect(created.body.seatSummary.total).toBe(80);
    expect(created.body.seatSummary.couple).toBe(10);
  });

  it('PATCH /api/v1/auditoriums/:id từ chối body rỗng {} (422), không tự thêm isActive, và trả 409 khi thu nhỏ kích thước lệch layout', async () => {
    const auditoriumsService = buildServiceMock();
    const app = createApp({ auditoriumsService, requireAdmin: makeAdminGuard() });

    const empty = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({});
    expect(empty.status).toBe(422);

    auditoriumsService.update.mockRejectedValueOnce(
      new HttpError(409, 'AUDITORIUM_DIMENSION_CONFLICT', 'Vẫn còn ghế nằm ngoài kích thước mới'),
    );
    const shrinkConflict = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({ rowCount: 5 });
    expect(shrinkConflict.status).toBe(409);
    expect(shrinkConflict.body.error.code).toBe('AUDITORIUM_DIMENSION_CONFLICT');

    const ok = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({ name: 'Phòng 1 - Updated' });
    expect(ok.status).toBe(200);
    expect(auditoriumsService.update).toHaveBeenLastCalledWith(AUDITORIUM_ID, { name: 'Phòng 1 - Updated' });
  });

  it('DELETE /api/v1/auditoriums/:id trả 204 thành công, 404 không tìm thấy và 409 khi bị tham chiếu', async () => {
    const auditoriumsService = buildServiceMock();
    const app = createApp({ auditoriumsService, requireAdmin: makeAdminGuard() });

    const ok = await request(app)
      .delete(`/api/v1/auditoriums/${AUDITORIUM_ID}`)
      .set('Authorization', 'Bearer admin-token');
    expect(ok.status).toBe(204);

    auditoriumsService.remove.mockRejectedValueOnce(
      new HttpError(409, 'AUDITORIUM_IN_USE', 'Phòng chiếu đang có dữ liệu liên kết'),
    );
    const inUse = await request(app)
      .delete(`/api/v1/auditoriums/${AUDITORIUM_ID}`)
      .set('Authorization', 'Bearer admin-token');
    expect(inUse.status).toBe(409);
    expect(inUse.body.error.code).toBe('AUDITORIUM_IN_USE');
  });

  it('GET /api/v1/auditoriums/:id/seats khớp hoàn toàn SeatMatrixResponseSchema', async () => {
    const auditoriumsService = buildServiceMock();
    const app = createApp({ auditoriumsService, requireAdmin: makeAdminGuard() });

    const res = await request(app).get(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats`);
    expect(res.status).toBe(200);
    const parsed = SeatMatrixResponseSchema.safeParse(res.body);
    expect(parsed.success).toBe(true);
    expect(res.body.data.matrix).toHaveLength(8);
    expect(res.body.data.summary.total).toBe(80);
  });

  it('PUT /api/v1/auditoriums/:id/seats/layout từ chối {} (422), trùng vipRows/coupleRows (422), 409 SEAT_DUPLICATE/SEAT_HELD và chấp nhận autoGenerate: true (200)', async () => {
    const auditoriumsService = buildServiceMock();
    const app = createApp({ auditoriumsService, requireAdmin: makeAdminGuard() });

    const empty = await request(app)
      .put(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/layout`)
      .set('Authorization', 'Bearer admin-token')
      .send({});
    expect(empty.status).toBe(422);
    expect(auditoriumsService.replaceSeatLayout).not.toHaveBeenCalled();

    const overlap = await request(app)
      .put(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/layout`)
      .set('Authorization', 'Bearer admin-token')
      .send({ autoGenerate: true, vipRows: ['H'], coupleRows: ['H'] });
    expect(overlap.status).toBe(422);

    const badCouple = await request(app)
      .put(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/layout`)
      .set('Authorization', 'Bearer admin-token')
      .send({
        seats: [{ rowLabel: 'H', seatNumber: 1, seatType: 'couple', coupleGroup: null }],
      });
    expect(badCouple.status).toBe(422);

    auditoriumsService.replaceSeatLayout.mockRejectedValueOnce(
      new HttpError(409, 'SEAT_DUPLICATE', 'Trùng vị trí ghế A1'),
    );
    const dup = await request(app)
      .put(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/layout`)
      .set('Authorization', 'Bearer admin-token')
      .send({
        seats: [
          { rowLabel: 'A', seatNumber: 1, seatType: 'standard', coupleGroup: null },
          { rowLabel: 'A', seatNumber: 1, seatType: 'standard', coupleGroup: null },
        ],
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('SEAT_DUPLICATE');

    auditoriumsService.replaceSeatLayout.mockRejectedValueOnce(
      new HttpError(409, 'SEAT_HELD', 'Ghế đang được giữ chỗ còn hiệu lực'),
    );
    const held = await request(app)
      .put(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/layout`)
      .set('Authorization', 'Bearer admin-token')
      .send({ autoGenerate: true });
    expect(held.status).toBe(409);
    expect(held.body.error.code).toBe('SEAT_HELD');

    const ok = await request(app)
      .put(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/layout`)
      .set('Authorization', 'Bearer admin-token')
      .send({ autoGenerate: true, vipRows: ['C', 'D'], coupleRows: ['H'] });
    expect(ok.status).toBe(200);
    expect(ok.body.data.summary.total).toBe(80);
  });

  it('PATCH /api/v1/auditoriums/:id/seats/:seatId khóa bảo trì ghế (200), từ chối body rỗng (422), phá vỡ couple (422) và ghế đang hold (409)', async () => {
    const auditoriumsService = buildServiceMock();
    const app = createApp({ auditoriumsService, requireAdmin: makeAdminGuard() });

    const empty = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/${SEAT_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({});
    expect(empty.status).toBe(422);

    auditoriumsService.updateSeat.mockRejectedValueOnce(
      new HttpError(422, 'INVALID_COUPLE_GROUP', 'Nhóm ghế đôi phải có đúng 2 ghế'),
    );
    const brokenCouple = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/${SEAT_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({ seatType: 'standard', coupleGroup: null });
    expect(brokenCouple.status).toBe(422);
    expect(brokenCouple.body.error.code).toBe('INVALID_COUPLE_GROUP');

    auditoriumsService.updateSeat.mockRejectedValueOnce(
      new HttpError(409, 'SEAT_HELD', 'Không thể thay đổi ghế đang có giữ chỗ còn hiệu lực'),
    );
    const held = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/${SEAT_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({ isActive: false });
    expect(held.status).toBe(409);
    expect(held.body.error.code).toBe('SEAT_HELD');

    const disable = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/${SEAT_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({ isActive: false });
    expect(disable.status).toBe(200);
    expect(disable.body.data.isActive).toBe(false);
    expect(auditoriumsService.updateSeat).toHaveBeenLastCalledWith(AUDITORIUM_ID, SEAT_ID, { isActive: false });
  });

  it('F2: xác thực JWT thật qua authenticate(accessTokens) + createAdminGuard() cho 5 endpoint Admin (401/403/201/200/204)', async () => {
    const accessTokens = createAccessTokenService({
      secret: 'test-jwt-secret-key-for-auditoriums-pr74-min-32-bytes',
      issuer: 'cinema-api-test',
      audience: 'cinema-web-test',
    });
    const auditoriumsService = buildServiceMock();
    const app = createApp({
      auditoriumsService,
      requireAdmin: [authenticate(accessTokens), createAdminGuard()],
    });

    const customerToken = await accessTokens.sign({
      id: '44444444-4444-4444-8444-444444444401',
      role: 'customer',
      cinema_id: null,
    });
    const adminToken = await accessTokens.sign({
      id: '44444444-4444-4444-8444-444444444402',
      role: 'admin',
      cinema_id: null,
    });

    // Public GET không cần JWT
    const pubGet = await request(app).get('/api/v1/auditoriums');
    expect(pubGet.status).toBe(200);

    // Thiếu token -> 401 AUTH_REQUIRED kèm WWW-Authenticate
    const noToken = await request(app).post('/api/v1/auditoriums').send({
      cinemaId: CINEMA_ID,
      name: 'Phòng JWT',
      format: '2D',
      rowCount: 8,
      colCount: 10,
    });
    expect(noToken.status).toBe(401);
    expect(noToken.body.error.code).toBe('AUTH_REQUIRED');
    expect(noToken.headers['www-authenticate']).toContain('Bearer');

    // Token sai chữ ký -> 401 ACCESS_TOKEN_INVALID
    const badToken = await request(app)
      .delete(`/api/v1/auditoriums/${AUDITORIUM_ID}`)
      .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.invalid_sig');
    expect(badToken.status).toBe(401);
    expect(badToken.body.error.code).toBe('ACCESS_TOKEN_INVALID');

    // Role customer -> 403 FORBIDDEN
    const forbidden = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        cinemaId: CINEMA_ID,
        name: 'Phòng JWT',
        format: '2D',
        rowCount: 8,
        colCount: 10,
      });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    // Role admin -> 201 / 200 / 204 hợp lệ trên cả 5 endpoint Admin
    const created = await request(app).post('/api/v1/auditoriums').set('Authorization', `Bearer ${adminToken}`).send({
      cinemaId: CINEMA_ID,
      name: 'Phòng JWT Admin',
      format: '2D',
      rowCount: 8,
      colCount: 10,
    });
    expect(created.status).toBe(201);

    const updated = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_ID}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Phòng JWT Updated' });
    expect(updated.status).toBe(200);

    const replaced = await request(app)
      .put(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/layout`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ autoGenerate: true });
    expect(replaced.status).toBe(200);

    const patchedSeat = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_ID}/seats/${SEAT_ID}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(patchedSeat.status).toBe(200);

    const removed = await request(app)
      .delete(`/api/v1/auditoriums/${AUDITORIUM_ID}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(removed.status).toBe(204);
  });

  it('F3: chặn tắt isActive của chỉ 1 ghế trong cặp ghế đôi (422 INVALID_COUPLE_GROUP) ở cả validateSeatLayout lẫn updateSeat', async () => {
    // 1. validateSeatLayout từ chối cặp đôi lệch isActive
    expect(() =>
      validateSeatLayout(
        [
          { rowLabel: 'H', seatNumber: 1, seatType: 'couple', coupleGroup: 'H-01', isActive: false },
          { rowLabel: 'H', seatNumber: 2, seatType: 'couple', coupleGroup: 'H-01', isActive: true },
        ],
        { rowCount: 8, colCount: 10 },
      ),
    ).toThrowError(HttpError);

    try {
      validateSeatLayout(
        [
          { rowLabel: 'H', seatNumber: 1, seatType: 'couple', coupleGroup: 'H-01', isActive: false },
          { rowLabel: 'H', seatNumber: 2, seatType: 'couple', coupleGroup: 'H-01', isActive: true },
        ],
        { rowCount: 8, colCount: 10 },
      );
    } catch (err) {
      expect(err.status).toBe(422);
      expect(err.code).toBe('INVALID_COUPLE_GROUP');
    }

    // Đồng nhất cả 2 ghế inactive vẫn hợp lệ
    expect(() =>
      validateSeatLayout(
        [
          { rowLabel: 'H', seatNumber: 1, seatType: 'couple', coupleGroup: 'H-01', isActive: false },
          { rowLabel: 'H', seatNumber: 2, seatType: 'couple', coupleGroup: 'H-01', isActive: false },
        ],
        { rowCount: 8, colCount: 10 },
      ),
    ).not.toThrow();

    // 2. auditoriumsService.updateSeat từ chối tắt 1 ghế trong cặp đôi mà không update DB
    const seat1Id = '33333333-3333-4333-8333-333333333311';
    const seat2Id = '33333333-3333-4333-8333-333333333312';
    const updateSpy = vi.fn();
    const fakeTrx = vi.fn((table) => {
      if (table === 'auditoriums') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({ id: AUDITORIUM_ID, row_count: 8, col_count: 10 }),
        };
      }
      if (table === 'seats') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockResolvedValue([
            {
              id: seat1Id,
              auditorium_id: AUDITORIUM_ID,
              row_label: 'H',
              seat_number: 1,
              seat_type: 'couple',
              couple_group: 'H-01',
              is_active: true,
            },
            {
              id: seat2Id,
              auditorium_id: AUDITORIUM_ID,
              row_label: 'H',
              seat_number: 2,
              seat_type: 'couple',
              couple_group: 'H-01',
              is_active: true,
            },
          ]),
          update: updateSpy,
        };
      }
      return {
        where: vi.fn().mockReturnThis(),
        first: vi.fn().mockResolvedValue(null),
      };
    });
    fakeTrx.fn = { now: vi.fn(() => 'NOW()') };
    const fakeDb = { transaction: (cb) => cb(fakeTrx) };

    const service = createAuditoriumsService({ db: fakeDb });
    await expect(service.updateSeat(AUDITORIUM_ID, seat1Id, { isActive: false })).rejects.toMatchObject({
      status: 422,
      code: 'INVALID_COUPLE_GROUP',
    });
    expect(updateSpy).not.toHaveBeenCalled();
  });
});
