/**
 * Bảng `movies`: thông tin phim phục vụ danh mục, tìm kiếm autocomplete (#16) và trang chia sẻ SSR (#36).
 * Lưu ý thiết kế đề xuất (chưa khóa cứng trong Template 7):
 * - `age_rating` theo phân loại phim hiện hành tại Việt Nam: P, K, T13, T16, T18.
 * - `status` gồm: coming_soon, now_showing, ended.
 * - Các cột hiển thị mở rộng (`director`, `cast_members`, `language`, `banner_url`, `trailer_url`) cho phép NULL hoặc có mặc định an toàn.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('movies', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_movies' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.string('title', 200).notNullable();
    t.string('slug', 220).notNullable().unique({ indexName: 'uq_movies_slug' });
    t.text('description').notNullable().defaultTo('');
    t.string('director', 150);
    t.text('cast_members');
    t.integer('duration_minutes').notNullable();
    t.date('release_date');
    t.string('age_rating', 10).notNullable().defaultTo('P');
    t.string('language', 100).notNullable().defaultTo('Tiếng Việt');
    t.text('poster_url');
    t.text('banner_url');
    t.text('trailer_url');
    t.string('status', 20).notNullable().defaultTo('coming_soon');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.check("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", [], 'ck_movies_slug_format');
    t.check('duration_minutes > 0 AND duration_minutes <= 600', [], 'ck_movies_duration');
    t.check("age_rating IN ('P', 'K', 'T13', 'T16', 'T18')", [], 'ck_movies_age_rating');
    t.check("status IN ('coming_soon', 'now_showing', 'ended')", [], 'ck_movies_status');
    t.index(['status', 'release_date'], 'idx_movies_status_release');
  });

  await knex.raw(`
    CREATE INDEX idx_movies_title_lower
    ON movies (lower(title) varchar_pattern_ops);
  `);

  await knex.raw(`
    CREATE TRIGGER trg_movies_set_updated_at
    BEFORE UPDATE ON movies
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('movies');
}
