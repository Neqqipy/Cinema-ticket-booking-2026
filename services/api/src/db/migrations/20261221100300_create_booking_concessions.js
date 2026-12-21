/**
 * Bảng `booking_concessions`: danh sách combo bắp nước mua kèm trong một đơn đặt vé.
 * Lưu `unit_price_vnd` tại thời điểm đặt để giá lịch sử không bị ảnh hưởng khi Admin đổi bảng giá.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('booking_concessions', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_booking_concessions' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('booking_id')
      .notNullable()
      .references('id')
      .inTable('bookings')
      .onDelete('CASCADE')
      .withKeyName('fk_booking_concessions_booking_id');
    t.uuid('concession_id')
      .notNullable()
      .references('id')
      .inTable('concessions')
      .onDelete('RESTRICT')
      .withKeyName('fk_booking_concessions_concession_id');
    t.integer('quantity').notNullable();
    t.integer('unit_price_vnd').notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.unique(['booking_id', 'concession_id'], { indexName: 'uq_booking_concessions_booking_item' });
    t.check('quantity > 0', [], 'ck_booking_concessions_quantity');
    t.check('unit_price_vnd >= 0', [], 'ck_booking_concessions_unit_price_vnd');
    t.index(['booking_id'], 'idx_booking_concessions_booking_id');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('booking_concessions');
}
