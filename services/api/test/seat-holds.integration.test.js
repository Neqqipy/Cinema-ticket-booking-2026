import { performance } from 'node:perf_hooks';
import { ErrorResponseSchema } from '@cinema/shared-schemas';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createSeatHoldsService } from '../src/modules/seat-holds/seat-holds.service.js';

/**
 * Kiểm thử tích hợp trạng thái ghế & giữ ghế tạm thời TTL trên PostgreSQL 17 thật:
 * - Tốc độ GET /api/v1/showtimes/:id/seats < 100ms và tự loại trừ seat_holds quá hạn.
 * - Race condition: 2 request đồng thời giữ cùng 1 ghế -> đúng 1 request 201, 1 request 409.
 * - Quy tắc BR-01 (ghế lẻ, cặp ghế đôi, giới hạn ghế) và giải phóng ghế theo holdToken.
 * Local không cấu hình `TEST_CORE_DATABASE_URL` sẽ tự động skip.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!DB_URL)('Seat status & TTL holds API (PostgreSQL 17)', () => {
  let db;
  let app;
  let onSaleShowtime;
  let rowASeats;

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { max: 8 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();

    // Đảm bảo luôn có suất chiếu on_sale trong tương lai khi dữ liệu seed cố định đã qua thời điểm chạy test
    const futureShowtime = await db('showtimes')
      .where({ status: 'on_sale' })
      .andWhere('starts_at', '>', new Date())
      .first('id');

    if (!futureShowtime) {
      const targetShowtime = await db('showtimes')
        .where({ status: 'on_sale' })
        .orderBy('starts_at', 'desc')
        .first('id', 'starts_at', 'ends_at');

      if (!targetShowtime) {
        throw new Error('Không tìm thấy suất chiếu on_sale trong dữ liệu seed');
      }

      const durationMs = new Date(targetShowtime.ends_at).getTime() - new Date(targetShowtime.starts_at).getTime();
      const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const endsAt = new Date(startsAt.getTime() + durationMs);

      await db('showtimes').where({ id: targetShowtime.id }).update({
        starts_at: startsAt,
        ends_at: endsAt,
      });
    }
  });

  beforeEach(async () => {
    await db('seat_holds').del();
    await db('booking_seats').del();
    await db('bookings').del();

    // Lấy 1 suất chiếu đang mở bán trong tương lai
    onSaleShowtime = await db('showtimes')
      .where({ status: 'on_sale' })
      .andWhere('starts_at', '>', new Date())
      .orderBy('starts_at', 'asc')
      .first('id', 'auditorium_id');

    rowASeats = await db('seats')
      .where({ auditorium_id: onSaleShowtime.auditorium_id, row_label: 'A' })
      .orderBy('seat_number', 'asc')
      .select('id', 'row_label', 'seat_number', 'seat_type', 'is_active');

    const seatHoldsService = createSeatHoldsService({
      db,
      ttlSeconds: 420,
      maxSeatsPerSession: 8,
    });

    app = createApp({
      seatHoldsService,
      seatHoldRateLimitMax: 100,
      seatHoldRateLimitWindowMs: 60000,
      seatHoldNewSessionRateLimitMax: 100,
    });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('GET /api/v1/showtimes/:id/seats phản hồi < 100ms, đúng trạng thái và tự loại trừ hold đã quá hạn', async () => {
    const expiredSeat = rowASeats[0];
    const activeHeldSeat = rowASeats[1];
    const bookedSeat = rowASeats[2];
    const myToken = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

    // Chèn 1 hold đã quá hạn (phải bị loại trừ -> available) và 1 hold còn hạn (-> held, heldByMe = true)
    await db('seat_holds').insert([
      {
        showtime_id: onSaleShowtime.id,
        seat_id: expiredSeat.id,
        hold_token: 'expired-hold-token-000000000000',
        expires_at: new Date(Date.now() - 60 * 1000),
      },
      {
        showtime_id: onSaleShowtime.id,
        seat_id: activeHeldSeat.id,
        hold_token: myToken,
        expires_at: new Date(Date.now() + 5 * 60 * 1000),
      },
    ]);

    // Chèn 1 đơn đặt vé đã giữ ghế bookedSeat
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-2026-9901',
        showtime_id: onSaleShowtime.id,
        customer_name: 'Khách Kiểm Thử',
        customer_email: 'test@example.com',
        total_amount_vnd: 95000,
        status: 'confirmed',
      })
      .returning(['id']);

    await db('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: onSaleShowtime.id,
      seat_id: bookedSeat.id,
      price_vnd: 95000,
      is_active: true,
    });

    // Warm-up kết nối pool rồi đo median qua 5 lần gọi liên tiếp để tránh flaky trên máy chậm
    await request(app).get(`/api/v1/showtimes/${onSaleShowtime.id}/seats`);

    const durations = [];
    let res;
    for (let i = 0; i < 5; i += 1) {
      const startMs = performance.now();
      res = await request(app).get(`/api/v1/showtimes/${onSaleShowtime.id}/seats`).set('X-Hold-Token', myToken);
      durations.push(performance.now() - startMs);
    }
    durations.sort((a, b) => a - b);
    const medianMs = durations[Math.floor(durations.length / 2)];

    expect(res.status).toBe(200);
    expect(medianMs).toBeLessThan(100);

    const byId = new Map(res.body.data.seats.map((s) => [s.id, s]));
    expect(byId.get(expiredSeat.id)).toMatchObject({ status: 'available', heldByMe: false });
    expect(byId.get(activeHeldSeat.id)).toMatchObject({ status: 'held', heldByMe: true });
    expect(byId.get(bookedSeat.id)).toMatchObject({ status: 'booked', heldByMe: false });
    expect(res.body.data.summary.held).toBe(1);
    expect(res.body.data.summary.booked).toBe(1);
  });

  it('race condition: bắn đồng thời 2 request giữ cùng 1 ghế -> chỉ 1 thành công (201) và 1 trả 409', async () => {
    const targetSeat = rowASeats[0]; // A1 (đầu hàng, hợp lệ theo BR-01)

    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/v1/holds')
        .send({ showtimeId: onSaleShowtime.id, seatIds: [targetSeat.id] }),
      request(app)
        .post('/api/v1/holds')
        .send({ showtimeId: onSaleShowtime.id, seatIds: [targetSeat.id] }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const conflictRes = res1.status === 409 ? res1 : res2;
    expect(conflictRes.body.error.code).toBe('SEAT_ALREADY_HELD');

    const heldRows = await db('seat_holds').where({ showtime_id: onSaleShowtime.id, seat_id: targetSeat.id });
    expect(heldRows).toHaveLength(1);
  });

  it('cho phép giữ lại ghế khi hold cũ đã quá hạn TTL, và nhả ghế tức thì qua DELETE /api/v1/holds/:holdToken', async () => {
    const targetSeat = rowASeats[0];

    await db('seat_holds').insert({
      showtime_id: onSaleShowtime.id,
      seat_id: targetSeat.id,
      hold_token: 'old-expired-token-12345678901234',
      expires_at: new Date(Date.now() - 5000),
    });

    const holdRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [targetSeat.id] });

    expect(holdRes.status).toBe(201);
    const { holdToken } = holdRes.body.data;
    expect(holdToken).toMatch(/^[a-f0-9]{64}$/);

    // Nhả ghế bằng DELETE -> trạng thái ghế lập tức trở về available
    const releaseRes = await request(app).delete(`/api/v1/holds/${holdToken}?showtimeId=${onSaleShowtime.id}`);
    expect(releaseRes.status).toBe(204);

    const seatsRes = await request(app).get(`/api/v1/showtimes/${onSaleShowtime.id}/seats`);
    const seatState = seatsRes.body.data.seats.find((s) => s.id === targetSeat.id);
    expect(seatState.status).toBe('available');
  });

  it('chặn vi phạm BR-01 (để trống 1 ghế lẻ ở đầu hàng) và giới hạn số ghế tối đa mỗi phiên', async () => {
    // Chọn A2-A3 để trống đúng 1 ghế lẻ A1 ở đầu hàng -> 422 SEAT_RULE_VIOLATION
    const orphanRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [rowASeats[1].id, rowASeats[2].id] });

    expect(orphanRes.status).toBe(422);
    expect(orphanRes.body.error.code).toBe('SEAT_RULE_VIOLATION');

    // Chọn vượt quá 8 ghế -> 422 MAX_SEATS_EXCEEDED
    const nineSeats = await db('seats')
      .where({ auditorium_id: onSaleShowtime.auditorium_id, is_active: true })
      .orderBy([
        { column: 'row_label', order: 'asc' },
        { column: 'seat_number', order: 'asc' },
      ])
      .limit(9)
      .pluck('id');

    const maxRes = await request(app).post('/api/v1/holds').send({ showtimeId: onSaleShowtime.id, seatIds: nineSeats });

    expect(maxRes.status).toBe(422);
    expect(maxRes.body.error.code).toBe('MAX_SEATS_EXCEEDED');
    expect(() => ErrorResponseSchema.parse(orphanRes.body)).not.toThrow();
    expect(() => ErrorResponseSchema.parse(maxRes.body)).not.toThrow();
  });

  it('chặn giữ ghế đã bán (409 SEAT_ALREADY_BOOKED), ghế bảo trì (409 SEAT_UNAVAILABLE) và thay thế ghế khi cùng holdToken', async () => {
    const seatA1 = rowASeats[0];
    const seatA2 = rowASeats[1];
    const seatA3 = rowASeats[2];
    const seatA4 = rowASeats[3];

    // Giữ A1-A2 trước
    const firstHold = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [seatA1.id, seatA2.id] });
    expect(firstHold.status).toBe(201);
    const { holdToken } = firstHold.body.data;

    // Đổi sang giữ A3-A4 bằng cùng holdToken -> A1-A2 phải được tự động nhả
    const replacedHold = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [seatA3.id, seatA4.id], holdToken });
    expect(replacedHold.status).toBe(201);
    const remainingHeld = await db('seat_holds').where({ showtime_id: onSaleShowtime.id, hold_token: holdToken });
    expect(remainingHeld.map((r) => r.seat_id).sort()).toEqual([seatA3.id, seatA4.id].sort());

    // Đánh dấu A1 đã bán -> thử giữ A1 trả 409 SEAT_ALREADY_BOOKED khớp ErrorResponseSchema
    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-2026-9902',
        showtime_id: onSaleShowtime.id,
        customer_name: 'Khách Đã Mua',
        customer_email: 'booked@example.com',
        total_amount_vnd: 95000,
        status: 'confirmed',
      })
      .returning(['id']);
    await db('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: onSaleShowtime.id,
      seat_id: seatA1.id,
      price_vnd: 95000,
      is_active: true,
    });

    const bookedRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [seatA1.id] });
    expect(bookedRes.status).toBe(409);
    expect(bookedRes.body.error.code).toBe('SEAT_ALREADY_BOOKED');
    expect(() => ErrorResponseSchema.parse(bookedRes.body)).not.toThrow();

    // Đặt A2 sang bảo trì -> thử giữ A2 trả 409 SEAT_UNAVAILABLE
    await db('seats').where({ id: seatA2.id }).update({ is_active: false });
    const inactiveRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [seatA2.id] });
    expect(inactiveRes.status).toBe(409);
    expect(inactiveRes.body.error.code).toBe('SEAT_UNAVAILABLE');
    expect(() => ErrorResponseSchema.parse(inactiveRes.body)).not.toThrow();

    // Khôi phục is_active cho A2
    await db('seats').where({ id: seatA2.id }).update({ is_active: true });
  });

  it('từ chối holdToken tự bịa hoặc đã hết hạn bằng 409 HOLD_SESSION_NOT_FOUND và không tạo bản ghi giữ ghế', async () => {
    const seatA1 = rowASeats[0];

    // 1. Token ngẫu nhiên chưa từng được server cấp
    const forgedToken = 'ffffffffffffffffffffffffffffffff';
    const forgedRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [seatA1.id], holdToken: forgedToken });

    expect(forgedRes.status).toBe(409);
    expect(forgedRes.body.error.code).toBe('HOLD_SESSION_NOT_FOUND');
    expect(() => ErrorResponseSchema.parse(forgedRes.body)).not.toThrow();

    // 2. Token đã tồn tại nhưng quá hạn expires_at
    const expiredToken = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
    await db('seat_holds').insert({
      showtime_id: onSaleShowtime.id,
      seat_id: seatA1.id,
      hold_token: expiredToken,
      expires_at: new Date(Date.now() - 10_000),
    });

    const expiredRes = await request(app)
      .post('/api/v1/holds')
      .send({ showtimeId: onSaleShowtime.id, seatIds: [seatA1.id], holdToken: expiredToken });

    expect(expiredRes.status).toBe(409);
    expect(expiredRes.body.error.code).toBe('HOLD_SESSION_NOT_FOUND');
    expect(() => ErrorResponseSchema.parse(expiredRes.body)).not.toThrow();

    // Không có hold còn hạn nào được tạo cho A1
    const activeHolds = await db('seat_holds')
      .where({ showtime_id: onSaleShowtime.id, seat_id: seatA1.id })
      .andWhere('expires_at', '>', new Date());
    expect(activeHolds).toHaveLength(0);
  });
});
