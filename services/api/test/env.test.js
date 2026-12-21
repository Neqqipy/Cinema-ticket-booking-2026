import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const exampleEnv = parseDotenv(readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8'));
const REQUIRED = [
  'API_PORT',
  'CORE_DATABASE_URL',
  'CORS_ORIGIN',
  'NOTIFICATION_SERVICE_URL',
  'WEB_APP_URL',
  'JWT_ACCESS_SECRET',
  'JWT_ISSUER',
  'JWT_AUDIENCE',
];

describe('loadEnv (api)', () => {
  it('chấp nhận toàn bộ giá trị mẫu trong .env.example', () => {
    expect(() => loadEnv(exampleEnv)).not.toThrow();
  });

  it('báo lỗi rõ ràng, liệt kê từng biến bắt buộc khi env trống', () => {
    let error;
    try {
      loadEnv({});
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(EnvValidationError);
    expect(error.message).toContain('[api]');
    for (const key of REQUIRED) {
      expect(error.message).toContain(`${key}: Thiếu biến môi trường bắt buộc`);
    }
  });

  it('ép kiểu cổng và thời gian dọn phòng sang số', () => {
    const parsed = loadEnv(exampleEnv);
    expect(parsed.API_PORT).toBeTypeOf('number');
    expect(parsed.SHOWTIME_CLEANING_MINUTES).toBe(15);
  });

  it('từ chối JWT_ACCESS_SECRET ngắn hơn 32 byte', () => {
    expect(() => loadEnv({ ...exampleEnv, JWT_ACCESS_SECRET: 'x'.repeat(31) })).toThrow(/tối thiểu 32 byte/);
    expect(() => loadEnv({ ...exampleEnv, JWT_ACCESS_SECRET: 'x'.repeat(32) })).not.toThrow();
  });

  it('REFRESH_COOKIE_SECURE mặc định true, chỉ nhận true hoặc false', () => {
    const { REFRESH_COOKIE_SECURE: _omit, ...withoutFlag } = exampleEnv;
    expect(loadEnv(withoutFlag).REFRESH_COOKIE_SECURE).toBe(true);
    expect(loadEnv({ ...exampleEnv, REFRESH_COOKIE_SECURE: 'false' }).REFRESH_COOKIE_SECURE).toBe(false);
    expect(() => loadEnv({ ...exampleEnv, REFRESH_COOKIE_SECURE: 'yes' })).toThrow(/REFRESH_COOKIE_SECURE/);
  });
});
