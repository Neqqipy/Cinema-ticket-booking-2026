import { fileURLToPath } from 'node:url';
import knex from 'knex';
import { toPgSsl } from '@cinema/shared-schemas/env';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url));
export const SEEDS_DIR = fileURLToPath(new URL('./seeds', import.meta.url));

export const DEFAULT_DB_POOL_MIN = 2;
export const DEFAULT_DB_POOL_MAX = 10;
export const DEFAULT_DB_STATEMENT_TIMEOUT_MS = 5000;
export const DEFAULT_DB_IDLE_TIMEOUT_MS = 30000;
export const DEFAULT_DB_ACQUIRE_TIMEOUT_MS = 10000;

/**
 * Dựng cấu hình Knex 3 chuẩn hóa cho `cinema_core` kèm `statement_timeout` trên PostgreSQL
 * để tránh truy vấn treo làm cạn connection pool (`max: 10`).
 *
 * @param {string} connectionString Chuỗi kết nối PostgreSQL (`CORE_DATABASE_URL`)
 * @param {object} [options]
 * @param {import('knex').Knex.PoolConfig} [options.pool]
 * @param {number} [options.statementTimeoutMs] Giới hạn thời gian chạy tối đa 1 câu SQL (ms)
 * @param {'disable' | 'require' | 'verify-full'} [options.ssl] Chế độ SSL (`DB_SSL`); mặc định disable
 */
export function buildDbConfig(
  connectionString,
  { pool, statementTimeoutMs = DEFAULT_DB_STATEMENT_TIMEOUT_MS, ssl = 'disable' } = {},
) {
  const connection =
    typeof connectionString === 'string'
      ? { connectionString, statement_timeout: statementTimeoutMs, ssl: toPgSsl(ssl) }
      : { ...connectionString, statement_timeout: statementTimeoutMs, ssl: toPgSsl(ssl) };

  const max = pool?.max ?? DEFAULT_DB_POOL_MAX;
  const min = Math.min(pool?.min ?? DEFAULT_DB_POOL_MIN, max);

  return {
    client: 'pg',
    connection,
    acquireConnectionTimeout: DEFAULT_DB_ACQUIRE_TIMEOUT_MS,
    pool: {
      idleTimeoutMillis: DEFAULT_DB_IDLE_TIMEOUT_MS,
      acquireTimeoutMillis: DEFAULT_DB_ACQUIRE_TIMEOUT_MS,
      ...pool,
      min,
      max,
    },
    migrations: { directory: MIGRATIONS_DIR, tableName: 'knex_migrations', loadExtensions: ['.js'] },
    seeds: { directory: SEEDS_DIR, loadExtensions: ['.js'] },
  };
}

/**
 * Tạo kết nối Knex 3 tới CSDL `cinema_core`. Migration và seed là ES Module `.js`
 * nằm trong `src/db/migrations` và `src/db/seeds`.
 *
 * @param {string} connectionString Chuỗi kết nối PostgreSQL (`CORE_DATABASE_URL`)
 * @param {object} [options]
 * @param {import('knex').Knex.PoolConfig} [options.pool]
 * @param {'disable' | 'require' | 'verify-full'} [options.ssl] Chế độ SSL (`DB_SSL`); mặc định disable
 * @param {number} [options.statementTimeoutMs]
 */
export function createDb(connectionString, options = {}) {
  return knex(buildDbConfig(connectionString, options));
}
