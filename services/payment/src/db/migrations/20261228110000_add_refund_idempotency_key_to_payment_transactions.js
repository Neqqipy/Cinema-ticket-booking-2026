/**
 * Bổ sung cột `refund_idempotency_key` trên `payment_transactions` để lưu bền vững khóa chống trùng
 * hoàn tiền trong PostgreSQL (an toàn khi restart dịch vụ hoặc chạy nhiều instance).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.alterTable('payment_transactions', (table) => {
    table.string('refund_idempotency_key', 128).nullable();
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.alterTable('payment_transactions', (table) => {
    table.dropColumn('refund_idempotency_key');
  });
}
