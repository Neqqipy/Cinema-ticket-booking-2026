/**
 * Bảng `booking_seats`: chi tiết từng ghế thuộc một đơn đặt vé.
 * Dùng Partial Unique Index `uq_booking_seats_active_showtime_seat` trên `(showtime_id, seat_id)
 * WHERE is_active = true` để chặn tuyệt đối đặt trùng 1 ghế trong cùng suất chiếu;
 * khi hủy/hết hạn đơn đặt vé chỉ cần đặt `is_active = false` để nhả ghế mà vẫn giữ lịch sử.
 * `showtime_id` hiện chưa gắn khóa ngoại; TV4 sẽ bổ sung `fk_booking_seats_showtime_id`
 * khi tạo bảng `showtimes` (Issue #17).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('booking_seats', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_booking_seats' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('booking_id').notNullable();
    t.uuid('showtime_id').notNullable();
    t.uuid('seat_id')
      .notNullable()
      .references('id')
      .inTable('seats')
      .onDelete('RESTRICT')
      .withKeyName('fk_booking_seats_seat_id');
    t.integer('price_vnd').notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    // Khóa ngoại kép bảo đảm `booking_seats.showtime_id` luôn khớp `bookings.showtime_id` của đơn cha.
    t.foreign(['booking_id', 'showtime_id'], 'fk_booking_seats_booking_showtime')
      .references(['id', 'showtime_id'])
      .inTable('bookings')
      .onDelete('CASCADE');
    t.unique(['booking_id', 'seat_id'], { indexName: 'uq_booking_seats_booking_seat' });
    t.check('price_vnd >= 0', [], 'ck_booking_seats_price_vnd');
    t.index(['booking_id'], 'idx_booking_seats_booking_id');
    t.index(['showtime_id'], 'idx_booking_seats_showtime_id');
  });

  await knex.raw(`
    CREATE UNIQUE INDEX uq_booking_seats_active_showtime_seat
    ON booking_seats (showtime_id, seat_id)
    WHERE is_active = true;
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('booking_seats');
}
