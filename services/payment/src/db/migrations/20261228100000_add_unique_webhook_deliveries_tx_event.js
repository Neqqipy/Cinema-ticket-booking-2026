/**
 * Bổ sung chỉ mục duy nhất `(transaction_id, event_type)` trên `webhook_deliveries`
 * để chống gửi trùng khi hai luồng dispatch webhook đồng thời cho cùng giao dịch.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  // Dọn các bản ghi trùng (nếu có), giữ lại bản ghi đã gửi thành công hoặc mới nhất
  await knex.raw(`
    DELETE FROM webhook_deliveries a
    USING webhook_deliveries b
    WHERE a.id <> b.id
      AND a.transaction_id = b.transaction_id
      AND a.event_type = b.event_type
      AND (
        (a.delivered_at IS NULL AND b.delivered_at IS NOT NULL)
        OR (
          (a.delivered_at IS NULL) = (b.delivered_at IS NULL)
          AND (a.created_at < b.created_at OR (a.created_at = b.created_at AND a.id < b.id))
        )
      )
  `);

  await knex.raw(
    'CREATE UNIQUE INDEX IF NOT EXISTS uq_webhook_deliveries_tx_event ON webhook_deliveries (transaction_id, event_type)',
  );
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS uq_webhook_deliveries_tx_event');
}
