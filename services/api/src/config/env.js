import { z } from 'zod';
import { envFields, parseEnv, withPlatformPort } from '@cinema/shared-schemas/env';
import { s2sEnvFields } from '@cinema/shared-schemas/s2s';
import { parseOriginList } from '../http/origins.js';

export const SERVICE_NAME = 'api';

/**
 * Biến môi trường bắt buộc của dịch vụ `api`.
 * Thêm biến mới tại đây (kèm cập nhật `.env.example` ở gốc repo) để dịch vụ báo lỗi rõ ràng khi thiếu.
 */
export const envSchema = z
  .object({
    NODE_ENV: envFields.nodeEnv(),
    /** Mức log pino (fatal…trace, silent); mặc định info */
    LOG_LEVEL: envFields.logLevel(),
    /** Cổng HTTP của Core API */
    API_PORT: envFields.port(),
    /** CSDL riêng `cinema_core` */
    CORE_DATABASE_URL: envFields.databaseUrl(),
    /** SSL tới PostgreSQL: disable (local) | require (Supabase/Render) | verify-full; mặc định disable */
    DB_SSL: envFields.dbSsl(),
    /** Số kết nối tối thiểu giữ sẵn trong Knex pool (0-10); mặc định 2 */
    DB_POOL_MIN: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(0, 'DB_POOL_MIN phải từ 0 đến 10')
      .max(10, 'DB_POOL_MIN phải từ 0 đến 10')
      .default(2),
    /** Số kết nối tối đa trong Knex pool (1-50); mặc định 10 */
    DB_POOL_MAX: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1, 'DB_POOL_MAX phải từ 1 đến 50')
      .max(50, 'DB_POOL_MAX phải từ 1 đến 50')
      .default(10),
    /** Giới hạn thời gian chạy tối đa cho 1 truy vấn SQL (ms, 500-60000); mặc định 5000 */
    DB_STATEMENT_TIMEOUT_MS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(500, 'DB_STATEMENT_TIMEOUT_MS phải từ 500 đến 60000')
      .max(60000, 'DB_STATEMENT_TIMEOUT_MS phải từ 500 đến 60000')
      .default(5000),
    /** Whitelist origin của SPA, cách nhau bằng dấu phẩy; nhận mẫu Vercel Preview (xem `src/http/origins.js`) */
    CORS_ORIGIN: envFields.string().transform((value, ctx) => {
      try {
        return parseOriginList(value);
      } catch (err) {
        ctx.addIssue({ code: 'custom', message: err.message });
        return z.NEVER;
      }
    }),
    /** Số request tối đa mỗi phút của một IP trên toàn API (10-100000); mặc định 600 */
    RATE_LIMIT_MAX: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(10, 'RATE_LIMIT_MAX phải từ 10 đến 100000')
      .max(100000, 'RATE_LIMIT_MAX phải từ 10 đến 100000')
      .default(600),
    /** Số lần đăng nhập tối đa mỗi phút của một IP (1-1000); mặc định 10 */
    LOGIN_RATE_LIMIT_MAX: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1, 'LOGIN_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .max(1000, 'LOGIN_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .default(10),
    /** Số lần đăng ký tối đa mỗi 15 phút của một IP (1-1000); mặc định 10 */
    REGISTER_RATE_LIMIT_MAX: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1, 'REGISTER_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .max(1000, 'REGISTER_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .default(10),
    /** Địa chỉ nội bộ của Notification Service (gửi email xác thực và vé điện tử) */
    NOTIFICATION_SERVICE_URL: envFields.url(),
    /** Thời gian chờ tối đa khi gọi Notification Service (ms, 500-60000); mặc định 5000 */
    NOTIFICATION_TIMEOUT_MS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(500, 'NOTIFICATION_TIMEOUT_MS phải từ 500 đến 60000')
      .max(60000, 'NOTIFICATION_TIMEOUT_MS phải từ 500 đến 60000')
      .default(5000),
    /** Địa chỉ nội bộ của Payment Service (tạo phiên thanh toán và hoàn tiền) */
    PAYMENT_SERVICE_URL: envFields.url(),
    /** Thời gian chờ tối đa khi Core API gọi Payment Service (ms, 500-60000); mặc định 5000 */
    PAYMENT_TIMEOUT_MS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(500, 'PAYMENT_TIMEOUT_MS phải từ 500 đến 60000')
      .max(60000, 'PAYMENT_TIMEOUT_MS phải từ 500 đến 60000')
      .default(5000),
    /** API key chung cho lời gọi nội bộ sang payment, notification (tối thiểu 32 byte) */
    INTERNAL_API_KEY: s2sEnvFields.apiKey(),
    /** Khóa riêng Ed25519 ký Service Token; chỉ Core API được giữ */
    SERVICE_TOKEN_ED25519_PRIVATE_KEY_BASE64: s2sEnvFields.privateKey(),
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
    /** Thời hạn giữ ghế tạm thời (giây, 60-1800); mặc định 420 (7 phút) */
    SEAT_HOLD_TTL_SECONDS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(60, 'SEAT_HOLD_TTL_SECONDS phải từ 60 đến 1800')
      .max(1800, 'SEAT_HOLD_TTL_SECONDS phải từ 60 đến 1800')
      .default(420),
    /** Số ghế tối đa cho mỗi phiên giữ ghế (1-20); mặc định 8 */
    SEAT_HOLD_MAX_SEATS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1, 'SEAT_HOLD_MAX_SEATS phải từ 1 đến 20')
      .max(20, 'SEAT_HOLD_MAX_SEATS phải từ 1 đến 20')
      .default(8),
    /** Giới hạn số lần gọi POST /holds trong mỗi cửa sổ rate limit (1-1000); mặc định 20 */
    SEAT_HOLD_RATE_LIMIT_MAX: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1, 'SEAT_HOLD_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .max(1000, 'SEAT_HOLD_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .default(20),
    /** Độ dài cửa sổ rate limit giữ ghế (ms, 1000-3600000); mặc định 60000 (1 phút) */
    SEAT_HOLD_RATE_LIMIT_WINDOW_MS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1000, 'SEAT_HOLD_RATE_LIMIT_WINDOW_MS phải từ 1000 đến 3600000')
      .max(3600000, 'SEAT_HOLD_RATE_LIMIT_WINDOW_MS phải từ 1000 đến 3600000')
      .default(60000),
    /** Giới hạn số lần gọi POST /bookings/lookup trong mỗi cửa sổ rate limit (1-1000); mặc định 20 */
    BOOKING_LOOKUP_RATE_LIMIT_MAX: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1, 'BOOKING_LOOKUP_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .max(1000, 'BOOKING_LOOKUP_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .default(20),
    /** Độ dài cửa sổ rate limit tra cứu vé (ms, 1000-3600000); mặc định 60000 (1 phút) */
    BOOKING_LOOKUP_RATE_LIMIT_WINDOW_MS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1000, 'BOOKING_LOOKUP_RATE_LIMIT_WINDOW_MS phải từ 1000 đến 3600000')
      .max(3600000, 'BOOKING_LOOKUP_RATE_LIMIT_WINDOW_MS phải từ 1000 đến 3600000')
      .default(60000),
    /** Ngưỡng thời gian tối thiểu trước giờ chiếu cho phép hủy vé (phút, 0-1440); mặc định 120 (2 giờ) */
    BOOKING_CANCEL_MIN_MINUTES_BEFORE_SHOWTIME: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(0, 'BOOKING_CANCEL_MIN_MINUTES_BEFORE_SHOWTIME phải từ 0 đến 1440')
      .max(1440, 'BOOKING_CANCEL_MIN_MINUTES_BEFORE_SHOWTIME phải từ 0 đến 1440')
      .default(120),
    /** Giới hạn số lần gọi POST /staff/check-in trong mỗi cửa sổ rate limit (1-1000); mặc định 60 */
    CHECK_IN_RATE_LIMIT_MAX: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1, 'CHECK_IN_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .max(1000, 'CHECK_IN_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .default(60),
    /** Độ dài cửa sổ rate limit soát vé (ms, 1000-3600000); mặc định 60000 (1 phút) */
    CHECK_IN_RATE_LIMIT_WINDOW_MS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1000, 'CHECK_IN_RATE_LIMIT_WINDOW_MS phải từ 1000 đến 3600000')
      .max(3600000, 'CHECK_IN_RATE_LIMIT_WINDOW_MS phải từ 1000 đến 3600000')
      .default(60000),
    /** API key Gemini cho trợ lý ảo (#119); để trống thì chỉ tắt trợ lý, các chức năng khác vẫn chạy */
    GEMINI_API_KEY: z.string().trim().default(''),
    /** Model Gemini của trợ lý ảo (Gemini 3 trở lên); mặc định gemini-3.5-flash-lite */
    GEMINI_MODEL: z.string().trim().min(1, 'GEMINI_MODEL không được để trống').default('gemini-3.5-flash-lite'),
    /** Thời gian chờ tối đa khi gọi Gemini (ms, 1000-60000); mặc định 20000 */
    GEMINI_TIMEOUT_MS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1000, 'GEMINI_TIMEOUT_MS phải từ 1000 đến 60000')
      .max(60000, 'GEMINI_TIMEOUT_MS phải từ 1000 đến 60000')
      .default(20000),
    /** Số câu hỏi tối đa mỗi phút của một IP gửi trợ lý ảo (1-1000); mặc định 10 */
    ASSISTANT_RATE_LIMIT_MAX: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(1, 'ASSISTANT_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .max(1000, 'ASSISTANT_RATE_LIMIT_MAX phải từ 1 đến 1000')
      .default(10),
    /** Cấu hình Express `trust proxy` khi chạy sau reverse proxy (`false`, `true` hoặc số hop >= 0); mặc định false */
    TRUST_PROXY: z
      .union([z.boolean(), z.string()])
      .default('false')
      .transform((value, ctx) => {
        if (typeof value === 'boolean') return value;
        const trimmed = value.trim().toLowerCase();
        if (trimmed === '' || trimmed === 'false') return false;
        if (trimmed === 'true') return true;
        if (/^\d+$/.test(trimmed)) return Number(trimmed);
        ctx.addIssue({
          code: 'custom',
          message: 'TRUST_PROXY chỉ nhận true, false hoặc số nguyên không âm (số hop proxy)',
        });
        return z.NEVER;
      }),
    /** Khóa ký HS256 của Access Token: tối thiểu 32 byte (256 bit) theo yêu cầu bảo mật 3.1 */
    JWT_ACCESS_SECRET: envFields
      .string()
      .refine((value) => Buffer.byteLength(value, 'utf8') >= 32, 'JWT_ACCESS_SECRET phải dài tối thiểu 32 byte'),
    /** Khóa ký HMAC-SHA256 riêng cho mã QR vé điện tử khi soát vé check-in (tối thiểu 32 byte) */
    QR_TICKET_HMAC_SECRET: envFields
      .string()
      .refine((value) => Buffer.byteLength(value, 'utf8') >= 32, 'QR_TICKET_HMAC_SECRET phải dài tối thiểu 32 byte'),
    /** Claim `iss` của Access Token */
    JWT_ISSUER: envFields.string(),
    /** Claim `aud` của Access Token */
    JWT_AUDIENCE: envFields.string(),
    /** Gắn cờ `Secure` cho cookie refresh token; chỉ tắt khi chạy local qua http. Mặc định true */
    REFRESH_COOKIE_SECURE: z
      .enum(['true', 'false'], { error: 'Chỉ nhận true hoặc false' })
      .default('true')
      .transform((value) => value === 'true'),
    /** Khóa bí mật xác thực chữ ký HMAC-SHA256 cho webhook thanh toán (tối thiểu 32 byte) */
    PAYMENT_WEBHOOK_HMAC_SECRET: envFields
      .string()
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') >= 32,
        'PAYMENT_WEBHOOK_HMAC_SECRET phải dài tối thiểu 32 byte',
      ),
    /** Cửa sổ thời gian chống phát lại webhook (giây, 30-1800); mặc định 300 (5 phút) */
    WEBHOOK_TOLERANCE_SECONDS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(30, 'WEBHOOK_TOLERANCE_SECONDS phải từ 30 đến 1800')
      .max(1800, 'WEBHOOK_TOLERANCE_SECONDS phải từ 30 đến 1800')
      .default(300),
    /** Google OAuth 2.0 Client ID cho đăng nhập khách hàng (tùy chọn; thiếu thì tắt đăng nhập Google) */
    GOOGLE_CLIENT_ID: z
      .string()
      .trim()
      .transform((value) => (value === '' ? undefined : value))
      .optional(),
    /** Google OAuth 2.0 Client Secret dùng đổi authorization code sang id_token ở backend */
    GOOGLE_CLIENT_SECRET: z
      .string()
      .trim()
      .transform((value) => (value === '' ? undefined : value))
      .optional(),
  })
  .refine((data) => data.DB_POOL_MIN <= data.DB_POOL_MAX, {
    path: ['DB_POOL_MIN'],
    message: 'DB_POOL_MIN không được lớn hơn DB_POOL_MAX',
  })
  // `true` tin mọi giá trị trong X-Forwarded-For, nên ai cũng giả được IP để né rate limit.
  .refine((data) => !(data.NODE_ENV === 'production' && data.TRUST_PROXY === true), {
    path: ['TRUST_PROXY'],
    message: 'Ở production phải khai báo số hop proxy (ví dụ 1), không dùng true',
  })
  .refine((data) => Boolean(data.GOOGLE_CLIENT_ID) === Boolean(data.GOOGLE_CLIENT_SECRET), {
    path: ['GOOGLE_CLIENT_SECRET'],
    message: 'GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET phải được khai báo cùng nhau',
  });

/**
 * Đọc và kiểm chứng env; ném `EnvValidationError` liệt kê mọi biến thiếu/sai.
 * Khi chạy trên Cloud (Render), `API_PORT` lấy theo `PORT` do nền tảng cấp nếu chưa khai báo.
 */
export function loadEnv(source = process.env) {
  return parseEnv(SERVICE_NAME, envSchema, withPlatformPort(source, 'API_PORT'));
}
