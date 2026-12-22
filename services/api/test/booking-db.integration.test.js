import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDb } from '../src/db/knex.js';

/**
 * Kiểm thử tích hợp migration các bảng đặt vé (`seat_holds`, `bookings`, `booking_seats`,
 * `booking_concessions`, `processed_webhook_events`) trên PostgreSQL 17 thật.
 * Local không cấu hình `TEST_CORE_DATABASE_URL` sẽ tự động skip.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!DB_URL)('Booking DB migrations & constraints (PostgreSQL 17)', () => {
  let db;

  beforeAll(() => {
    db = createDb(DB_URL, { pool: { max: 2 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');
  });

  beforeEach(async () => {
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('chống giữ trùng 1 ghế trong cùng suất chiếu trên seat_holds', async () => {
    const [showtime1, showtime2] = await db('showtimes').orderBy('starts_at').limit(2).select('id');
    const seat = await db('seats').first('id');
    const customer = await db('users').where({ role: 'customer' }).first('id');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await db('seat_holds').insert({
      showtime_id: showtime1.id,
      seat_id: seat.id,
      hold_token: 'hold-token-001',
      user_id: customer.id,
      expires_at: expiresAt,
    });

    // Người khác giữ cùng ghế trong cùng suất chiếu phải bị chặn bởi uq_seat_holds_showtime_seat
    await expect(
      db('seat_holds').insert({
        showtime_id: showtime1.id,
        seat_id: seat.id,
        hold_token: 'hold-token-002',
        user_id: null,
        expires_at: expiresAt,
      }),
    ).rejects.toThrow(/uq_seat_holds_showtime_seat/);

    // Cùng ghế nhưng khác suất chiếu vẫn giữ được bình thường
    await expect(
      db('seat_holds').insert({
        showtime_id: showtime2.id,
        seat_id: seat.id,
        hold_token: 'hold-token-003',
        user_id: null,
        expires_at: expiresAt,
      }),
    ).resolves.toBeDefined();

    // Suất chiếu không tồn tại phải bị chặn bởi fk_seat_holds_showtime_id
    await expect(
      db('seat_holds').insert({
        showtime_id: randomUUID(),
        seat_id: seat.id,
        hold_token: 'hold-token-004',
        user_id: null,
        expires_at: expiresAt,
      }),
    ).rejects.toThrow(/fk_seat_holds_showtime_id/);
  });

  it('chống đặt trùng 1 ghế khi is_active = true và nhả ghế an toàn khi hủy đơn (is_active = false)', async () => {
    const [showtime1, showtime2] = await db('showtimes').orderBy('starts_at').limit(2).select('id');
    const showtimeId = showtime1.id;
    const seat = await db('seats').first('id');
    const customer = await db('users').where({ role: 'customer' }).first('id');

    const [booking1] = await db('bookings')
      .insert({
        booking_code: 'CVN-2026-0001',
        user_id: customer.id,
        showtime_id: showtimeId,
        customer_name: 'Nguyễn Văn An',
        customer_email: 'customer01@cinemavn.demo',
        customer_phone: '0901000004',
        total_amount_vnd: 95000,
        status: 'confirmed',
      })
      .returning(['id']);

    const [booking2] = await db('bookings')
      .insert({
        booking_code: 'CVN-2026-0002',
        user_id: null, // Guest Checkout
        showtime_id: showtimeId,
        customer_name: 'Khách Vãng Lai',
        customer_email: 'guest@example.com',
        customer_phone: '0912345678',
        total_amount_vnd: 95000,
        status: 'pending_payment',
      })
      .returning(['id']);

    await db('booking_seats').insert({
      booking_id: booking1.id,
      showtime_id: showtimeId,
      seat_id: seat.id,
      price_vnd: 95000,
      is_active: true,
    });

    // Đơn thứ 2 đặt trùng ghế đang active phải bị chặn bởi Partial Unique Index
    await expect(
      db('booking_seats').insert({
        booking_id: booking2.id,
        showtime_id: showtimeId,
        seat_id: seat.id,
        price_vnd: 95000,
        is_active: true,
      }),
    ).rejects.toThrow(/uq_booking_seats_active_showtime_seat/);

    // Chèn booking_seats có showtime_id lệch với đơn cha phải bị chặn bởi FK kép
    await expect(
      db('booking_seats').insert({
        booking_id: booking2.id,
        showtime_id: showtime2.id,
        seat_id: seat.id,
        price_vnd: 95000,
        is_active: true,
      }),
    ).rejects.toThrow(/fk_booking_seats_booking_showtime/);

    // Hủy đơn 1 -> đặt is_active = false để nhả ghế mà vẫn giữ lịch sử đơn cũ
    await db('bookings').where({ id: booking1.id }).update({ status: 'cancelled' });
    await db('booking_seats').where({ booking_id: booking1.id }).update({ is_active: false });

    // Đơn 2 đặt lại đúng ghế đó phải thành công
    await expect(
      db('booking_seats').insert({
        booking_id: booking2.id,
        showtime_id: showtimeId,
        seat_id: seat.id,
        price_vnd: 95000,
        is_active: true,
      }),
    ).resolves.toBeDefined();

    // Cả lịch sử ghế đơn 1 lẫn ghế mới đơn 2 đều tồn tại
    const [{ count }] = await db('booking_seats').where({ showtime_id: showtimeId, seat_id: seat.id }).count('*');
    expect(Number(count)).toBe(2);
  });

  it('kiểm tra trigger updated_at trên bookings, ràng buộc booking_concessions và processed_webhook_events', async () => {
    const showtime = await db('showtimes').first('id');
    const showtimeId = showtime.id;
    const [concession1, concession2] = await db('concessions').orderBy('code').limit(2).select('id');
    const baseline = new Date('2020-01-01T00:00:00Z');

    const [booking] = await db('bookings')
      .insert({
        booking_code: 'CVN-2026-0003',
        user_id: null,
        showtime_id: showtimeId,
        customer_name: 'Trần Khách',
        customer_email: 'khach@example.com',
        total_amount_vnd: 89000,
        status: 'pending_payment',
        created_at: baseline,
        updated_at: baseline,
      })
      .returning(['id', 'updated_at']);

    await db('bookings').where({ id: booking.id }).update({ status: 'confirmed' });
    const updatedBooking = await db('bookings').where({ id: booking.id }).first('updated_at');
    expect(new Date(updatedBooking.updated_at).getTime()).toBeGreaterThan(baseline.getTime());

    // booking_concessions hợp lệ và chặn quantity <= 0 (dùng concession khác để kiểm tra đúng CHECK)
    await db('booking_concessions').insert({
      booking_id: booking.id,
      concession_id: concession1.id,
      quantity: 2,
      unit_price_vnd: 89000,
    });
    await expect(
      db('booking_concessions').insert({
        booking_id: booking.id,
        concession_id: concession2.id,
        quantity: 0,
        unit_price_vnd: 89000,
      }),
    ).rejects.toThrow(/ck_booking_concessions_quantity/);

    // processed_webhook_events chặn event_id trùng lặp (idempotent)
    await db('processed_webhook_events').insert({ event_id: 'evt_pay_001' });
    await expect(db('processed_webhook_events').insert({ event_id: 'evt_pay_001' })).rejects.toThrow(
      /pk_processed_webhook_events/,
    );
  });

  it('rollback sạch các bảng đặt vé rồi migrate:latest lại thành công', async () => {
    await db.migrate.rollback(undefined, true);
    const remaining = await db('pg_tables').where({ schemaname: 'public' }).whereNot('tablename', 'like', 'knex_%');
    expect(remaining).toHaveLength(0);

    await db.migrate.latest();
    const tables = await db('pg_tables').where({ schemaname: 'public' }).pluck('tablename');
    expect(tables).toEqual(
      expect.arrayContaining([
        'seat_holds',
        'bookings',
        'booking_seats',
        'booking_concessions',
        'processed_webhook_events',
      ]),
    );
  });
});
