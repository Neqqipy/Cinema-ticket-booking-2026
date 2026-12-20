/**
 * Bảng `concessions`: danh mục sản phẩm / combo bắp nước bán kèm khi đặt vé.
 * Cột `code` (UNIQUE) là khóa tự nhiên bổ sung giúp seed chạy lại idempotent mà không
 * ghi đè tên/giá mà Admin đã chỉnh sửa.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('concessions', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_concessions' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.string('code', 50).notNullable().unique({ indexName: 'uq_concessions_code' });
    t.string('name', 150).notNullable();
    t.text('description').notNullable().defaultTo('');
    t.integer('price_vnd').notNullable();
    t.text('image_url');
    t.boolean('is_available').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.check("code ~ '^[A-Z0-9][A-Z0-9_]*$'", [], 'ck_concessions_code_format');
    t.check('price_vnd >= 0', [], 'ck_concessions_price_vnd');
    t.index(['is_available'], 'idx_concessions_available');
  });

  await knex.raw(`
    CREATE TRIGGER trg_concessions_set_updated_at
    BEFORE UPDATE ON concessions
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('concessions');
}
