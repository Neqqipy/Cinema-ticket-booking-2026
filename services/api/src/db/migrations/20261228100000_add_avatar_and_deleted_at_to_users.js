/**
 * Trang hồ sơ cá nhân (Issue #133):
 * - `avatar_url`: ảnh đại diện đã thu nhỏ, lưu dạng data URL vì ổ đĩa của Render bị xóa sau mỗi lần deploy.
 * - `deleted_at`: tài khoản đã xóa được ẩn danh nhưng giữ lại dòng để lịch sử `bookings` không mất liên kết.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.text('avatar_url');
    t.timestamp('deleted_at', { useTz: true });
    t.check('avatar_url IS NULL OR char_length(avatar_url) <= 80000', [], 'ck_users_avatar_url_length');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.dropChecks(['ck_users_avatar_url_length']);
    t.dropColumn('avatar_url');
    t.dropColumn('deleted_at');
  });
}
