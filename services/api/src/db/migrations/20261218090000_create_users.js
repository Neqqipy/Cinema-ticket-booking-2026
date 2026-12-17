/**
 * Bảng `users`: tài khoản khách hàng (customer) và nhân sự (staff, manager, admin).
 * `cinema_id` gắn manager/staff với cụm rạp; khóa ngoại `fk_users_cinema_id` sẽ được thêm
 * khi bảng `cinemas` có migration (Task ERD core, issue #6).
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('users', (t) => {
    t.uuid('id').primary({ constraintName: 'pk_users' }).defaultTo(knex.raw('gen_random_uuid()'));
    t.string('email', 254).notNullable().unique({ indexName: 'uq_users_email' });
    t.text('password_hash').notNullable();
    t.string('full_name', 100).notNullable();
    t.string('phone', 20);
    t.string('role', 20).notNullable().defaultTo('customer');
    t.uuid('cinema_id');
    t.timestamp('email_verified_at', { useTz: true });
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    t.check("role IN ('customer', 'staff', 'manager', 'admin')", [], 'ck_users_role');
    t.check('email = lower(email)', [], 'ck_users_email_lowercase');
    t.index(['role'], 'idx_users_role');
    t.index(['cinema_id'], 'idx_users_cinema_id');
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTable('users');
}
