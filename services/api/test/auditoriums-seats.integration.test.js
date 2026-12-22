import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SeatMatrixResponseSchema } from '@cinema/shared-schemas/auditorium';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { HttpError } from '../src/http/errors.js';
import { createAuditoriumsService } from '../src/modules/auditoriums/auditoriums.service.js';

/**
 * Kiểm thử tích hợp Auditoriums & Seats API trên PostgreSQL 17 thật (CI cấp `TEST_CORE_DATABASE_URL`).
 * Local không cấu hình biến này sẽ tự động skip để `npm test` không phụ thuộc DB.
 *
 * Lưu ý về ranh giới phụ thuộc:
 * - Dùng `showtimes.id` thật từ seed sau khi `fk_bookings_showtime_id` và `fk_seat_holds_showtime_id` được gắn (#21).
 * - JWT/RBAC thật thuộc TV1 (#14/#25); test này dùng admin guard DI để kiểm tra phân quyền ở tầng router.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;

function testAdminGuard(req, _res, next) {
  const auth = req.headers.authorization;
  if (!auth) return next(new HttpError(401, 'UNAUTHORIZED', 'Yêu cầu đăng nhập'));
  if (auth !== 'Bearer admin-test-token') {
    return next(new HttpError(403, 'FORBIDDEN', 'Chỉ Admin mới có quyền thực hiện'));
  }
  return next();
}

describe.skipIf(!DB_URL)('Auditoriums & Seats API integration (PostgreSQL 17)', () => {
  let db;
  let app;
  let seededShowtimeId;

  beforeAll(() => {
    db = createDb(DB_URL, { pool: { max: 2 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');
    app = createApp({
      auditoriumsService: createAuditoriumsService({ db }),
      requireAdmin: testAdminGuard,
    });
  });

  beforeEach(async () => {
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();
    const seededShowtime = await db('showtimes').orderBy('starts_at').first('id');
    seededShowtimeId = seededShowtime.id;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('tạo phòng 8x10 sinh đủ 80 ghế (standard/vip/couple), kiểm tra kích thước, body rỗng và xóa phòng cascade seats', async () => {
    const cinema = await db('cinemas').orderBy('id').first('id');
    expect(cinema).toBeTruthy();

    const created = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        cinemaId: cinema.id,
        name: 'Phòng Integration 8x10',
        format: 'IMAX',
        rowCount: 8,
        colCount: 10,
      });

    expect(created.status).toBe(201);
    expect(created.body.seatSummary.total).toBe(80);
    expect(created.body.seatSummary.standard).toBeGreaterThan(0);
    expect(created.body.seatSummary.vip).toBeGreaterThan(0);
    expect(created.body.seatSummary.couple).toBe(10);

    const auditoriumId = created.body.data.id;

    // Xác minh trực tiếp trong PostgreSQL: mọi couple_group có đúng 2 ghế cùng hàng liền kề
    const coupleRows = await db('seats')
      .where({ auditorium_id: auditoriumId, seat_type: 'couple' })
      .orderBy(['row_label', 'seat_number']);
    expect(coupleRows).toHaveLength(10);

    const groups = new Map();
    for (const row of coupleRows) {
      if (!groups.has(row.couple_group)) groups.set(row.couple_group, []);
      groups.get(row.couple_group).push(row);
    }
    expect(groups.size).toBe(5);
    for (const pair of groups.values()) {
      expect(pair).toHaveLength(2);
      expect(pair[0].row_label).toBe(pair[1].row_label);
      expect(Math.abs(pair[0].seat_number - pair[1].seat_number)).toBe(1);
    }

    // D: rowLabel vượt quá rowCount (hàng I trong phòng 8 hàng) -> 422
    const rowOutOfBounds = await request(app)
      .put(`/api/v1/auditoriums/${auditoriumId}/seats/layout`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        seats: [{ rowLabel: 'I', seatNumber: 1, seatType: 'standard', coupleGroup: null }],
      });
    expect(rowOutOfBounds.status).toBe(422);

    // G: PUT body rỗng {} -> 422 và không thay đổi sơ đồ ghế
    const emptyPut = await request(app)
      .put(`/api/v1/auditoriums/${auditoriumId}/seats/layout`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({});
    expect(emptyPut.status).toBe(422);

    // E: PATCH thu nhỏ kích thước phòng khi còn ghế nằm ngoài phạm vi -> 409 AUDITORIUM_DIMENSION_CONFLICT
    const shrinkRes = await request(app)
      .patch(`/api/v1/auditoriums/${auditoriumId}`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({ rowCount: 5, colCount: 8 });
    expect(shrinkRes.status).toBe(409);
    expect(shrinkRes.body.error.code).toBe('AUDITORIUM_DIMENSION_CONFLICT');

    // Lấy ma trận ghế và kiểm chứng khớp schema hợp đồng
    const matrixRes = await request(app).get(`/api/v1/auditoriums/${auditoriumId}/seats`);
    expect(matrixRes.status).toBe(200);
    expect(SeatMatrixResponseSchema.safeParse(matrixRes.body).success).toBe(true);
    expect(matrixRes.body.data.matrix).toHaveLength(8);
    expect(matrixRes.body.data.seats).toHaveLength(80);

    // B: updateSeat không được phép phá vỡ cặp ghế đôi (đổi 1 ghế đôi sang standard -> 422)
    const firstCoupleSeat = coupleRows[0];
    const breakCouple = await request(app)
      .patch(`/api/v1/auditoriums/${auditoriumId}/seats/${firstCoupleSeat.id}`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({ seatType: 'standard', coupleGroup: null });
    expect(breakCouple.status).toBe(422);
    expect(breakCouple.body.error.code).toBe('INVALID_COUPLE_GROUP');

    // B: đổi 1 ghế standard sang couple đơn lẻ -> 422
    const firstStandardSeat = matrixRes.body.data.seats.find((s) => s.seatType === 'standard');
    const singleCouple = await request(app)
      .patch(`/api/v1/auditoriums/${auditoriumId}/seats/${firstStandardSeat.id}`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({ seatType: 'couple', coupleGroup: 'A-99' });
    expect(singleCouple.status).toBe(422);
    expect(singleCouple.body.error.code).toBe('INVALID_COUPLE_GROUP');

    // Khóa bảo trì 1 ghế đơn lẻ hợp lệ -> 200
    const patchSeat = await request(app)
      .patch(`/api/v1/auditoriums/${auditoriumId}/seats/${firstStandardSeat.id}`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({ isActive: false });
    expect(patchSeat.status).toBe(200);
    expect(patchSeat.body.data.isActive).toBe(false);

    // Xóa phòng chiếu không có booking/hold -> 204 và cascade xóa sạch toàn bộ ghế của phòng
    const delRes = await request(app)
      .delete(`/api/v1/auditoriums/${auditoriumId}`)
      .set('Authorization', 'Bearer admin-test-token');
    expect(delRes.status).toBe(204);

    const [{ count: remainingSeats }] = await db('seats').where({ auditorium_id: auditoriumId }).count('*');
    expect(Number(remainingSeats)).toBe(0);
  });

  it('bảo toàn UUID ghế giữ nguyên vị trí, giữ ghế có lịch sử booking_seats ở trạng thái inactive, và chặn 409 + rollback khi ghế đang hold', async () => {
    const cinema = await db('cinemas').orderBy('id').first('id');
    const created = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        cinemaId: cinema.id,
        name: 'Phòng Bảo Toàn Booking',
        format: '2D',
        rowCount: 2,
        colCount: 2,
        generateSeats: true,
      });
    expect(created.status).toBe(201);
    const auditoriumId = created.body.data.id;

    const initialSeats = await db('seats').where({ auditorium_id: auditoriumId }).orderBy(['row_label', 'seat_number']);
    expect(initialSeats).toHaveLength(4);
    const seatA1 = initialSeats.find((s) => s.row_label === 'A' && s.seat_number === 1);
    const seatA2 = initialSeats.find((s) => s.row_label === 'A' && s.seat_number === 2);
    const seatB1 = initialSeats.find((s) => s.row_label === 'B' && s.seat_number === 1);
    const seatB2 = initialSeats.find((s) => s.row_label === 'B' && s.seat_number === 2);

    // Tạo lịch sử booking (kể cả đã hủy `is_active = false`) cho ghế B1
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'BK-HIST-001',
        showtime_id: seededShowtimeId,
        customer_name: 'Khách Lịch Sử',
        customer_email: 'hist@example.com',
        total_amount_vnd: 90000,
        status: 'cancelled',
      })
      .returning('*');

    await db('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: seededShowtimeId,
      seat_id: seatB1.id,
      price_vnd: 90000,
      is_active: false,
    });

    // Tạo hold ĐANG HIỆU LỰC trên ghế A2 và hold ĐÃ HẾT HẠN trên ghế A1
    await db('seat_holds').insert([
      {
        showtime_id: seededShowtimeId,
        seat_id: seatA2.id,
        hold_token: 'hold-active-a2',
        expires_at: new Date(Date.now() + 10 * 60 * 1000),
      },
      {
        showtime_id: seededShowtimeId,
        seat_id: seatA1.id,
        hold_token: 'hold-expired-a1',
        expires_at: new Date(Date.now() - 10 * 60 * 1000),
      },
    ]);

    // 1. Cố đổi loại ghế A2 đang có hold còn hiệu lực -> 409 SEAT_HELD và rollback toàn bộ (A1 cũng không đổi)
    const blockedByHold = await request(app)
      .put(`/api/v1/auditoriums/${auditoriumId}/seats/layout`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        seats: [
          { rowLabel: 'A', seatNumber: 1, seatType: 'vip', coupleGroup: null },
          { rowLabel: 'A', seatNumber: 2, seatType: 'vip', coupleGroup: null },
        ],
      });
    expect(blockedByHold.status).toBe(409);
    expect(blockedByHold.body.error.code).toBe('SEAT_HELD');

    const seatA1AfterRollback = await db('seats').where({ id: seatA1.id }).first();
    expect(seatA1AfterRollback.seat_type).toBe('standard');

    // 2. Layout mới giữ nguyên A2 (không thay đổi), nâng A1 (chỉ có hold đã hết hạn) lên VIP, bỏ B1 (có lịch sử booking) và bỏ B2 (không có lịch sử)
    const updatedLayout = await request(app)
      .put(`/api/v1/auditoriums/${auditoriumId}/seats/layout`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        seats: [
          { rowLabel: 'A', seatNumber: 1, seatType: 'vip', coupleGroup: null },
          { rowLabel: 'A', seatNumber: 2, seatType: 'standard', coupleGroup: null },
        ],
      });
    expect(updatedLayout.status).toBe(200);

    const finalSeats = await db('seats').where({ auditorium_id: auditoriumId });
    const finalById = new Map(finalSeats.map((s) => [s.id, s]));

    // A1 và A2 giữ nguyên UUID
    expect(finalById.get(seatA1.id)).toMatchObject({ seat_type: 'vip', is_active: true });
    expect(finalById.get(seatA2.id)).toMatchObject({ seat_type: 'standard', is_active: true });

    // B1 có lịch sử booking_seats (is_active = false) KHÔNG bị xóa mà chuyển is_active = false
    expect(finalById.get(seatB1.id)).toMatchObject({ id: seatB1.id, is_active: false });

    // B2 không có lịch sử booking và không có hold -> đã bị xóa sạch
    expect(finalById.has(seatB2.id)).toBe(false);

    // Không tự ý xóa bản ghi seat_holds hay booking_seats
    const [{ count: holdCount }] = await db('seat_holds').whereIn('seat_id', [seatA1.id, seatA2.id]).count('*');
    expect(Number(holdCount)).toBe(2);
    const [{ count: bookingSeatCount }] = await db('booking_seats').where({ seat_id: seatB1.id }).count('*');
    expect(Number(bookingSeatCount)).toBe(1);
  });

  it('cặp ghế đôi A1/A2 có lịch sử booking: bỏ A1 giữ A2 trả 409 SEAT_HAS_BOOKING_HISTORY + rollback; bỏ cả A1 và A2 giữ cả hai ở trạng thái inactive', async () => {
    const cinema = await db('cinemas').orderBy('id').first('id');
    const created = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        cinemaId: cinema.id,
        name: 'Phòng Couple History',
        format: '2D',
        rowCount: 2,
        colCount: 2,
        generateSeats: true,
        coupleRows: ['A'],
      });
    expect(created.status).toBe(201);
    const auditoriumId = created.body.data.id;

    const initialSeats = await db('seats').where({ auditorium_id: auditoriumId }).orderBy(['row_label', 'seat_number']);
    const seatA1 = initialSeats.find((s) => s.row_label === 'A' && s.seat_number === 1);
    const seatA2 = initialSeats.find((s) => s.row_label === 'A' && s.seat_number === 2);
    const seatB2 = initialSeats.find((s) => s.row_label === 'B' && s.seat_number === 2);
    expect(seatA1).toMatchObject({ seat_type: 'couple', couple_group: 'A-01', is_active: true });
    expect(seatA2).toMatchObject({ seat_type: 'couple', couple_group: 'A-01', is_active: true });

    // A1 có lịch sử booking (is_active = false); B2 chỉ có hold đã hết hạn (không có booking)
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'BK-COUPLE-001',
        showtime_id: seededShowtimeId,
        customer_name: 'Khách Ghế Đôi',
        customer_email: 'couple@example.com',
        total_amount_vnd: 180000,
        status: 'cancelled',
      })
      .returning('*');

    await db('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: seededShowtimeId,
      seat_id: seatA1.id,
      price_vnd: 180000,
      is_active: false,
    });

    await db('seat_holds').insert({
      showtime_id: seededShowtimeId,
      seat_id: seatB2.id,
      hold_token: 'hold-expired-b2',
      expires_at: new Date(Date.now() - 5 * 60 * 1000),
    });

    // 1. Layout mới bỏ A1 nhưng vẫn giữ A2 (đổi A2 sang standard) -> 409 SEAT_HAS_BOOKING_HISTORY + rollback hoàn toàn
    const splitCoupleRes = await request(app)
      .put(`/api/v1/auditoriums/${auditoriumId}/seats/layout`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        seats: [
          { rowLabel: 'A', seatNumber: 2, seatType: 'standard', coupleGroup: null },
          { rowLabel: 'B', seatNumber: 1, seatType: 'standard', coupleGroup: null },
        ],
      });
    expect(splitCoupleRes.status).toBe(409);
    expect(splitCoupleRes.body.error.code).toBe('SEAT_HAS_BOOKING_HISTORY');

    const seatsAfterRollback = await db('seats')
      .where({ auditorium_id: auditoriumId })
      .orderBy(['row_label', 'seat_number']);
    expect(seatsAfterRollback).toHaveLength(4);
    expect(seatsAfterRollback.find((s) => s.id === seatA1.id)).toMatchObject({
      id: seatA1.id,
      seat_type: 'couple',
      couple_group: 'A-01',
      is_active: true,
    });
    expect(seatsAfterRollback.find((s) => s.id === seatA2.id)).toMatchObject({
      id: seatA2.id,
      seat_type: 'couple',
      couple_group: 'A-01',
      is_active: true,
    });
    const [{ count: histAfterRollback }] = await db('booking_seats').where({ seat_id: seatA1.id }).count('*');
    expect(Number(histAfterRollback)).toBe(1);

    // 2. Layout mới bỏ CẢ A1, A2 và B2 (chỉ giữ B1):
    // - A1 và A2 đều được giữ nguyên UUID với is_active = false (bảo toàn cặp couple_group và lịch sử booking A1)
    // - B2 không có booking và chỉ có hold hết hạn -> bị xóa và hold hết hạn tự CASCADE theo FK
    const removePairRes = await request(app)
      .put(`/api/v1/auditoriums/${auditoriumId}/seats/layout`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        seats: [{ rowLabel: 'B', seatNumber: 1, seatType: 'standard', coupleGroup: null }],
      });
    expect(removePairRes.status).toBe(200);

    const seatsAfterPairRemoved = await db('seats').where({ auditorium_id: auditoriumId });
    const byId = new Map(seatsAfterPairRemoved.map((s) => [s.id, s]));

    expect(byId.get(seatA1.id)).toMatchObject({
      id: seatA1.id,
      seat_type: 'couple',
      couple_group: 'A-01',
      is_active: false,
    });
    expect(byId.get(seatA2.id)).toMatchObject({
      id: seatA2.id,
      seat_type: 'couple',
      couple_group: 'A-01',
      is_active: false,
    });
    expect(byId.has(seatB2.id)).toBe(false);

    const [{ count: histFinal }] = await db('booking_seats').where({ seat_id: seatA1.id }).count('*');
    expect(Number(histFinal)).toBe(1);

    const [{ count: expiredHoldAfterCascade }] = await db('seat_holds').where({ seat_id: seatB2.id }).count('*');
    expect(Number(expiredHoldAfterCascade)).toBe(0);
  });

  it('xác minh trực tiếp SQLSTATE và tên ràng buộc PostgreSQL của auditoriums, seats và booking_seats (FB-007)', async () => {
    const cinema = await db('cinemas').orderBy('id').first('id');
    const existingAud = await db('auditoriums').where({ cinema_id: cinema.id }).first();
    expect(existingAud).toBeTruthy();

    // 1. 23505 uq_auditoriums_cinema_name
    await expect(
      db('auditoriums').insert({
        cinema_id: cinema.id,
        name: existingAud.name,
        format: '2D',
        row_count: 5,
        col_count: 8,
      }),
    ).rejects.toMatchObject({
      code: '23505',
      constraint: 'uq_auditoriums_cinema_name',
    });

    // 2. 23503 fk_auditoriums_cinema_id
    await expect(
      db('auditoriums').insert({
        cinema_id: '99999999-9999-4999-8999-999999999999',
        name: 'Phòng Orphan',
        format: '2D',
        row_count: 5,
        col_count: 8,
      }),
    ).rejects.toMatchObject({
      code: '23503',
      constraint: 'fk_auditoriums_cinema_id',
    });

    // 3. 23514 ck_seats_couple_group (couple thiếu couple_group)
    await expect(
      db('seats').insert({
        auditorium_id: existingAud.id,
        row_label: 'Z',
        seat_number: 1,
        seat_type: 'couple',
        couple_group: null,
      }),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'ck_seats_couple_group',
    });

    // 4. 23505 uq_seats_auditorium_position
    const existingSeat = await db('seats').where({ auditorium_id: existingAud.id }).first();
    expect(existingSeat).toBeTruthy();
    await expect(
      db('seats').insert({
        auditorium_id: existingAud.id,
        row_label: existingSeat.row_label,
        seat_number: existingSeat.seat_number,
        seat_type: 'standard',
        couple_group: null,
      }),
    ).rejects.toMatchObject({
      code: '23505',
      constraint: 'uq_seats_auditorium_position',
    });

    // 5. 23503 fk_booking_seats_seat_id (ON DELETE RESTRICT bảo vệ lịch sử booking)
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'BK-FK-001',
        showtime_id: seededShowtimeId,
        customer_name: 'Khách Test FK',
        customer_email: 'fk@example.com',
        total_amount_vnd: 95000,
        status: 'cancelled',
      })
      .returning('*');

    await db('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: seededShowtimeId,
      seat_id: existingSeat.id,
      price_vnd: 95000,
      is_active: false,
    });

    await expect(db('seats').where({ id: existingSeat.id }).del()).rejects.toMatchObject({
      code: '23503',
      constraint: 'fk_booking_seats_seat_id',
    });
  });
});
