/**
 * Bổ sung trigger tự động cập nhật `updated_at` cho bảng `users` (tái sử dụng hàm `cinema_core_set_updated_at`).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.raw(`
    DROP TRIGGER IF EXISTS trg_users_set_updated_at ON users;
    CREATE TRIGGER trg_users_set_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION cinema_core_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.raw('DROP TRIGGER IF EXISTS trg_users_set_updated_at ON users');
}
