import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EnvValidationError, envFields, parseEnv, toPgSsl, withPlatformPort } from '../src/env.js';

const schema = z.object({
  NODE_ENV: envFields.nodeEnv(),
  PORT: envFields.port(),
  DATABASE_URL: envFields.databaseUrl(),
  NAME: envFields.string(),
});

const validEnv = {
  PORT: '3000',
  DATABASE_URL: 'postgresql://postgres:secret@localhost:5432/cinema_core',
  NAME: 'cinema',
};

function captureError(fn) {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error('Expected function to throw');
}

describe('parseEnv', () => {
  it('trả về giá trị đã ép kiểu khi env hợp lệ', () => {
    expect(parseEnv('test-svc', schema, validEnv)).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      DATABASE_URL: validEnv.DATABASE_URL,
      NAME: 'cinema',
    });
  });

  it('bỏ qua biến thừa không khai báo trong schema', () => {
    const result = parseEnv('test-svc', schema, { ...validEnv, UNRELATED: 'x' });
    expect(result).not.toHaveProperty('UNRELATED');
  });

  it('liệt kê toàn bộ biến bắt buộc bị thiếu trong một lỗi duy nhất', () => {
    const err = captureError(() => parseEnv('test-svc', schema, {}));
    expect(err).toBeInstanceOf(EnvValidationError);
    expect(err.serviceName).toBe('test-svc');
    expect(err.message).toContain('[test-svc] Biến môi trường không hợp lệ');
    for (const key of ['PORT', 'DATABASE_URL', 'NAME']) {
      expect(err.message).toContain(`${key}: Thiếu biến môi trường bắt buộc`);
    }
    expect(err.issues).toHaveLength(3);
  });

  it('coi chuỗi rỗng hoặc chỉ có khoảng trắng là thiếu biến', () => {
    const err = captureError(() => parseEnv('test-svc', schema, { ...validEnv, NAME: '   ' }));
    expect(err.message).toContain('NAME: Thiếu biến môi trường bắt buộc');
  });

  it.each([
    ['abc', 'Phải là số nguyên dương'],
    ['0', 'Cổng phải từ 1 đến 65535'],
    ['70000', 'Cổng phải từ 1 đến 65535'],
  ])('từ chối PORT=%s', (value, message) => {
    const err = captureError(() => parseEnv('test-svc', schema, { ...validEnv, PORT: value }));
    expect(err.message).toContain(`PORT: ${message}`);
  });

  it.each(['mysql://root@localhost/db', 'not-a-url'])('từ chối DATABASE_URL=%s', (value) => {
    const err = captureError(() => parseEnv('test-svc', schema, { ...validEnv, DATABASE_URL: value }));
    expect(err.message).toContain('DATABASE_URL: Phải là URL PostgreSQL hợp lệ');
  });

  it('chấp nhận tiền tố postgres://', () => {
    const url = 'postgres://u:p@db:5432/cinema_payment';
    expect(parseEnv('test-svc', schema, { ...validEnv, DATABASE_URL: url }).DATABASE_URL).toBe(url);
  });

  it('từ chối NODE_ENV ngoài danh sách cho phép', () => {
    const err = captureError(() => parseEnv('test-svc', schema, { ...validEnv, NODE_ENV: 'staging' }));
    expect(err.message).toContain('NODE_ENV: Chỉ nhận một trong');
  });

  it('mặc định LOG_LEVEL=info và từ chối mức không hợp lệ', () => {
    const logSchema = z.object({ LOG_LEVEL: envFields.logLevel() });
    expect(parseEnv('test-svc', logSchema, {})).toEqual({ LOG_LEVEL: 'info' });
    expect(parseEnv('test-svc', logSchema, { LOG_LEVEL: 'debug' })).toEqual({ LOG_LEVEL: 'debug' });
    const err = captureError(() => parseEnv('test-svc', logSchema, { LOG_LEVEL: 'verbose' }));
    expect(err.message).toContain('LOG_LEVEL: Chỉ nhận một trong: fatal, error');
  });

  it('envFields.url chỉ nhận URL http(s)', () => {
    const urlSchema = z.object({ URL: envFields.url() });
    expect(parseEnv('test-svc', urlSchema, { URL: 'http://notification:3002' })).toEqual({
      URL: 'http://notification:3002',
    });
    const err = captureError(() => parseEnv('test-svc', urlSchema, { URL: 'ftp://host' }));
    expect(err.message).toContain('URL: Phải là URL http(s) hợp lệ');
  });

  it('envFields.dbSsl mặc định disable và từ chối chế độ lạ', () => {
    const sslSchema = z.object({ DB_SSL: envFields.dbSsl() });
    expect(parseEnv('test-svc', sslSchema, {})).toEqual({ DB_SSL: 'disable' });
    expect(parseEnv('test-svc', sslSchema, { DB_SSL: 'require' })).toEqual({ DB_SSL: 'require' });
    const err = captureError(() => parseEnv('test-svc', sslSchema, { DB_SSL: 'true' }));
    expect(err.message).toContain('DB_SSL: Chỉ nhận một trong: disable, require, verify-full');
  });

  it('toPgSsl đổi chế độ DB_SSL sang tùy chọn ssl của node-postgres', () => {
    expect(toPgSsl('disable')).toBe(false);
    expect(toPgSsl()).toBe(false);
    expect(toPgSsl('require')).toEqual({ rejectUnauthorized: false });
    expect(toPgSsl('verify-full')).toEqual({ rejectUnauthorized: true });
  });

  it('envFields.boolean nhận chuỗi true/false kèm giá trị mặc định', () => {
    const flagSchema = z.object({ FLAG: envFields.boolean(false) });
    expect(parseEnv('test-svc', flagSchema, {})).toEqual({ FLAG: false });
    expect(parseEnv('test-svc', flagSchema, { FLAG: 'true' })).toEqual({ FLAG: true });
    const err = captureError(() => parseEnv('test-svc', flagSchema, { FLAG: 'yes' }));
    expect(err.message).toContain('FLAG: Chỉ nhận true hoặc false');
  });

  it('withPlatformPort lấy PORT của nền tảng khi dịch vụ chưa khai báo cổng riêng', () => {
    expect(withPlatformPort({ PORT: '10000' }, 'API_PORT')).toEqual({ PORT: '10000', API_PORT: '10000' });
    expect(withPlatformPort({ PORT: '10000', API_PORT: '  ' }, 'API_PORT').API_PORT).toBe('10000');
    expect(withPlatformPort({ PORT: '10000', API_PORT: '3000' }, 'API_PORT').API_PORT).toBe('3000');
    const source = { API_PORT: '3000' };
    expect(withPlatformPort(source, 'API_PORT')).toBe(source);
  });
});
