import { z } from 'zod';
import { envFields, parseEnv, withPlatformPort } from '@cinema/shared-schemas/env';
import { s2sEnvFields } from '@cinema/shared-schemas/s2s';

export const SERVICE_NAME = 'notification';

/** Cách gửi email: `smtp` (Mailpit local, SMTP Cloud) hoặc `gmail-api` (HTTPS, khi nền tảng chặn cổng SMTP). */
export const MAIL_TRANSPORTS = ['smtp', 'gmail-api'];

/**
 * Biến môi trường dùng chung cho mọi cách gửi email.
 * Thêm biến mới tại đây (kèm cập nhật `.env.example` ở gốc repo) để dịch vụ báo lỗi rõ ràng khi thiếu.
 */
const commonFields = {
  NODE_ENV: envFields.nodeEnv(),
  /** Mức log pino (fatal…trace, silent); mặc định info */
  LOG_LEVEL: envFields.logLevel(),
  /** Cổng HTTP của Notification Service */
  NOTIFICATION_PORT: envFields.port(),
  /** Cách gửi email; mặc định smtp */
  MAIL_TRANSPORT: z
    .enum(MAIL_TRANSPORTS, { error: `Chỉ nhận một trong: ${MAIL_TRANSPORTS.join(', ')}` })
    .default('smtp'),
  /** Địa chỉ người gửi email (với gmail-api phải là chính tài khoản Gmail đã cấp quyền) */
  MAIL_FROM: envFields.string(),
  /** API key chung cho lời gọi nội bộ (tối thiểu 32 byte) */
  INTERNAL_API_KEY: s2sEnvFields.apiKey(),
  /** Khóa công khai Ed25519 kiểm chứng Service Token do Core API ký */
  SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64: s2sEnvFields.publicKey(),
};

const smtpEnvSchema = z
  .object({
    ...commonFields,
    /** Máy chủ SMTP (Mailpit khi chạy local) */
    SMTP_HOST: envFields.string(),
    /** Cổng SMTP (Mailpit 1025); Render Free chặn 25/465/587 */
    SMTP_PORT: envFields.port(),
    /** Bật TLS ngay từ đầu (SMTPS, thường là cổng 465); mặc định false để Nodemailer tự STARTTLS */
    SMTP_SECURE: envFields.boolean(false),
    /** Tài khoản đăng nhập SMTP Cloud; bỏ trống với Mailpit local */
    SMTP_USER: z.string().trim().optional(),
    /** Mật khẩu/SMTP key đi kèm `SMTP_USER` */
    SMTP_PASS: z.string().optional(),
  })
  .refine((env) => Boolean(env.SMTP_USER) === Boolean(env.SMTP_PASS), {
    message: 'SMTP_USER và SMTP_PASS phải khai báo cùng nhau (hoặc cùng bỏ trống khi dùng Mailpit)',
    path: ['SMTP_PASS'],
  });

const gmailApiEnvSchema = z.object({
  ...commonFields,
  /** OAuth Client ID tạo trên Google Cloud Console */
  GMAIL_CLIENT_ID: envFields.string(),
  /** OAuth Client Secret đi kèm `GMAIL_CLIENT_ID` */
  GMAIL_CLIENT_SECRET: envFields.string(),
  /** Refresh token của tài khoản Gmail gửi thư, quyền `gmail.send` */
  GMAIL_REFRESH_TOKEN: envFields.string(),
});

/**
 * Đọc và kiểm chứng env; ném `EnvValidationError` liệt kê mọi biến thiếu/sai.
 * Chỉ bắt buộc nhóm biến của cách gửi đã chọn (`SMTP_*` hoặc `GMAIL_*`).
 * Khi chạy trên Cloud (Render), `NOTIFICATION_PORT` lấy theo `PORT` do nền tảng cấp nếu chưa khai báo.
 */
export function loadEnv(source = process.env) {
  const transport = typeof source.MAIL_TRANSPORT === 'string' ? source.MAIL_TRANSPORT.trim().toLowerCase() : '';
  const schema = transport === 'gmail-api' ? gmailApiEnvSchema : smtpEnvSchema;
  return parseEnv(SERVICE_NAME, schema, withPlatformPort(source, 'NOTIFICATION_PORT'));
}
