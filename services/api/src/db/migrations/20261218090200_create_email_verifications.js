/**
 * Bảng `email_verifications`: mã xác thực email một lần, có hạn dùng.
 * Chỉ lưu SHA-256 của mã (`token_hash`); mã gốc chỉ nằm trong đường dẫn gửi qua email.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('email_verifications', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_email_verifications' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE')
      .withKeyName('fk_email_verifications_user_id');
    t.specificType('token_hash', 'char(64)').notNullable().unique({ indexName: 'uq_email_verifications_token_hash' });
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.timestamp('used_at', { useTz: true });
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.index(['user_id'], 'idx_email_verifications_user_id');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('email_verifications');
}
