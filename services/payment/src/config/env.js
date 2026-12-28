import { z } from 'zod';
import { envFields, parseEnv, withPlatformPort } from '@cinema/shared-schemas/env';
import { s2sEnvFields } from '@cinema/shared-schemas/s2s';

export const SERVICE_NAME = 'payment';

/**
 * Biến môi trường bắt buộc của dịch vụ `payment`.
 * Thêm biến mới tại đây (kèm cập nhật `.env.example` ở gốc repo) để dịch vụ báo lỗi rõ ràng khi thiếu.
 */
export const envSchema = z
  .object({
    NODE_ENV: envFields.nodeEnv(),
    /** Mức log pino (fatal…trace, silent); mặc định info */
    LOG_LEVEL: envFields.logLevel(),
    /** Cổng HTTP của Payment Service */
    PAYMENT_PORT: envFields.port(),
    /** CSDL riêng `cinema_payment` */
    PAYMENT_DATABASE_URL: envFields.databaseUrl(),
    /** SSL tới PostgreSQL: disable (local) | require (Supabase/Render) | verify-full; mặc định disable */
    DB_SSL: envFields.dbSsl(),
    /** Khóa bí mật ký HMAC-SHA256 cho webhook thanh toán (tối thiểu 32 byte) */
    PAYMENT_WEBHOOK_HMAC_SECRET: envFields
      .string()
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') >= 32,
        'PAYMENT_WEBHOOK_HMAC_SECRET phải dài tối thiểu 32 byte',
      ),
    /** API key chung cho lời gọi nội bộ (tối thiểu 32 byte) */
    INTERNAL_API_KEY: s2sEnvFields.apiKey(),
    /** Khóa công khai Ed25519 kiểm chứng Service Token do Core API ký */
    SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64: s2sEnvFields.publicKey(),
    /** Khóa ký checkout token cho trang /checkout/:id (tối thiểu 32 byte) */
    CHECKOUT_TOKEN_SECRET: envFields
      .string()
      .refine((value) => Buffer.byteLength(value, 'utf8') >= 32, 'CHECKOUT_TOKEN_SECRET phải dài tối thiểu 32 byte'),
    /** URL đích trên Core API để đẩy webhook thanh toán */
    CORE_WEBHOOK_URL: envFields.url(),
    /** Thời gian chờ tối đa cho mỗi lần gọi webhook (ms, 500-30000); mặc định 5000 */
    WEBHOOK_TIMEOUT_MS: z.coerce
      .number({ error: 'Phải là số nguyên' })
      .int('Phải là số nguyên')
      .min(500, 'WEBHOOK_TIMEOUT_MS phải từ 500 đến 30000')
      .max(30000, 'WEBHOOK_TIMEOUT_MS phải từ 500 đến 30000')
      .default(5000),
    /** Nhà cung cấp thanh toán: mock (mặc định, giữ nguyên CI/test) | sepay (SePay Test Mode VietQR + Webhook) */
    PAYMENT_PROVIDER: z.enum(['mock', 'sepay'], { error: 'PAYMENT_PROVIDER phải là mock hoặc sepay' }).default('mock'),
    /** Bật trang thanh toán giả lập `/checkout/:id` khi dùng `mock` (mặc định tắt ở production để tránh lộ cổng giả lập) */
    ENABLE_MOCK_CHECKOUT: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    /** URL công khai của ứng dụng SPA (bắt buộc khi PAYMENT_PROVIDER=sepay để nút tra cứu/trang chủ không trỏ về localhost) */
    WEB_APP_URL: z
      .string()
      .trim()
      .default('')
      .refine((value) => {
        if (value === '') return true;
        try {
          const parsed = new URL(value);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
          return false;
        }
      }, 'WEB_APP_URL phải là URL http:// hoặc https:// hợp lệ'),
    /** Mã ngân hàng VietQR (ví dụ VCB, MBBank, ACB) */
    SEPAY_BANK_CODE: z.string().trim().default('VCB'),
    /** Số tài khoản nhận chuyển khoản VietQR (bắt buộc khi PAYMENT_PROVIDER=sepay) */
    SEPAY_ACCOUNT_NUMBER: z.string().trim().default(''),
    /** Tên chủ tài khoản hiển thị trên trang VietQR (tùy chọn) */
    SEPAY_ACCOUNT_NAME: z.string().trim().default(''),
    /** API Key xác thực Webhook SePay (bắt buộc khi PAYMENT_PROVIDER=sepay) */
    SEPAY_API_KEY: z.string().trim().default(''),
  })
  .superRefine((env, ctx) => {
    if (env.PAYMENT_PROVIDER !== 'sepay') return;
    if (!env.WEB_APP_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['WEB_APP_URL'],
        message: 'WEB_APP_URL bắt buộc khi PAYMENT_PROVIDER=sepay',
      });
    }
    if (!env.SEPAY_ACCOUNT_NUMBER) {
      ctx.addIssue({
        code: 'custom',
        path: ['SEPAY_ACCOUNT_NUMBER'],
        message: 'SEPAY_ACCOUNT_NUMBER bắt buộc khi PAYMENT_PROVIDER=sepay',
      });
    }
    if (!env.SEPAY_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['SEPAY_API_KEY'],
        message: 'SEPAY_API_KEY bắt buộc khi PAYMENT_PROVIDER=sepay',
      });
    }
  });

/**
 * Đọc và kiểm chứng env; ném `EnvValidationError` liệt kê mọi biến thiếu/sai.
 * Khi chạy trên Cloud (Render), `PAYMENT_PORT` lấy theo `PORT` do nền tảng cấp nếu chưa khai báo.
 */
export function loadEnv(source = process.env) {
  return parseEnv(SERVICE_NAME, envSchema, withPlatformPort(source, 'PAYMENT_PORT'));
}
