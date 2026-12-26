import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const exampleEnv = parseDotenv(readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8'));
const REQUIRED = [
  'PAYMENT_PORT',
  'PAYMENT_DATABASE_URL',
  'PAYMENT_WEBHOOK_HMAC_SECRET',
  'CORE_WEBHOOK_URL',
  'INTERNAL_API_KEY',
  'SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64',
  'CHECKOUT_TOKEN_SECRET',
];

describe('loadEnv (payment)', () => {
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
    expect(error.message).toContain('[payment]');
    for (const key of REQUIRED) {
      expect(error.message).toContain(`${key}: Thiếu biến môi trường bắt buộc`);
    }
  });

  it('ép kiểu cổng và cấu hình webhook timeout sang số, từ chối secret < 32 byte', () => {
    const parsed = loadEnv(exampleEnv);
    expect(parsed.PAYMENT_PORT).toBeTypeOf('number');
    expect(parsed.WEBHOOK_TIMEOUT_MS).toBe(5000);
    expect(() => loadEnv({ ...exampleEnv, CHECKOUT_TOKEN_SECRET: 'x'.repeat(31) })).toThrow(/tối thiểu 32 byte/);
    expect(() => loadEnv({ ...exampleEnv, PAYMENT_WEBHOOK_HMAC_SECRET: 'x'.repeat(31) })).toThrow(/tối thiểu 32 byte/);
  });

  it('lắng nghe theo PORT của nền tảng Cloud khi không khai báo PAYMENT_PORT', () => {
    const { PAYMENT_PORT: _omit, ...rest } = exampleEnv;
    expect(loadEnv({ ...rest, PORT: '10000' }).PAYMENT_PORT).toBe(10000);
  });

  it('mặc định DB_SSL=disable, nhận require cho PostgreSQL Cloud', () => {
    expect(loadEnv(exampleEnv).DB_SSL).toBe('disable');
    expect(loadEnv({ ...exampleEnv, DB_SSL: 'require' }).DB_SSL).toBe('require');
  });
});
