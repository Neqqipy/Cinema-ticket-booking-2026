import { z } from 'zod';
import { envFields, parseEnv } from '@cinema/shared-schemas/env';

export const SERVICE_NAME = 'notification';

/**
 * Biến môi trường bắt buộc của dịch vụ `notification`.
 * Thêm biến mới tại đây (kèm cập nhật `.env.example` ở gốc repo) để dịch vụ báo lỗi rõ ràng khi thiếu.
 */
export const envSchema = z.object({
  NODE_ENV: envFields.nodeEnv(),
  /** Mức log pino (fatal…trace, silent); mặc định info */
  LOG_LEVEL: envFields.logLevel(),
  /** Cổng HTTP của Notification Service */
  NOTIFICATION_PORT: envFields.port(),
  /** Máy chủ SMTP (Mailpit khi chạy local) */
  SMTP_HOST: envFields.string(),
  /** Cổng SMTP */
  SMTP_PORT: envFields.port(),
  /** Địa chỉ người gửi email */
  MAIL_FROM: envFields.string(),
});

/** Đọc và kiểm chứng env; ném `EnvValidationError` liệt kê mọi biến thiếu/sai. */
export function loadEnv(source = process.env) {
  return parseEnv(SERVICE_NAME, envSchema, source);
}
