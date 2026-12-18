import { fileURLToPath } from 'node:url';
import knex from 'knex';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url));
export const SEEDS_DIR = fileURLToPath(new URL('./seeds', import.meta.url));

/**
 * Tạo kết nối Knex 3 tới CSDL `cinema_core`. Migration và seed là ES Module `.js`
 * nằm trong `src/db/migrations` và `src/db/seeds`.
 *
 * @param {string} connectionString Chuỗi kết nối PostgreSQL (`CORE_DATABASE_URL`)
 * @param {object} [options]
 * @param {import('knex').Knex.PoolConfig} [options.pool]
 */
export function createDb(connectionString, { pool } = {}) {
  return knex({
    client: 'pg',
    connection: connectionString,
    pool: { min: 0, max: 10, ...pool },
    migrations: { directory: MIGRATIONS_DIR, tableName: 'knex_migrations', loadExtensions: ['.js'] },
    seeds: { directory: SEEDS_DIR, loadExtensions: ['.js'] },
  });
}
