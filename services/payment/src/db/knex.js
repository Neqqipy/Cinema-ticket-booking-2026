import { fileURLToPath } from 'node:url';
import knex from 'knex';
import { toPgSsl } from '@cinema/shared-schemas/env';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url));

/**
 * Tạo kết nối Knex 3 tới CSDL riêng `cinema_payment`. Migration là ES Module `.js`
 * nằm trong `src/db/migrations`.
 *
 * @param {string} connectionString Chuỗi kết nối PostgreSQL (`PAYMENT_DATABASE_URL`)
 * @param {object} [options]
 * @param {import('knex').Knex.PoolConfig} [options.pool]
 * @param {'disable' | 'require' | 'verify-full'} [options.ssl] Chế độ SSL (`DB_SSL`); mặc định disable
 */
export function createDb(connectionString, { pool, ssl = 'disable', statementTimeoutMs = 5000 } = {}) {
  return knex({
    client: 'pg',
    connection: {
      connectionString,
      ssl: toPgSsl(ssl),
      options: `-c statement_timeout=${Number(statementTimeoutMs) || 5000}`,
    },
    acquireConnectionTimeout: 10_000,
    pool: { min: 0, max: 10, idleTimeoutMillis: 30_000, ...pool },
    migrations: { directory: MIGRATIONS_DIR, tableName: 'knex_migrations', loadExtensions: ['.js'] },
  });
}
