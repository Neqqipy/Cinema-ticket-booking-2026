/**
 * Bảng `payment_transactions` (CSDL riêng `cinema_payment`): lưu phiên thanh toán giả lập và hoàn tiền.
 * Liên kết logic với `cinema_core.bookings` thông qua `booking_code` theo ranh giới SOA
 * (tuyệt đối không tạo khóa ngoại xuyên CSDL).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('payment_transactions', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_payment_transactions' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.string('booking_code', 32).notNullable();
    t.integer('amount_vnd').notNullable();
    t.string('status', 20).notNullable().defaultTo('pending');
    t.string('provider_ref', 128).unique({ indexName: 'uq_payment_transactions_provider_ref' });
    t.timestamp('paid_at', { useTz: true });
    t.timestamp('refunded_at', { useTz: true });
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.check("booking_code ~ '^[A-Z0-9-]+$'", [], 'ck_payment_transactions_booking_code_format');
    t.check('amount_vnd >= 0', [], 'ck_payment_transactions_amount_vnd');
    t.check("status IN ('pending', 'succeeded', 'failed', 'refunded')", [], 'ck_payment_transactions_status');
    t.index(['booking_code'], 'idx_payment_transactions_booking_code');
    t.index(['status', 'created_at'], 'idx_payment_transactions_status_created');
  });

  // Một booking_code có thể thử thanh toán lại khi thất bại, nhưng chỉ có tối đa 1 giao dịch succeeded.
  await knex.raw(`
    CREATE UNIQUE INDEX uq_payment_transactions_succeeded_booking
    ON payment_transactions (booking_code)
    WHERE status = 'succeeded';
  `);

  await knex.raw(`
    CREATE TRIGGER trg_payment_transactions_set_updated_at
    BEFORE UPDATE ON payment_transactions
    FOR EACH ROW
    EXECUTE FUNCTION cinema_payment_set_updated_at();
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('payment_transactions');
}
