import { z } from 'zod';
import { emailSchema, fullNameSchema } from './auth.js';

/** Độ dài URL tối đa chấp nhận trong email (giới hạn thực tế của trình duyệt). */
export const URL_MAX_LENGTH = 2048;

/**
 * URL tuyệt đối chỉ nhận `http:`/`https:`, chặn `javascript:`, `data:`... trước khi nhúng vào `href` của email.
 * Zod chuẩn hóa sẵn (ví dụ thêm `/` sau host) nên giá trị ra là URL hợp lệ theo WHATWG.
 */
export const httpUrlSchema = z
  .string({ error: 'URL là bắt buộc' })
  .trim()
  .max(URL_MAX_LENGTH, `URL tối đa ${URL_MAX_LENGTH} ký tự`)
  .pipe(z.url({ protocol: /^https?$/, error: 'Phải là URL http(s) hợp lệ' }));

/**
 * Body của `POST /api/v1/notifications/email-verification` (Core API gọi Notification Service).
 * Trường lạ bị loại bỏ.
 */
export const emailVerificationBodySchema = z.object({
  /** Địa chỉ người nhận */
  to: emailSchema,
  /** Họ tên hiển thị trong lời chào (được escape khi dựng HTML) */
  fullName: fullNameSchema,
  /** Liên kết xác thực trên SPA, dạng `https://.../verify-email?token=...` */
  verifyUrl: httpUrlSchema,
});
