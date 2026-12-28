import { describe, expect, it } from 'vitest';
import { createDb } from '../src/db/knex.js';

const URL = 'postgresql://u:p@db.example.com:5432/cinema';

describe('createDb (cấu hình SSL)', () => {
  it.each([
    [undefined, false],
    ['disable', false],
    ['require', { rejectUnauthorized: false }],
    ['verify-full', { rejectUnauthorized: true }],
  ])('DB_SSL=%s -> ssl %j (không mở kết nối khi chưa truy vấn)', async (ssl, expected) => {
    const db = createDb(URL, ssl ? { ssl } : {});
    try {
      expect(db.client.config.connection).toEqual({
        connectionString: URL,
        ssl: expected,
        options: '-c statement_timeout=5000',
      });
    } finally {
      await db.destroy();
    }
  });
});
