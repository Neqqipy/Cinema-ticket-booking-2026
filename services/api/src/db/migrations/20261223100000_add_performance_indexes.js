/**
 * Bổ sung các chỉ mục tổng hợp và chỉ mục từng phần (Partial Index) cho các truy vấn lọc,
 * sắp xếp và nối bảng có tần suất cao trên `showtimes` và `bookings`.
 *
 * Chỉ thực hiện thao tác thêm chỉ mục an toàn theo chiều thuận (`CREATE INDEX IF NOT EXISTS`).
 * Lưu ý: KHÔNG chạy `migrate:down` trên CSDL dùng chung (Staging/Production).
 */
export async function up(knex) {
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_showtimes_on_sale_cinema_starts
      ON showtimes (cinema_id, starts_at)
      WHERE status = 'on_sale';
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_showtimes_on_sale_movie_starts
      ON showtimes (movie_id, starts_at)
      WHERE status = 'on_sale';
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_showtimes_on_sale_format_starts
      ON showtimes (format, starts_at)
      WHERE status = 'on_sale';
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_bookings_user_created
      ON bookings (user_id, created_at DESC)
      WHERE user_id IS NOT NULL;
  `);

  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_bookings_showtime_confirmed_checkin
      ON bookings (showtime_id, checked_in_at)
      WHERE status = 'confirmed';
  `);
}

export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS idx_bookings_showtime_confirmed_checkin;');
  await knex.raw('DROP INDEX IF EXISTS idx_bookings_user_created;');
  await knex.raw('DROP INDEX IF EXISTS idx_showtimes_on_sale_format_starts;');
  await knex.raw('DROP INDEX IF EXISTS idx_showtimes_on_sale_movie_starts;');
  await knex.raw('DROP INDEX IF EXISTS idx_showtimes_on_sale_cinema_starts;');
}
