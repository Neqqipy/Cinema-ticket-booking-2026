/**
 * Bảng `seat_holds`: giữ ghế tạm thời theo TTL (Task #21) chống race condition khi nhiều người
 * chọn cùng 1 ghế trong cùng suất chiếu.
 * `showtime_id` hiện chưa gắn khóa ngoại; TV4 sẽ bổ sung `fk_seat_holds_showtime_id`
 * khi tạo bảng `showtimes` (Issue #17).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('seat_holds', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_seat_holds' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('showtime_id').notNullable();
    t.uuid('seat_id')
      .notNullable()
      .references('id')
      .inTable('seats')
      .onDelete('CASCADE')
      .withKeyName('fk_seat_holds_seat_id');
    t.string('hold_token', 128).notNullable();
    t.uuid('user_id').references('id').inTable('users').onDelete('SET NULL').withKeyName('fk_seat_holds_user_id');
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.unique(['showtime_id', 'seat_id'], { indexName: 'uq_seat_holds_showtime_seat' });
    t.check('length(btrim(hold_token)) > 0', [], 'ck_seat_holds_hold_token');
    t.index(['showtime_id', 'expires_at'], 'idx_seat_holds_showtime_expires');
    t.index(['expires_at'], 'idx_seat_holds_expires_at');
    t.index(['hold_token'], 'idx_seat_holds_hold_token');
    t.index(['user_id'], 'idx_seat_holds_user_id');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('seat_holds');
}
