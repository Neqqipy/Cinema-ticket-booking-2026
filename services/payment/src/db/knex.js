import { fileURLToPath } from 'node:url';
import knex from 'knex';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url));

/**
 * Tạo kết nối Knex 3 tới CSDL riêng `cinema_payment`. Migration là ES Module `.js`
 * nằm trong `src/db/migrations`.
 *
 * @param {string} connectionString Chuỗi kết nối PostgreSQL (`PAYMENT_DATABASE_URL`)
 * @param {object} [options]
 * @param {import('knex').Knex.PoolConfig} [options.pool]
 */
export function createDb(connectionString, { pool } = {}) {
  return knex({
    client: 'pg',
    connection: connectionString,
    pool: { min: 0, max: 10, ...pool },
    migrations: { directory: MIGRATIONS_DIR, tableName: 'knex_migrations', loadExtensions: ['.js'] },
  });
}
