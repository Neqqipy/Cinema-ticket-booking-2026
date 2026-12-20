/**
 * Bảng `genres`: danh mục thể loại phim.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('genres', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_genres' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.string('name', 100).notNullable().unique({ indexName: 'uq_genres_name' });
    t.string('slug', 100).notNullable().unique({ indexName: 'uq_genres_slug' });
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.check("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", [], 'ck_genres_slug_format');
  });

  await knex.raw(`
    CREATE TRIGGER trg_genres_set_updated_at
    BEFORE UPDATE ON genres
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('genres');
}
