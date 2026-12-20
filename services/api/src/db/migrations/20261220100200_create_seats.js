/**
 * Bảng `seats`: ma trận ghế của từng phòng chiếu (`auditorium_id`).
 * Ràng buộc ở CSDL bảo đảm chỉ ghế `couple` mới có `couple_group` không rỗng;
 * quy tắc đúng 2 ghế liền kề cùng hàng mỗi nhóm `couple_group` và quy tắc BR-01
 * được kiểm soát ở tầng seed (#6), API sơ đồ ghế (#15) và validator đặt vé (#22).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('seats', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_seats' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('auditorium_id')
      .notNullable()
      .references('id')
      .inTable('auditoriums')
      .onDelete('CASCADE')
      .withKeyName('fk_seats_auditorium_id');
    t.string('row_label', 4).notNullable();
    t.integer('seat_number').notNullable();
    t.string('seat_type', 20).notNullable().defaultTo('standard');
    t.string('couple_group', 20);
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.unique(['auditorium_id', 'row_label', 'seat_number'], { indexName: 'uq_seats_auditorium_position' });
    t.check("row_label ~ '^[A-Z]{1,2}$'", [], 'ck_seats_row_label');
    t.check('seat_number >= 1 AND seat_number <= 40', [], 'ck_seats_seat_number');
    t.check("seat_type IN ('standard', 'vip', 'couple')", [], 'ck_seats_seat_type');
    t.check(
      "(seat_type = 'couple' AND couple_group IS NOT NULL AND length(btrim(couple_group)) > 0) OR (seat_type <> 'couple' AND couple_group IS NULL)",
      [],
      'ck_seats_couple_group',
    );
    t.index(['auditorium_id', 'is_active'], 'idx_seats_auditorium_active');
  });

  await knex.raw(`
    CREATE INDEX idx_seats_auditorium_couple_group
    ON seats (auditorium_id, couple_group)
    WHERE couple_group IS NOT NULL;
  `);

  await knex.raw(`
    CREATE TRIGGER trg_seats_set_updated_at
    BEFORE UPDATE ON seats
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('seats');
}
