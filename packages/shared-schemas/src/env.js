import { z } from 'zod';

const MISSING_MESSAGE = 'Thiếu biến môi trường bắt buộc';

/** Các mức log pino hợp lệ cho biến `LOG_LEVEL`. */
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

/**
 * Lỗi ném ra khi biến môi trường không hợp lệ. `issues` giữ nguyên danh sách lỗi của Zod
 * để có thể log/kiểm thử chi tiết; `message` đã được định dạng sẵn để in ra console.
 */
export class EnvValidationError extends Error {
  constructor(serviceName, issues) {
    const details = issues.map((issue) => `  - ${issue.path.join('.') || '(gốc)'}: ${issue.message}`).join('\n');
    super(`[${serviceName}] Biến môi trường không hợp lệ:\n${details}`);
    this.name = 'EnvValidationError';
    this.serviceName = serviceName;
    this.issues = issues;
  }
}

const requiredString = () =>
  z
    .string({ error: (issue) => (issue.input === undefined ? MISSING_MESSAGE : 'Phải là chuỗi ký tự') })
    .trim()
    .min(1, MISSING_MESSAGE);

/** Các bộ kiểm chứng dùng lại cho schema env của từng dịch vụ. */
export const envFields = {
  /** Chuỗi bắt buộc, không rỗng. */
  string: requiredString,

  /** Cổng TCP hợp lệ (1–65535), nhận chuỗi từ process.env và trả về số. */
  port: () =>
    requiredString()
      .regex(/^\d+$/, 'Phải là số nguyên dương')
      .transform(Number)
      .pipe(z.number().int().min(1, 'Cổng phải từ 1 đến 65535').max(65535, 'Cổng phải từ 1 đến 65535')),

  /** Chuỗi kết nối PostgreSQL dạng postgres:// hoặc postgresql://. */
  databaseUrl: () =>
    requiredString().pipe(
      z.url({
        protocol: /^postgres(ql)?$/,
        error: 'Phải là URL PostgreSQL hợp lệ (postgresql://user:pass@host:5432/db)',
      }),
    ),

  /** URL http:// hoặc https:// (địa chỉ dịch vụ khác, origin của SPA). */
  url: () =>
    requiredString().pipe(
      z.url({ protocol: /^https?$/, error: 'Phải là URL http(s) hợp lệ (ví dụ http://localhost:3002)' }),
    ),

  /** Môi trường chạy; mặc định development khi không khai báo. */
  nodeEnv: () =>
    z
      .enum(['development', 'test', 'production'], {
        error: 'Chỉ nhận một trong: development, test, production',
      })
      .default('development'),

  /** Mức log của pino; mặc định info. */
  logLevel: () => z.enum(LOG_LEVELS, { error: `Chỉ nhận một trong: ${LOG_LEVELS.join(', ')}` }).default('info'),

  /**
   * Chế độ SSL khi kết nối PostgreSQL (`DB_SSL`); mặc định `disable` cho Docker Compose local.
   * - `require`: mã hóa kết nối, không kiểm chứng chứng chỉ (Supabase pooler, Render Postgres).
   * - `verify-full`: mã hóa và kiểm chứng chứng chỉ theo CA hệ thống.
   */
  dbSsl: () => z.enum(DB_SSL_MODES, { error: `Chỉ nhận một trong: ${DB_SSL_MODES.join(', ')}` }).default('disable'),

  /** Cờ bật/tắt nhận chuỗi `true`/`false`; mặc định theo `defaultValue`. */
  boolean: (defaultValue) =>
    z
      .enum(['true', 'false'], { error: 'Chỉ nhận true hoặc false' })
      .default(String(defaultValue))
      .transform((value) => value === 'true'),
};

/** Các chế độ hợp lệ cho biến `DB_SSL`. */
export const DB_SSL_MODES = ['disable', 'require', 'verify-full'];

/**
 * Đổi chế độ `DB_SSL` sang tùy chọn `ssl` của node-postgres.
 *
 * @param {'disable' | 'require' | 'verify-full'} mode
 * @returns {false | { rejectUnauthorized: boolean }}
 */
export function toPgSsl(mode = 'disable') {
  if (mode === 'require') return { rejectUnauthorized: false };
  if (mode === 'verify-full') return { rejectUnauthorized: true };
  return false;
}

/**
 * Nền tảng Cloud (Render, Railway, Heroku) cấp cổng qua biến `PORT`. Trả về bản sao `source`
 * trong đó `key` (ví dụ `API_PORT`) lấy giá trị `PORT` khi `key` chưa được khai báo;
 * biến riêng của dịch vụ vẫn được ưu tiên để chạy nhiều dịch vụ trên cùng một máy.
 *
 * @param {Record<string, string | undefined>} source
 * @param {string} key
 */
export function withPlatformPort(source, key) {
  const own = source[key];
  if ((own === undefined || String(own).trim() === '') && source.PORT !== undefined) {
    return { ...source, [key]: source.PORT };
  }
  return source;
}

/**
 * Kiểm chứng `source` (mặc định `process.env`) theo `schema`.
 * Trả về object đã ép kiểu; ném `EnvValidationError` liệt kê mọi biến thiếu/sai.
 */
export function parseEnv(serviceName, schema, source = process.env) {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(serviceName, result.error.issues);
  }
  return result.data;
}
