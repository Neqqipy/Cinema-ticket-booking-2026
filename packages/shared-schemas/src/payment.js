import { z } from 'zod';
import { PaginationQuerySchema } from './common.js';

/** Trạng thái hợp lệ của giao dịch trong bảng `payment_transactions`. */
export const PAYMENT_STATUSES = Object.freeze(['pending', 'succeeded', 'failed', 'refunded']);

/** Kết quả xác nhận phiên thanh toán giả lập. */
export const PAYMENT_OUTCOMES = Object.freeze(['succeeded', 'failed']);

/** Mã đặt chỗ dạng chữ hoa, số và dấu gạch ngang (ví dụ `CVN-2026-0001`). */
export const BOOKING_CODE_REGEX = /^[A-Z0-9-]+$/;

/** Giới hạn trên của cột `amount_vnd` kiểu `integer` (32-bit có dấu) trong PostgreSQL. */
export const PAYMENT_MAX_AMOUNT_VND = 2_147_483_647;

export const bookingCodeSchema = z
  .string({ error: 'Mã đặt chỗ là bắt buộc' })
  .trim()
  .toUpperCase()
  .min(3, 'Mã đặt chỗ tối thiểu 3 ký tự')
  .max(32, 'Mã đặt chỗ tối đa 32 ký tự')
  .regex(BOOKING_CODE_REGEX, 'Mã đặt chỗ chỉ gồm chữ in hoa, chữ số và dấu gạch ngang');

export const paymentIdParamSchema = z.object({
  id: z.uuid('ID giao dịch không đúng định dạng UUID'),
});

/** Body của `POST /api/v1/payments/sessions`: tạo phiên thanh toán giả lập. */
export const createPaymentSessionBodySchema = z.object({
  bookingCode: bookingCodeSchema,
  amountVnd: z
    .number({ error: 'Số tiền thanh toán phải là số nguyên VND' })
    .int('Số tiền thanh toán phải là số nguyên VND')
    .min(0, 'Số tiền thanh toán không được âm')
    .max(PAYMENT_MAX_AMOUNT_VND, 'Số tiền thanh toán vượt giới hạn cho phép'),
});

/** Body của `POST /api/v1/payments/:id/confirm`: xác nhận thanh toán thành công hoặc thất bại. */
export const confirmPaymentBodySchema = z.object({
  outcome: z.enum(PAYMENT_OUTCOMES, { error: 'Kết quả xác nhận chỉ nhận succeeded hoặc failed' }),
  providerRef: z
    .string({ error: 'Mã tham chiếu giao dịch phải là chuỗi ký tự' })
    .trim()
    .min(1, 'Mã tham chiếu giao dịch không được rỗng')
    .max(128, 'Mã tham chiếu giao dịch tối đa 128 ký tự')
    .optional(),
});

/** Body của `POST /api/v1/payments/:id/refund`: xử lý hoàn tiền khi hủy vé. */
export const refundPaymentBodySchema = z.object({
  reason: z
    .string({ error: 'Lý do hoàn tiền phải là chuỗi ký tự' })
    .trim()
    .max(255, 'Lý do hoàn tiền tối đa 255 ký tự')
    .optional(),
});

/** Query của `GET /api/v1/payments`: phân trang (`pageSize <= 100`) và lọc theo `bookingCode`, `status`. */
export const listPaymentsQuerySchema = PaginationQuerySchema.extend({
  bookingCode: bookingCodeSchema.optional(),
  status: z.enum(PAYMENT_STATUSES, { error: 'Trạng thái giao dịch không hợp lệ' }).optional(),
});
