/**
 * Hàm trigger dùng chung trong CSDL `cinema_core` để tự động cập nhật cột `updated_at`
 * mỗi khi bản ghi bị UPDATE. Tách riêng thành migration đầu tiên của Issue #6 để
 * bảo đảm thứ tự rollback sạch sau khi mọi bảng sử dụng trigger đã được xóa.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.raw(`
    CREATE OR REPLACE FUNCTION cinema_core_set_updated_at()
    RETURNS trigger
    AS $$
    BEGIN
      NEW.updated_at = NOW();
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.raw('DROP FUNCTION IF EXISTS cinema_core_set_updated_at();');
}
