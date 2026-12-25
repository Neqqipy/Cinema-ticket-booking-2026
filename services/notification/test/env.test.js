import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const exampleEnv = parseDotenv(readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8'));
const REQUIRED = [
  'NOTIFICATION_PORT',
  'SMTP_HOST',
  'SMTP_PORT',
  'MAIL_FROM',
  'INTERNAL_API_KEY',
  'SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64',
];

describe('loadEnv (notification)', () => {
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
    expect(error.message).toContain('[notification]');
    for (const key of REQUIRED) {
      expect(error.message).toContain(`${key}: Thiếu biến môi trường bắt buộc`);
    }
  });

  it('ép kiểu cổng sang số', () => {
    expect(loadEnv(exampleEnv).NOTIFICATION_PORT).toBeTypeOf('number');
  });
});
