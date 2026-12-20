/**
 * Bảng `cinemas`: danh mục cụm rạp thuộc chuỗi CinemaVN.
 * Đồng thời bổ sung khóa ngoại `fk_users_cinema_id` từ `users.cinema_id` (đã tạo ở Issue #8)
 * tham chiếu tới `cinemas.id` với `ON DELETE SET NULL`.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('cinemas', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_cinemas' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.string('name', 150).notNullable();
    t.string('slug', 150).notNullable().unique({ indexName: 'uq_cinemas_slug' });
    t.text('address').notNullable();
    t.string('city', 100).notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.check("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", [], 'ck_cinemas_slug_format');
    t.index(['is_active', 'city'], 'idx_cinemas_active_city');
  });

  await knex.raw(`
    CREATE TRIGGER trg_cinemas_set_updated_at
    BEFORE UPDATE ON cinemas
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);

  await knex.schema.alterTable('users', (t) => {
    t.foreign('cinema_id', 'fk_users_cinema_id').references('id').inTable('cinemas').onDelete('SET NULL');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.dropForeign('cinema_id', 'fk_users_cinema_id');
  });
  await knex.schema.dropTable('cinemas');
}
