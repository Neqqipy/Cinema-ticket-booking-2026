/**
 * Bảng `webhook_deliveries` (CSDL riêng `cinema_payment`): theo dõi nhật ký gửi Webhook ký HMAC-SHA256
 * từ `services/payment` sang `services/api` (mã sự kiện `event_id` duy nhất, số lần thử, mã HTTP).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('webhook_deliveries', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_webhook_deliveries' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.string('event_id', 128).notNullable().unique({ indexName: 'uq_webhook_deliveries_event_id' });
    t.uuid('transaction_id')
      .notNullable()
      .references('id')
      .inTable('payment_transactions')
      .onDelete('CASCADE')
      .withKeyName('fk_webhook_deliveries_transaction_id');
    t.string('event_type', 50).notNullable();
    t.integer('http_status');
    t.integer('attempts').notNullable().defaultTo(0);
    t.timestamp('last_attempt_at', { useTz: true });
    t.timestamp('delivered_at', { useTz: true });
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.check('length(btrim(event_id)) > 0', [], 'ck_webhook_deliveries_event_id');
    t.check('attempts >= 0', [], 'ck_webhook_deliveries_attempts');
    t.check(
      'http_status IS NULL OR (http_status >= 100 AND http_status <= 599)',
      [],
      'ck_webhook_deliveries_http_status',
    );
    t.index(['transaction_id'], 'idx_webhook_deliveries_transaction_id');
  });

  await knex.raw(`
    CREATE TRIGGER trg_webhook_deliveries_set_updated_at
    BEFORE UPDATE ON webhook_deliveries
    FOR EACH ROW
    EXECUTE FUNCTION cinema_payment_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('webhook_deliveries');
}
