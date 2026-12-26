import { z } from 'zod';
import { emailSchema, fullNameSchema } from './auth.js';
import { parseQrTicketInput, QR_PAYLOAD_MAX_LENGTH } from './check-in.js';
import { PAYMENT_MAX_AMOUNT_VND, bookingCodeSchema } from './payment.js';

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

/** Số ghế và số loại combo tối đa trong một email vé (body vẫn nằm trong giới hạn 16 KB). */
export const TICKET_EMAIL_MAX_SEATS = 20;
export const TICKET_EMAIL_MAX_CONCESSIONS = 20;
/** Cột `cinemas.address` là `text` không giới hạn, nên Core API phải cắt địa chỉ theo mức này trước khi gửi. */
export const TICKET_EMAIL_MAX_ADDRESS_LENGTH = 500;

const requiredText = (label, max) =>
  z
    .string({ error: `${label} là bắt buộc` })
    .trim()
    .min(1, `${label} không được rỗng`)
    .max(max, `${label} tối đa ${max} ký tự`);

const amountVndSchema = z
  .number({ error: 'Số tiền phải là số nguyên VND' })
  .int('Số tiền phải là số nguyên VND')
  .min(0, 'Số tiền không được âm')
  .max(PAYMENT_MAX_AMOUNT_VND, 'Số tiền vượt giới hạn cho phép');

/** Chi tiết vé hiển thị trong email; độ dài tối đa khớp cột tương ứng trong `cinema_core` (trừ địa chỉ rạp). */
export const ticketDetailsSchema = z.object({
  movieTitle: requiredText('Tên phim', 200),
  cinemaName: requiredText('Tên rạp', 150),
  cinemaAddress: requiredText('Địa chỉ rạp', TICKET_EMAIL_MAX_ADDRESS_LENGTH).optional(),
  auditoriumName: requiredText('Tên phòng chiếu', 100),
  /** ISO-8601 có múi giờ; email hiển thị theo `Asia/Ho_Chi_Minh` */
  startsAt: z.iso.datetime({ offset: true, error: 'Giờ chiếu phải là ISO-8601 có múi giờ' }),
  /** Mã ghế dạng `A1`, `AB12` */
  seats: z
    .array(z.string().regex(/^[A-Z]{1,2}[1-9]\d?$/, 'Mã ghế không hợp lệ'), { error: 'Danh sách ghế là bắt buộc' })
    .min(1, 'Vé phải có ít nhất 1 ghế')
    .max(TICKET_EMAIL_MAX_SEATS, `Tối đa ${TICKET_EMAIL_MAX_SEATS} ghế`),
  concessions: z
    .array(
      z.object({
        name: requiredText('Tên combo', 150),
        quantity: z.number().int().min(1, 'Số lượng combo tối thiểu là 1'),
      }),
    )
    .max(TICKET_EMAIL_MAX_CONCESSIONS, `Tối đa ${TICKET_EMAIL_MAX_CONCESSIONS} loại combo`)
    .default([]),
});

/** Trường chung của mọi email về đơn đặt vé. */
const bookingEmailFields = {
  to: emailSchema,
  customerName: fullNameSchema,
  bookingCode: bookingCodeSchema,
};

/**
 * Chỉ nhận đúng hai định dạng do `signQrTicket` (Core API) sinh ra, chữ ký có mặt và mã đặt chỗ khớp đơn.
 * So sánh nguyên chuỗi nên payload chứa thêm trường khác (email, SĐT, họ tên) bị từ chối.
 */
function isSignedQrPayloadFor(qrPayload, bookingCode) {
  const parsed = parseQrTicketInput(qrPayload);
  if (!parsed.ok || !parsed.signature || parsed.bookingCode !== bookingCode) return false;
  const { showtimeId, signature: sig } = parsed;
  return qrPayload === (showtimeId ? JSON.stringify({ bookingCode, showtimeId, sig }) : `${bookingCode}.${sig}`);
}

/**
 * Body của `POST /api/v1/notifications/booking-confirmation`: email vé điện tử kèm mã QR.
 * Notification Service không giữ khóa ký QR; Core API ký rồi gửi `qrPayload`, nhân viên rạp quét sẽ kiểm chứng.
 */
export const bookingConfirmationBodySchema = z
  .object({
    ...bookingEmailFields,
    totalAmountVnd: amountVndSchema,
    qrPayload: z
      .string({ error: 'Dữ liệu mã QR là bắt buộc' })
      .max(QR_PAYLOAD_MAX_LENGTH, `Dữ liệu mã QR tối đa ${QR_PAYLOAD_MAX_LENGTH} ký tự`),
    /** Thiếu thì email vẫn gửi mã đặt chỗ, tổng tiền và mã QR, chỉ không có thông tin suất chiếu */
    ticket: ticketDetailsSchema.optional(),
  })
  .refine((data) => isSignedQrPayloadFor(data.qrPayload, data.bookingCode), {
    path: ['qrPayload'],
    message: 'Dữ liệu mã QR phải là payload đã ký của đúng mã đặt chỗ và không chứa trường khác',
  });

/** Body của `POST /api/v1/notifications/booking-cancelled`: khách hủy vé theo chính sách (#43). */
export const bookingCancelledBodySchema = z.object({
  ...bookingEmailFields,
  /** Số tiền hoàn lại; `0` khi đơn không được hoàn tiền */
  refundAmountVnd: amountVndSchema,
  /** `true` khi Payment Service đã xác nhận hoàn tiền, `false` khi còn chờ xử lý */
  refunded: z.boolean({ error: 'refunded phải là true hoặc false' }),
  ticket: ticketDetailsSchema.optional(),
});

/** Body của `POST /api/v1/notifications/booking-refunded`: tiền về muộn khi đơn đã hết hạn hoặc đã hủy (#32). */
export const bookingRefundedBodySchema = z.object({
  ...bookingEmailFields,
  amountVnd: amountVndSchema,
  /** Mã lý do nội bộ, dùng để chọn câu giải thích; không hiển thị thẳng cho khách */
  reason: z
    .string({ error: 'Mã lý do là bắt buộc' })
    .max(64, 'Mã lý do tối đa 64 ký tự')
    .regex(/^[A-Z][A-Z0-9_]*$/, 'Mã lý do phải ở dạng UPPER_SNAKE_CASE'),
  refunded: z.boolean({ error: 'refunded phải là true hoặc false' }),
});
