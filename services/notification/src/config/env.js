import { z } from 'zod';
import { envFields, parseEnv, withPlatformPort } from '@cinema/shared-schemas/env';

export const SERVICE_NAME = 'notification';

/**
 * Biến môi trường bắt buộc của dịch vụ `notification`.
 * Thêm biến mới tại đây (kèm cập nhật `.env.example` ở gốc repo) để dịch vụ báo lỗi rõ ràng khi thiếu.
 */
export const envSchema = z
  .object({
    NODE_ENV: envFields.nodeEnv(),
    /** Mức log pino (fatal…trace, silent); mặc định info */
    LOG_LEVEL: envFields.logLevel(),
    /** Cổng HTTP của Notification Service */
    NOTIFICATION_PORT: envFields.port(),
    /** Máy chủ SMTP (Mailpit khi chạy local) */
    SMTP_HOST: envFields.string(),
    /** Cổng SMTP (465 với Gmail; dự phòng 2525 với SMTP2GO/Mailtrap vì Render Free chặn 25/465/587) */
    SMTP_PORT: envFields.port(),
    /** Bật TLS ngay từ đầu (SMTPS, thường là cổng 465); mặc định false để Nodemailer tự STARTTLS */
    SMTP_SECURE: envFields.boolean(false),
    /** Tài khoản đăng nhập SMTP (Gmail App Password/SMTP2GO/Mailtrap); bỏ trống với Mailpit local */
    SMTP_USER: z.string().trim().optional(),
    /** Mật khẩu/SMTP key đi kèm `SMTP_USER` */
    SMTP_PASS: z.string().optional(),
    /** Địa chỉ người gửi email */
    MAIL_FROM: envFields.string(),
  })
  .refine((env) => Boolean(env.SMTP_USER) === Boolean(env.SMTP_PASS), {
    message: 'SMTP_USER và SMTP_PASS phải khai báo cùng nhau (hoặc cùng bỏ trống khi dùng Mailpit)',
    path: ['SMTP_PASS'],
  });

/**
 * Đọc và kiểm chứng env; ném `EnvValidationError` liệt kê mọi biến thiếu/sai.
 * Khi chạy trên Cloud (Render), `NOTIFICATION_PORT` lấy theo `PORT` do nền tảng cấp nếu chưa khai báo.
 */
export function loadEnv(source = process.env) {
  return parseEnv(SERVICE_NAME, envSchema, withPlatformPort(source, 'NOTIFICATION_PORT'));
}
