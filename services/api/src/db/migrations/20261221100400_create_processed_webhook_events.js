/**
 * Bảng `processed_webhook_events`: lưu các `event_id` Webhook thanh toán đã xử lý
 * để bảo đảm idempotency và chống phát lại (replay) khi `services/payment` gửi trùng (Issue #30).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('processed_webhook_events', (t) => {
    t.string('event_id', 128).primary({ constraintName: 'pk_processed_webhook_events' });
    t.timestamp('received_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.check('length(btrim(event_id)) > 0', [], 'ck_processed_webhook_events_event_id');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('processed_webhook_events');
}
