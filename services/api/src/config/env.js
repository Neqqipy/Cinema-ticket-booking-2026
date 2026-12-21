import { z } from 'zod';
import { envFields, parseEnv } from '@cinema/shared-schemas/env';

export const SERVICE_NAME = 'api';

/**
 * Biến môi trường bắt buộc của dịch vụ `api`.
 * Thêm biến mới tại đây (kèm cập nhật `.env.example` ở gốc repo) để dịch vụ báo lỗi rõ ràng khi thiếu.
 */
export const envSchema = z.object({
  NODE_ENV: envFields.nodeEnv(),
  /** Mức log pino (fatal…trace, silent); mặc định info */
  LOG_LEVEL: envFields.logLevel(),
  /** Cổng HTTP của Core API */
  API_PORT: envFields.port(),
  /** CSDL riêng `cinema_core` */
  CORE_DATABASE_URL: envFields.databaseUrl(),
  /** Origin của SPA được phép gọi API (Task #39 sẽ siết whitelist) */
  CORS_ORIGIN: envFields.string(),
  /** Địa chỉ nội bộ của Notification Service (gửi email xác thực) */
  NOTIFICATION_SERVICE_URL: envFields.url(),
  /** Origin công khai của SPA, dùng dựng liên kết trong email (ví dụ /verify-email?token=...) */
  WEB_APP_URL: envFields.url(),
  /** Chi phí bcrypt (4-15); mặc định 12 */
  BCRYPT_ROUNDS: z.coerce
    .number({ error: 'Phải là số nguyên' })
    .int('Phải là số nguyên')
    .min(4, 'BCRYPT_ROUNDS phải từ 4 đến 15')
    .max(15, 'BCRYPT_ROUNDS phải từ 4 đến 15')
    .default(12),
  /** Thời gian dọn phòng mặc định giữa 2 suất chiếu liên tiếp (phút, 0-120); mặc định 15 */
  SHOWTIME_CLEANING_MINUTES: z.coerce
    .number({ error: 'Phải là số nguyên' })
    .int('Phải là số nguyên')
    .min(0, 'SHOWTIME_CLEANING_MINUTES phải từ 0 đến 120')
    .max(120, 'SHOWTIME_CLEANING_MINUTES phải từ 0 đến 120')
    .default(15),
  /** Khóa ký HS256 của Access Token: tối thiểu 32 byte (256 bit) theo yêu cầu bảo mật 3.1 */
  JWT_ACCESS_SECRET: envFields
    .string()
    .refine((value) => Buffer.byteLength(value, 'utf8') >= 32, 'JWT_ACCESS_SECRET phải dài tối thiểu 32 byte'),
  /** Claim `iss` của Access Token */
  JWT_ISSUER: envFields.string(),
  /** Claim `aud` của Access Token */
  JWT_AUDIENCE: envFields.string(),
  /** Gắn cờ `Secure` cho cookie refresh token; chỉ tắt khi chạy local qua http. Mặc định true */
  REFRESH_COOKIE_SECURE: z
    .enum(['true', 'false'], { error: 'Chỉ nhận true hoặc false' })
    .default('true')
    .transform((value) => value === 'true'),
});

/** Đọc và kiểm chứng env; ném `EnvValidationError` liệt kê mọi biến thiếu/sai. */
export function loadEnv(source = process.env) {
  return parseEnv(SERVICE_NAME, envSchema, source);
}
