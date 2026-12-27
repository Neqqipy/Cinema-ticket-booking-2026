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
  'PAYMENT_SERVICE_URL',
  'WEB_APP_URL',
  'JWT_ACCESS_SECRET',
  'QR_TICKET_HMAC_SECRET',
  'JWT_ISSUER',
  'JWT_AUDIENCE',
  'PAYMENT_WEBHOOK_HMAC_SECRET',
  'INTERNAL_API_KEY',
  'SERVICE_TOKEN_ED25519_PRIVATE_KEY_BASE64',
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

  it('từ chối QR_TICKET_HMAC_SECRET ngắn hơn 32 byte', () => {
    expect(() => loadEnv({ ...exampleEnv, QR_TICKET_HMAC_SECRET: 'q'.repeat(31) })).toThrow(/tối thiểu 32 byte/);
    expect(() => loadEnv({ ...exampleEnv, QR_TICKET_HMAC_SECRET: 'q'.repeat(32) })).not.toThrow();
  });

  it('thiếu hoặc để trống GEMINI_API_KEY vẫn khởi động được', () => {
    const { GEMINI_API_KEY: _key, GEMINI_MODEL: _model, ...withoutGemini } = exampleEnv;
    expect(loadEnv(withoutGemini)).toMatchObject({ GEMINI_API_KEY: '', GEMINI_MODEL: 'gemini-3.5-flash-lite' });
    expect(loadEnv({ ...exampleEnv, GEMINI_API_KEY: '' }).GEMINI_API_KEY).toBe('');
  });

  it('REFRESH_COOKIE_SECURE mặc định true, chỉ nhận true hoặc false', () => {
    const { REFRESH_COOKIE_SECURE: _omit, ...withoutFlag } = exampleEnv;
    expect(loadEnv(withoutFlag).REFRESH_COOKIE_SECURE).toBe(true);
    expect(loadEnv({ ...exampleEnv, REFRESH_COOKIE_SECURE: 'false' }).REFRESH_COOKIE_SECURE).toBe(false);
    expect(() => loadEnv({ ...exampleEnv, REFRESH_COOKIE_SECURE: 'yes' })).toThrow(/REFRESH_COOKIE_SECURE/);
  });

  it('kiểm chứng cấu hình TTL, giới hạn ghế và rate limit giữ ghế (có mặc định an toàn)', () => {
    const {
      SEAT_HOLD_TTL_SECONDS: _ttl,
      SEAT_HOLD_MAX_SEATS: _max,
      SEAT_HOLD_RATE_LIMIT_MAX: _rlMax,
      SEAT_HOLD_RATE_LIMIT_WINDOW_MS: _rlWin,
      ...withoutHoldConfig
    } = exampleEnv;

    const defaults = loadEnv(withoutHoldConfig);
    expect(defaults.SEAT_HOLD_TTL_SECONDS).toBe(420);
    expect(defaults.SEAT_HOLD_MAX_SEATS).toBe(8);
    expect(defaults.SEAT_HOLD_RATE_LIMIT_MAX).toBe(20);
    expect(defaults.SEAT_HOLD_RATE_LIMIT_WINDOW_MS).toBe(60000);

    expect(() => loadEnv({ ...exampleEnv, SEAT_HOLD_TTL_SECONDS: '30' })).toThrow(/SEAT_HOLD_TTL_SECONDS/);
    expect(() => loadEnv({ ...exampleEnv, SEAT_HOLD_MAX_SEATS: '0' })).toThrow(/SEAT_HOLD_MAX_SEATS/);
  });

  it('kiểm chứng cấu hình TRUST_PROXY (false | true | số hop không âm)', () => {
    const { TRUST_PROXY: _omit, ...withoutProxy } = exampleEnv;
    expect(loadEnv(withoutProxy).TRUST_PROXY).toBe(false);
    expect(loadEnv({ ...exampleEnv, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
    expect(loadEnv({ ...exampleEnv, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(() => loadEnv({ ...exampleEnv, TRUST_PROXY: 'invalid' })).toThrow(/TRUST_PROXY/);
  });

  it('từ chối TRUST_PROXY=true ở production vì ai cũng giả được IP qua X-Forwarded-For', () => {
    const production = { ...exampleEnv, NODE_ENV: 'production' };
    expect(() => loadEnv({ ...production, TRUST_PROXY: 'true' })).toThrow(/TRUST_PROXY/);
    expect(loadEnv({ ...production, TRUST_PROXY: '4' }).TRUST_PROXY).toBe(4);
  });

  it('CORS_ORIGIN nhận nhiều origin, từ chối *; rate limit có mặc định và kiểm tra khoảng giá trị', () => {
    const list = 'https://a.example.com,https://cinema-*-team.vercel.app';
    expect(loadEnv({ ...exampleEnv, CORS_ORIGIN: list }).CORS_ORIGIN).toEqual(list.split(','));
    expect(() => loadEnv({ ...exampleEnv, CORS_ORIGIN: '*' })).toThrow(/CORS_ORIGIN/);

    const { RATE_LIMIT_MAX: _a, LOGIN_RATE_LIMIT_MAX: _b, REGISTER_RATE_LIMIT_MAX: _c, ...rest } = exampleEnv;
    expect(loadEnv(rest)).toMatchObject({ RATE_LIMIT_MAX: 600, LOGIN_RATE_LIMIT_MAX: 10, REGISTER_RATE_LIMIT_MAX: 10 });
    expect(() => loadEnv({ ...exampleEnv, LOGIN_RATE_LIMIT_MAX: '0' })).toThrow(/LOGIN_RATE_LIMIT_MAX/);
  });

  it('kiểm chứng PAYMENT_WEBHOOK_HMAC_SECRET >= 32 byte và WEBHOOK_TOLERANCE_SECONDS mặc định 300', () => {
    const { WEBHOOK_TOLERANCE_SECONDS: _omit, ...withoutTol } = exampleEnv;
    expect(loadEnv(withoutTol).WEBHOOK_TOLERANCE_SECONDS).toBe(300);
    expect(() => loadEnv({ ...exampleEnv, PAYMENT_WEBHOOK_HMAC_SECRET: 'short' })).toThrow(/tối thiểu 32 byte/);
    expect(() => loadEnv({ ...exampleEnv, WEBHOOK_TOLERANCE_SECONDS: '10' })).toThrow(/WEBHOOK_TOLERANCE_SECONDS/);
  });

  it('NOTIFICATION_TIMEOUT_MS mặc định 5000, chỉ nhận số nguyên từ 500 đến 60000', () => {
    const { NOTIFICATION_TIMEOUT_MS: _omit, ...withoutTimeout } = exampleEnv;
    expect(loadEnv(withoutTimeout).NOTIFICATION_TIMEOUT_MS).toBe(5000);
    for (const valid of ['500', '30000', '60000']) {
      expect(loadEnv({ ...exampleEnv, NOTIFICATION_TIMEOUT_MS: valid }).NOTIFICATION_TIMEOUT_MS).toBe(Number(valid));
    }
    for (const invalid of ['499', '60001', '1000.5', 'abc']) {
      expect(() => loadEnv({ ...exampleEnv, NOTIFICATION_TIMEOUT_MS: invalid })).toThrow(/NOTIFICATION_TIMEOUT_MS/);
    }
  });

  it('lắng nghe theo PORT của nền tảng Cloud khi không khai báo API_PORT', () => {
    const { API_PORT: _omit, ...rest } = exampleEnv;
    expect(loadEnv({ ...rest, PORT: '10000' }).API_PORT).toBe(10000);
  });

  it('mặc định DB_SSL=disable, nhận require cho PostgreSQL Cloud', () => {
    expect(loadEnv(exampleEnv).DB_SSL).toBe('disable');
    expect(loadEnv({ ...exampleEnv, DB_SSL: 'require' }).DB_SSL).toBe('require');
  });
});
