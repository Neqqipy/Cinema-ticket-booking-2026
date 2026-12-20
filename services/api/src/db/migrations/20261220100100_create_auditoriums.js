/**
 * Bảng `auditoriums`: phòng chiếu thuộc một cụm rạp (`cinema_id`),
 * hỗ trợ định dạng `2D`, `3D`, `IMAX` và kích thước sơ đồ ghế `row_count × col_count`.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('auditoriums', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_auditoriums' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('cinema_id')
      .notNullable()
      .references('id')
      .inTable('cinemas')
      .onDelete('RESTRICT')
      .withKeyName('fk_auditoriums_cinema_id');
    t.string('name', 100).notNullable();
    t.string('format', 10).notNullable();
    t.integer('row_count').notNullable();
    t.integer('col_count').notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.unique(['cinema_id', 'name'], { indexName: 'uq_auditoriums_cinema_name' });
    t.check("format IN ('2D', '3D', 'IMAX')", [], 'ck_auditoriums_format');
    t.check(
      'row_count >= 1 AND row_count <= 26 AND col_count >= 1 AND col_count <= 40',
      [],
      'ck_auditoriums_dimensions',
    );
    t.index(['cinema_id', 'is_active'], 'idx_auditoriums_cinema_active');
  });

  await knex.raw(`
    CREATE TRIGGER trg_auditoriums_set_updated_at
    BEFORE UPDATE ON auditoriums
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('auditoriums');
}
