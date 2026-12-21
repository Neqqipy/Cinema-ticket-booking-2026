/**
 * Bảng `showtimes`: lịch chiếu phim gắn `movie_id`, `auditorium_id`, `cinema_id`.
 *
 * Bảo vệ toàn vẹn chống trùng giờ cùng phòng chiếu (BR-03):
 * - `ends_at` đã cộng sẵn thời lượng phim + thời gian dọn phòng (tính phía server theo UTC).
 * - Ràng buộc loại trừ `ex_showtimes_auditorium_time_range` dùng `btree_gist` + `tstzrange(..., '[)')`
 *   chặn tuyệt đối chồng lấp trong cùng `auditorium_id` kể cả khi nhiều request ghi song song.
 * - Chỉ áp dụng với suất chưa hủy (`WHERE status <> 'cancelled'`), cho phép xếp lịch mới thay suất đã hủy.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS btree_gist;');

  await knex.schema.createTable('showtimes', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_showtimes' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('movie_id')
      .notNullable()
      .references('id')
      .inTable('movies')
      .onDelete('RESTRICT')
      .withKeyName('fk_showtimes_movie_id');
    t.uuid('auditorium_id')
      .notNullable()
      .references('id')
      .inTable('auditoriums')
      .onDelete('RESTRICT')
      .withKeyName('fk_showtimes_auditorium_id');
    t.uuid('cinema_id')
      .notNullable()
      .references('id')
      .inTable('cinemas')
      .onDelete('RESTRICT')
      .withKeyName('fk_showtimes_cinema_id');
    t.timestamp('starts_at', { useTz: true }).notNullable();
    t.timestamp('ends_at', { useTz: true }).notNullable();
    t.string('format', 10).notNullable();
    t.string('status', 20).notNullable().defaultTo('draft');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.check("format IN ('2D', '3D', 'IMAX')", [], 'ck_showtimes_format');
    t.check("status IN ('draft', 'on_sale', 'started', 'completed', 'cancelled')", [], 'ck_showtimes_status');
    t.check('ends_at > starts_at', [], 'ck_showtimes_time_range');

    t.index(['cinema_id', 'starts_at'], 'idx_showtimes_cinema_starts');
    t.index(['movie_id', 'starts_at'], 'idx_showtimes_movie_starts');
    t.index(['auditorium_id', 'starts_at'], 'idx_showtimes_auditorium_starts');
    t.index(['status', 'starts_at'], 'idx_showtimes_status_starts');
  });

  await knex.raw(`
    ALTER TABLE showtimes
    ADD CONSTRAINT ex_showtimes_auditorium_time_range
    EXCLUDE USING gist (
      auditorium_id WITH =,
      tstzrange(starts_at, ends_at, '[)') WITH &&
    )
    WHERE (status <> 'cancelled');
  `);

  await knex.raw(`
    CREATE TRIGGER trg_showtimes_set_updated_at
    BEFORE UPDATE ON showtimes
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('showtimes');
}
