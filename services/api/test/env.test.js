import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const exampleEnv = parseDotenv(readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8'));
const REQUIRED = ['API_PORT', 'CORE_DATABASE_URL', 'CORS_ORIGIN', 'NOTIFICATION_SERVICE_URL', 'WEB_APP_URL'];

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
});
