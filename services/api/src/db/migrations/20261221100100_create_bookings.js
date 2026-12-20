/**
 * Bảng `bookings`: đơn đặt vé của cả Khách hàng đăng nhập (`user_id`) và Khách vãng lai
 * (`user_id IS NULL`, tra cứu qua `booking_code`).
 * `showtime_id` hiện chưa gắn khóa ngoại; TV4 sẽ bổ sung `fk_bookings_showtime_id`
 * khi tạo bảng `showtimes` (Issue #17).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('bookings', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_bookings' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.string('booking_code', 32).notNullable().unique({ indexName: 'uq_bookings_booking_code' });
    t.uuid('user_id').references('id').inTable('users').onDelete('SET NULL').withKeyName('fk_bookings_user_id');
    t.uuid('showtime_id').notNullable();
    t.string('customer_name', 100).notNullable();
    t.string('customer_email', 254).notNullable();
    t.string('customer_phone', 20);
    t.integer('total_amount_vnd').notNullable();
    t.string('status', 20).notNullable().defaultTo('pending_payment');
    t.timestamp('checked_in_at', { useTz: true });
    t.uuid('checked_in_by')
      .references('id')
      .inTable('users')
      .onDelete('SET NULL')
      .withKeyName('fk_bookings_checked_in_by');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.unique(['id', 'showtime_id'], { indexName: 'uq_bookings_id_showtime' });
    t.check("booking_code ~ '^[A-Z0-9-]+$'", [], 'ck_bookings_booking_code_format');
    t.check("status IN ('pending_payment', 'confirmed', 'cancelled', 'expired')", [], 'ck_bookings_status');
    t.check('total_amount_vnd >= 0', [], 'ck_bookings_total_amount_vnd');
    t.index(['user_id'], 'idx_bookings_user_id');
    t.index(['showtime_id', 'status'], 'idx_bookings_showtime_status');
    t.index(['status'], 'idx_bookings_status');
  });

  await knex.raw(`
    CREATE TRIGGER trg_bookings_set_updated_at
    BEFORE UPDATE ON bookings
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('bookings');
}
