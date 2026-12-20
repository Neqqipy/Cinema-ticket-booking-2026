/**
 * Bảng `pricing_rules`: cấu hình giá vé động theo BR-04 (định dạng phòng, loại ghế, loại ngày, khung giờ).
 * `time_slot` dùng định danh snake_case linh hoạt (không hardcode 4 giá trị cố định) để mở rộng khung giờ
 * sau này; kiểm tra không chồng lấp khoảng `[start_time, end_time)` theo múi giờ `Asia/Ho_Chi_Minh`
 * được thực hiện ở tầng service (Issue #20).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('pricing_rules', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_pricing_rules' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.string('name', 150).notNullable();
    t.string('format', 10).notNullable();
    t.string('seat_type', 20).notNullable();
    t.string('day_type', 20).notNullable();
    t.string('time_slot', 30).notNullable();
    t.time('start_time').notNullable();
    t.time('end_time').notNullable();
    t.integer('price_vnd').notNullable();
    t.integer('priority').notNullable().defaultTo(0);
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.unique(['format', 'seat_type', 'day_type', 'time_slot'], { indexName: 'uq_pricing_rules_slot' });
    t.check("format IN ('2D', '3D', 'IMAX')", [], 'ck_pricing_rules_format');
    t.check("seat_type IN ('standard', 'vip', 'couple')", [], 'ck_pricing_rules_seat_type');
    t.check("day_type IN ('weekday', 'weekend')", [], 'ck_pricing_rules_day_type');
    t.check("time_slot ~ '^[a-z][a-z0-9_]*$'", [], 'ck_pricing_rules_time_slot_format');
    t.check('start_time < end_time', [], 'ck_pricing_rules_time_range');
    t.check('price_vnd >= 0', [], 'ck_pricing_rules_price_vnd');
    t.index(['is_active', 'format', 'seat_type', 'day_type'], 'idx_pricing_rules_lookup');
  });

  await knex.raw(`
    CREATE TRIGGER trg_pricing_rules_set_updated_at
    BEFORE UPDATE ON pricing_rules
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('pricing_rules');
}
