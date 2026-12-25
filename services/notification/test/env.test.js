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

  it('lắng nghe theo PORT của nền tảng Cloud khi không khai báo NOTIFICATION_PORT', () => {
    const { NOTIFICATION_PORT: _omit, ...rest } = exampleEnv;
    expect(loadEnv({ ...rest, PORT: '10000' }).NOTIFICATION_PORT).toBe(10000);
  });

  it('mặc định không đăng nhập SMTP, nhận cặp SMTP_USER/SMTP_PASS cho SMTP Cloud', () => {
    expect(loadEnv(exampleEnv)).toMatchObject({ SMTP_SECURE: false, SMTP_USER: '', SMTP_PASS: '' });
    const cloud = loadEnv({ ...exampleEnv, SMTP_USER: 'brevo-login', SMTP_PASS: 'smtp-key', SMTP_SECURE: 'true' });
    expect(cloud).toMatchObject({ SMTP_SECURE: true, SMTP_USER: 'brevo-login', SMTP_PASS: 'smtp-key' });
  });

  it('báo lỗi khi chỉ khai báo một trong SMTP_USER/SMTP_PASS', () => {
    expect(() => loadEnv({ ...exampleEnv, SMTP_USER: 'brevo-login' })).toThrow(
      'SMTP_USER và SMTP_PASS phải khai báo cùng nhau',
    );
  });

  it('mặc định gửi qua SMTP và từ chối MAIL_TRANSPORT lạ', () => {
    const { MAIL_TRANSPORT: _omit, ...rest } = exampleEnv;
    expect(loadEnv(rest).MAIL_TRANSPORT).toBe('smtp');
    expect(() => loadEnv({ ...exampleEnv, MAIL_TRANSPORT: 'gmail' })).toThrow(
      'MAIL_TRANSPORT: Chỉ nhận một trong: smtp, gmail-api',
    );
  });

  it('gmail-api chỉ bắt buộc nhóm GMAIL_*, không cần SMTP_*', () => {
    const base = {
      NOTIFICATION_PORT: '3002',
      MAIL_FROM: 'a@gmail.com',
      MAIL_TRANSPORT: 'gmail-api',
      INTERNAL_API_KEY: exampleEnv.INTERNAL_API_KEY,
      SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64: exampleEnv.SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64,
    };
    const gmail = { GMAIL_CLIENT_ID: 'id', GMAIL_CLIENT_SECRET: 'secret', GMAIL_REFRESH_TOKEN: 'refresh' };
    expect(loadEnv({ ...base, ...gmail })).toMatchObject({ MAIL_TRANSPORT: 'gmail-api', ...gmail });

    for (const key of Object.keys(gmail)) {
      expect(() => loadEnv({ ...base, ...gmail, [key]: '' })).toThrow(`${key}: Thiếu biến môi trường bắt buộc`);
    }
    // gmail-api vẫn bắt buộc cấu hình xác thực S2S (#26)
    for (const key of ['INTERNAL_API_KEY', 'SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64']) {
      expect(() => loadEnv({ ...base, ...gmail, [key]: '' })).toThrow(`${key}: Thiếu biến môi trường bắt buộc`);
    }
  });
});
