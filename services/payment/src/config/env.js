import { z } from 'zod';
import { envFields, parseEnv } from '@cinema/shared-schemas/env';

export const SERVICE_NAME = 'payment';

/**
 * Biến môi trường bắt buộc của dịch vụ `payment`.
 * Thêm biến mới tại đây (kèm cập nhật `.env.example` ở gốc repo) để dịch vụ báo lỗi rõ ràng khi thiếu.
 */
export const envSchema = z.object({
  NODE_ENV: envFields.nodeEnv(),
  /** Mức log pino (fatal…trace, silent); mặc định info */
  LOG_LEVEL: envFields.logLevel(),
  /** Cổng HTTP của Payment Service */
  PAYMENT_PORT: envFields.port(),
  /** CSDL riêng `cinema_payment` */
  PAYMENT_DATABASE_URL: envFields.databaseUrl(),
});

/** Đọc và kiểm chứng env; ném `EnvValidationError` liệt kê mọi biến thiếu/sai. */
export function loadEnv(source = process.env) {
  return parseEnv(SERVICE_NAME, envSchema, source);
}
