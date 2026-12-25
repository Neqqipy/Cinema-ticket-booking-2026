import { z } from 'zod';
import { envFields, parseEnv } from '@cinema/shared-schemas/env';
import { s2sEnvFields } from '@cinema/shared-schemas/s2s';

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
  /** API key chung cho lời gọi nội bộ (tối thiểu 32 byte) */
  INTERNAL_API_KEY: s2sEnvFields.apiKey(),
  /** Khóa công khai Ed25519 kiểm chứng Service Token do Core API ký */
  SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64: s2sEnvFields.publicKey(),
});

/** Đọc và kiểm chứng env; ném `EnvValidationError` liệt kê mọi biến thiếu/sai. */
export function loadEnv(source = process.env) {
  return parseEnv(SERVICE_NAME, envSchema, source);
}
