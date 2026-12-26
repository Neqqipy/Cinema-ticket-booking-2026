import { generateKeyPairSync } from 'node:crypto';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import {
  buildDbConfig,
  createDb,
  DEFAULT_DB_ACQUIRE_TIMEOUT_MS,
  DEFAULT_DB_IDLE_TIMEOUT_MS,
  DEFAULT_DB_POOL_MAX,
  DEFAULT_DB_POOL_MIN,
  DEFAULT_DB_STATEMENT_TIMEOUT_MS,
} from '../src/db/knex.js';

const BASE_ENV = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  API_PORT: '3000',
  CORE_DATABASE_URL: 'postgresql://postgres:postgres_test_only@localhost:5432/cinema_core',
  CORS_ORIGIN: 'http://localhost:5173',
  NOTIFICATION_SERVICE_URL: 'http://localhost:3002',
  PAYMENT_SERVICE_URL: 'http://localhost:3001',
  WEB_APP_URL: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'change_me_test_secret_at_least_32_characters_long',
  QR_TICKET_HMAC_SECRET: 'change_me_qr_hmac_secret_at_least_32_characters',
  PAYMENT_WEBHOOK_HMAC_SECRET: 'change_me_webhook_hmac_secret_at_least_32_chars',
  INTERNAL_API_KEY: 'change_me_internal_api_key_at_least_32_chars',
  SERVICE_TOKEN_ED25519_PRIVATE_KEY_BASE64: generateKeyPairSync('ed25519')
    .privateKey.export({ type: 'pkcs8', format: 'der' })
    .toString('base64'),
  JWT_ISSUER: 'cinema-core-api',
  JWT_AUDIENCE: 'cinema-web-client',
};

describe('DB performance config (Knex pool, statement_timeout) & HTTP gzip compression', () => {
  it('buildDbConfig gắn mặc định statement_timeout=5000ms và pool min=2/max=10', () => {
    const cfg = buildDbConfig('postgresql://postgres:postgres_test_only@localhost:5432/cinema_core');

    expect(cfg.client).toBe('pg');
    expect(cfg.connection).toEqual({
      connectionString: 'postgresql://postgres:postgres_test_only@localhost:5432/cinema_core',
      statement_timeout: DEFAULT_DB_STATEMENT_TIMEOUT_MS,
      ssl: false,
    });
    expect(cfg.acquireConnectionTimeout).toBe(DEFAULT_DB_ACQUIRE_TIMEOUT_MS);
    expect(cfg.pool).toEqual({
      min: DEFAULT_DB_POOL_MIN,
      max: DEFAULT_DB_POOL_MAX,
      idleTimeoutMillis: DEFAULT_DB_IDLE_TIMEOUT_MS,
      acquireTimeoutMillis: DEFAULT_DB_ACQUIRE_TIMEOUT_MS,
    });
  });

  it('buildDbConfig cho phép ghi đè pool và statementTimeoutMs linh hoạt', () => {
    const cfg = buildDbConfig('postgresql://postgres:postgres_test_only@localhost:5432/cinema_core', {
      pool: { min: 1, max: 15 },
      statementTimeoutMs: 3000,
    });

    expect(cfg.connection.statement_timeout).toBe(3000);
    expect(cfg.pool.min).toBe(1);
    expect(cfg.pool.max).toBe(15);
  });

  it('envSchema áp dụng giá trị mặc định cho DB_POOL_MIN/MAX và DB_STATEMENT_TIMEOUT_MS', () => {
    const parsed = loadEnv(BASE_ENV);
    expect(parsed.DB_POOL_MIN).toBe(2);
    expect(parsed.DB_POOL_MAX).toBe(10);
    expect(parsed.DB_STATEMENT_TIMEOUT_MS).toBe(5000);

    const custom = loadEnv({
      ...BASE_ENV,
      DB_POOL_MIN: '1',
      DB_POOL_MAX: '20',
      DB_STATEMENT_TIMEOUT_MS: '8000',
    });
    expect(custom.DB_POOL_MIN).toBe(1);
    expect(custom.DB_POOL_MAX).toBe(20);
    expect(custom.DB_STATEMENT_TIMEOUT_MS).toBe(8000);

    expect(() =>
      loadEnv({
        ...BASE_ENV,
        DB_POOL_MIN: '8',
        DB_POOL_MAX: '4',
      }),
    ).toThrow(EnvValidationError);
  });

  it('buildDbConfig giữ statement_timeout=0 cho CLI migrate/seed', () => {
    const cfg = buildDbConfig('postgresql://postgres:postgres_test_only@localhost:5432/cinema_core', {
      pool: { max: 1 },
      statementTimeoutMs: 0,
    });
    expect(cfg.connection.statement_timeout).toBe(0);
    expect(cfg.pool.min).toBe(1);
    expect(cfg.pool.max).toBe(1);
  });

  it('errorHandler chuyển mã lỗi PostgreSQL 57014 (statement_timeout) sang HTTP 504 an toàn', async () => {
    const moviesService = {
      list: vi
        .fn()
        .mockRejectedValue(Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' })),
    };
    const app = createApp({ moviesService });

    const res = await request(app).get('/api/v1/movies');
    expect(res.status).toBe(504);
    expect(res.body.error.code).toBe('DB_STATEMENT_TIMEOUT');
  });

  it('compression nén gzip cho JSON response >= 1KB và bỏ qua response nhỏ (/health)', async () => {
    const largeMovies = Array.from({ length: 25 }, (_, i) => ({
      id: `55555555-5555-4555-8555-5555555555${String(i).padStart(2, '0')}`,
      title: `Phim chiếu rạp số ${i + 1} - Trải nghiệm IMAX chuẩn âm thanh Dolby Atmos`,
      slug: `phim-chieu-rap-${i + 1}`,
      description: 'Mô tả chi tiết bộ phim dùng để kiểm chứng nén gzip HTTP response trên Core API.',
      durationMinutes: 120,
      ageRating: 'T13',
      status: 'now_showing',
      genres: [],
    }));

    const moviesService = {
      list: vi.fn().mockResolvedValue({
        data: largeMovies,
        meta: { page: 1, pageSize: 25, total: 25, totalPages: 1 },
      }),
    };
    const app = createApp({ moviesService });

    const largeRes = await request(app).get('/api/v1/movies').set('Accept-Encoding', 'gzip');
    expect(largeRes.status).toBe(200);
    expect(largeRes.headers['content-encoding']).toBe('gzip');
    expect(largeRes.body.data).toHaveLength(25);

    const smallRes = await request(app).get('/health').set('Accept-Encoding', 'gzip');
    expect(smallRes.status).toBe(200);
    expect(smallRes.headers['content-encoding']).toBeUndefined();
  });
});

describe.skipIf(!process.env.TEST_CORE_DATABASE_URL)('PostgreSQL 17 statement_timeout integration', () => {
  it('hủy truy vấn vượt quá statementTimeoutMs và trả mã lỗi PostgreSQL 57014', async () => {
    const db = createDb(process.env.TEST_CORE_DATABASE_URL, {
      pool: { min: 0, max: 1 },
      statementTimeoutMs: 50,
    });
    try {
      await expect(db.raw('SELECT pg_sleep(0.5)')).rejects.toMatchObject({ code: '57014' });
    } finally {
      await db.destroy();
    }
  });
});
