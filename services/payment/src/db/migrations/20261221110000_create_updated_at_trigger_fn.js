/**
 * Hàm trigger dùng chung trong CSDL `cinema_payment` để tự động cập nhật cột `updated_at`
 * mỗi khi bản ghi bị UPDATE. Tách riêng thành migration đầu tiên để rollback sạch sau khi
 * mọi bảng sử dụng trigger đã bị xóa.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.raw(`
    CREATE OR REPLACE FUNCTION cinema_payment_set_updated_at()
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
  await knex.raw('DROP FUNCTION IF EXISTS cinema_payment_set_updated_at();');
}
