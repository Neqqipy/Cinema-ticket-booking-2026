import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const exampleEnv = parseDotenv(readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8'));
const REQUIRED = ['NOTIFICATION_PORT', 'SMTP_HOST', 'SMTP_PORT', 'MAIL_FROM'];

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
});
