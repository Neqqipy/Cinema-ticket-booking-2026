/**
 * Bảng `refresh_tokens`: chỉ lưu SHA-256 của refresh token (`token_hash`), không lưu token gốc.
 * Mọi token sinh ra từ cùng một lần đăng nhập chung `family_id`; khi phát hiện token đã xoay
 * bị dùng lại, thu hồi cả họ token. `replaced_by_id` trỏ tới token mới thay thế nó.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('refresh_tokens', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_refresh_tokens' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE')
      .withKeyName('fk_refresh_tokens_user_id');
    t.specificType('token_hash', 'char(64)').notNullable().unique({ indexName: 'uq_refresh_tokens_token_hash' });
    t.uuid('family_id').notNullable();
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.timestamp('revoked_at', { useTz: true });
    t.uuid('replaced_by_id')
      .references('id')
      .inTable('refresh_tokens')
      .onDelete('SET NULL')
      .withKeyName('fk_refresh_tokens_replaced_by_id');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.index(['user_id'], 'idx_refresh_tokens_user_id');
    t.index(['family_id'], 'idx_refresh_tokens_family_id');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('refresh_tokens');
}
