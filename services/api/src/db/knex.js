import { fileURLToPath } from 'node:url';
import knex from 'knex';
import { toPgSsl } from '@cinema/shared-schemas/env';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url));
export const SEEDS_DIR = fileURLToPath(new URL('./seeds', import.meta.url));

/**
 * Tạo kết nối Knex 3 tới CSDL `cinema_core`. Migration và seed là ES Module `.js`
 * nằm trong `src/db/migrations` và `src/db/seeds`.
 *
 * @param {string} connectionString Chuỗi kết nối PostgreSQL (`CORE_DATABASE_URL`)
 * @param {object} [options]
 * @param {import('knex').Knex.PoolConfig} [options.pool]
 * @param {'disable' | 'require' | 'verify-full'} [options.ssl] Chế độ SSL (`DB_SSL`); mặc định disable
 */
export function createDb(connectionString, { pool, ssl = 'disable' } = {}) {
  return knex({
    client: 'pg',
    connection: { connectionString, ssl: toPgSsl(ssl) },
    pool: { min: 0, max: 10, ...pool },
    migrations: { directory: MIGRATIONS_DIR, tableName: 'knex_migrations', loadExtensions: ['.js'] },
    seeds: { directory: SEEDS_DIR, loadExtensions: ['.js'] },
  });
}
