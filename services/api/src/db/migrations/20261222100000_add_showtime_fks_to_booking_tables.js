/**
 * Bổ sung 3 khóa ngoại `showtime_id` tham chiếu `showtimes(id)` cho các bảng đặt vé
 * (`seat_holds`, `bookings`, `booking_seats`) sau khi bảng `showtimes` được tạo ở Issue #17:
 * - `seat_holds.showtime_id`: `ON DELETE CASCADE` (suất chiếu bị xóa thì hold tạm tự xóa theo).
 * - `bookings.showtime_id`: `ON DELETE RESTRICT` (chặn xóa suất chiếu đã phát sinh đơn đặt vé).
 * - `booking_seats.showtime_id`: `ON DELETE RESTRICT` (bảo toàn lịch sử ghế đã đặt).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.alterTable('seat_holds', (t) => {
    t.foreign('showtime_id', 'fk_seat_holds_showtime_id').references('id').inTable('showtimes').onDelete('CASCADE');
  });

  await knex.schema.alterTable('bookings', (t) => {
    t.foreign('showtime_id', 'fk_bookings_showtime_id').references('id').inTable('showtimes').onDelete('RESTRICT');
  });

  await knex.schema.alterTable('booking_seats', (t) => {
    t.foreign('showtime_id', 'fk_booking_seats_showtime_id').references('id').inTable('showtimes').onDelete('RESTRICT');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.alterTable('booking_seats', (t) => {
    t.dropForeign(['showtime_id'], 'fk_booking_seats_showtime_id');
  });

  await knex.schema.alterTable('bookings', (t) => {
    t.dropForeign(['showtime_id'], 'fk_bookings_showtime_id');
  });

  await knex.schema.alterTable('seat_holds', (t) => {
    t.dropForeign(['showtime_id'], 'fk_seat_holds_showtime_id');
  });
}
