/**
 * Hỗ trợ đăng nhập Google OAuth 2.0 cho khách hàng:
 * - Cho phép `users.password_hash` nhận NULL (khách tạo tài khoản trực tiếp qua Google).
 * - Thêm `users.google_sub` (định danh bất biến của tài khoản Google) kèm partial unique index.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.text('password_hash').nullable().alter();
    t.string('google_sub', 255);
  });

  await knex.raw('CREATE UNIQUE INDEX uq_users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL');
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS uq_users_google_sub');
  await knex('users').whereNull('password_hash').del();
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('google_sub');
    t.text('password_hash').notNullable().alter();
  });
}
