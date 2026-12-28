import { ROW_LABEL_REGEX, SEAT_TYPES } from './auditorium.js';
import { emailSchema, fullNameSchema, phoneSchema } from './auth.js';
import { PaginationMetaSchema } from './common.js';
import { z } from './openapi.js';
import { PAYMENT_STATUSES, bookingCodeSchema } from './payment.js';
import { holdTokenSchema } from './seat-holds.js';
import { showtimeBookingStatusSchema, showtimeStatusSchema } from './showtimes.js';

/** Giới hạn số dòng combo bắp nước trong 1 đơn đặt vé. */
export const BOOKING_MAX_CONCESSION_LINES = 20;

/** Giới hạn số lượng tối đa của mỗi combo bắp nước trong 1 đơn. */
export const BOOKING_MAX_CONCESSION_QUANTITY = 20;

/** Giới hạn tần suất mặc định cho API tạo đơn đặt vé (10 lượt / 60 giây). */
export const BOOKING_CREATE_RATE_LIMIT_MAX = 10;
export const BOOKING_CREATE_RATE_LIMIT_WINDOW_MS = 60000;

/** Giới hạn tần suất mặc định cho API tra cứu vé bằng mã đặt chỗ (20 lượt / 60 giây). */
export const BOOKING_LOOKUP_RATE_LIMIT_MAX = 20;
export const BOOKING_LOOKUP_RATE_LIMIT_WINDOW_MS = 60000;

/** Ngưỡng thời gian tối thiểu trước giờ chiếu cho phép hủy vé (BR-05: mặc định 120 phút = 2 giờ). */
export const BOOKING_CANCEL_MIN_MINUTES_DEFAULT = 120;

/** Giới hạn tần suất mặc định cho API hủy vé (10 lượt / 60 giây). */
export const BOOKING_CANCEL_RATE_LIMIT_MAX = 10;
export const BOOKING_CANCEL_RATE_LIMIT_WINDOW_MS = 60000;

/** Trạng thái xử lý hoàn tiền sau khi hủy vé. */
export const BOOKING_REFUND_STATUSES = Object.freeze(['refunded', 'pending_reconciliation', 'not_applicable']);

const optionalPhoneSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  phoneSchema.optional(),
);

export const BookingCustomerInputSchema = z
  .object({
    name: fullNameSchema,
    email: emailSchema,
    phone: optionalPhoneSchema,
  })
  .openapi('BookingCustomerInput', {
    description: 'Thông tin người nhận vé (bắt buộc với khách vãng lai, tùy chọn ghi đè với khách đăng nhập)',
  });

export const BookingConcessionInputSchema = z
  .object({
    concessionId: z.uuid('Mã combo bắp nước không đúng định dạng UUID').openapi({
      example: '77777777-7777-4777-8777-777777777701',
    }),
    quantity: z
      .number({ error: 'Số lượng combo phải là số nguyên dương' })
      .int('Số lượng combo phải là số nguyên dương')
      .min(1, 'Số lượng combo tối thiểu là 1')
      .max(BOOKING_MAX_CONCESSION_QUANTITY, `Mỗi combo chỉ được chọn tối đa ${BOOKING_MAX_CONCESSION_QUANTITY}`)
      .openapi({ example: 1 }),
  })
  .openapi('BookingConcessionInput');

/**
 * Body của `POST /api/v1/bookings` (hỗ trợ cả Customer đăng nhập và Guest Checkout).
 * Tuyệt đối không nhận giá vé, giá combo hay tổng tiền từ client - server tự tính lại từ CSDL.
 */
export const CreateBookingBodySchema = z
  .object({
    showtimeId: z.uuid('Mã suất chiếu không đúng định dạng UUID').openapi({
      example: '55555555-5555-4555-8555-555555555501',
    }),
    holdToken: holdTokenSchema.optional(),
    concessions: z
      .array(BookingConcessionInputSchema, { error: 'Danh sách combo bắp nước phải là một mảng' })
      .max(BOOKING_MAX_CONCESSION_LINES, `Tối đa ${BOOKING_MAX_CONCESSION_LINES} loại combo trong một đơn`)
      .default([])
      .refine(
        (items) => new Set(items.map((item) => item.concessionId)).size === items.length,
        'Danh sách combo bắp nước không được chứa mã trùng lặp',
      )
      .openapi({
        example: [{ concessionId: '77777777-7777-4777-8777-777777777701', quantity: 1 }],
      }),
    customer: BookingCustomerInputSchema.optional(),
  })
  .openapi('CreateBookingBody');

export const BookingTicketItemSchema = z
  .object({
    seatId: z.uuid().openapi({ example: '33333333-3333-4333-8333-333333333301' }),
    rowLabel: z.string().regex(ROW_LABEL_REGEX).openapi({ example: 'A' }),
    seatNumber: z.number().int().min(1).max(40).openapi({ example: 1 }),
    seatCode: z.string().min(2).max(10).openapi({ example: 'A1' }),
    seatType: z.enum(SEAT_TYPES).openapi({ example: 'standard' }),
    coupleGroup: z.string().max(20).nullable().openapi({ example: null }),
    priceVnd: z.number().int().min(0).openapi({ example: 95000 }),
  })
  .openapi('BookingTicketItem');

export const BookingConcessionLineSchema = z
  .object({
    concessionId: z.uuid().openapi({ example: '77777777-7777-4777-8777-777777777701' }),
    code: z.string().min(1).max(50).openapi({ example: 'COMBO_SOLO' }),
    name: z.string().min(1).max(150).openapi({ example: 'Combo Solo (1 Bắp Lớn + 1 Nước Lớn)' }),
    quantity: z.number().int().min(1).openapi({ example: 1 }),
    unitPriceVnd: z.number().int().min(0).openapi({ example: 89000 }),
    lineTotalVnd: z.number().int().min(0).openapi({ example: 89000 }),
  })
  .openapi('BookingConcessionLine');

export const BookingPaymentInfoSchema = z
  .object({
    id: z.uuid().openapi({ example: '99999999-9999-4999-8999-999999999901' }),
    status: z.enum(PAYMENT_STATUSES).openapi({ example: 'pending' }),
    amountVnd: z.number().int().min(0).openapi({ example: 279000 }),
    checkoutUrl: z.string().min(1).openapi({
      example: '/checkout/99999999-9999-4999-8999-999999999901?token=eyJhbGciOiJIUzI1NiJ9...',
      description: 'Liên kết cổng thanh toán giả lập kèm checkout token ngắn hạn',
    }),
  })
  .openapi('BookingPaymentInfo');

export const BookingDtoSchema = z
  .object({
    id: z.uuid().openapi({ example: '88888888-8888-4888-8888-888888888801' }),
    bookingCode: bookingCodeSchema,
    userId: z.uuid().nullable().openapi({ example: null }),
    showtimeId: z.uuid().openapi({ example: '55555555-5555-4555-8555-555555555501' }),
    customerName: z.string().min(1).max(100).openapi({ example: 'Nguyễn Văn An' }),
    customerEmail: z.email().max(254).openapi({ example: 'khach@example.com' }),
    customerPhone: z.string().max(20).nullable().openapi({ example: '0901234567' }),
    status: showtimeBookingStatusSchema.openapi({ example: 'pending_payment' }),
    tickets: z.array(BookingTicketItemSchema),
    concessions: z.array(BookingConcessionLineSchema),
    ticketsTotalVnd: z.number().int().min(0).openapi({ example: 190000 }),
    concessionsTotalVnd: z.number().int().min(0).openapi({ example: 89000 }),
    totalAmountVnd: z.number().int().min(0).openapi({ example: 279000 }),
    payment: BookingPaymentInfoSchema,
    createdAt: z.string().openapi({ example: '2026-12-25T15:00:00.000Z' }),
  })
  .openapi('Booking');

export const CreateBookingResponseSchema = z
  .object({
    data: BookingDtoSchema,
  })
  .openapi('CreateBookingResponse');

/** Body của `POST /api/v1/bookings/lookup`: tra cứu vé bằng mã đặt chỗ kèm email xác minh. */
export const BookingLookupBodySchema = z
  .object({
    bookingCode: z
      .string({ error: 'Mã đặt chỗ là bắt buộc' })
      .trim()
      .min(1, 'Vui lòng nhập mã đặt chỗ')
      .max(64, 'Mã đặt chỗ quá dài')
      .transform((value) => value.toUpperCase())
      .openapi({
        example: 'CVN-ABCD2345',
        description: 'Mã đặt chỗ cần tra cứu (không phân biệt chữ hoa/thường; sai định dạng sẽ trả 404 thống nhất)',
      }),
    email: emailSchema,
  })
  .openapi('BookingLookupBody', {
    description: 'Thông tin tra cứu vé gồm mã đặt chỗ và email đặt vé (gửi qua POST body để không lộ email trên URL)',
  });

export const BookingLookupCustomerSchema = z
  .object({
    name: z.string().min(1).max(100).openapi({ example: 'Nguyễn Văn An' }),
    emailMasked: z.string().min(1).max(254).openapi({
      example: 'ng***n@e***.com',
      description: 'Email người nhận vé đã che bớt PII',
    }),
    phoneMasked: z.string().max(32).nullable().openapi({
      example: '090****567',
      description: 'Số điện thoại người nhận vé đã che bớt PII (hoặc null nếu không cung cấp)',
    }),
  })
  .openapi('BookingLookupCustomer');

export const BookingLookupShowtimeSchema = z
  .object({
    id: z.uuid().openapi({ example: '55555555-5555-4555-8555-555555555501' }),
    startsAt: z.string().openapi({ example: '2026-12-26T12:30:00.000Z' }),
    endsAt: z.string().openapi({ example: '2026-12-26T14:40:00.000Z' }),
    format: z.string().min(1).max(20).openapi({ example: '2D' }),
    status: showtimeStatusSchema.openapi({ example: 'on_sale' }),
    movie: z.object({
      id: z.uuid().openapi({ example: '11111111-1111-4111-8111-111111111101' }),
      slug: z.string().min(1).max(200).openapi({ example: 'mai-2026' }),
      title: z.string().min(1).max(200).openapi({ example: 'Mai' }),
      posterUrl: z.string().nullable().openapi({ example: 'https://cdn.cinemavn.demo/posters/mai.jpg' }),
      ageRating: z.string().min(1).max(10).openapi({ example: 'T18' }),
      durationMinutes: z.number().int().min(1).openapi({ example: 131 }),
    }),
    cinema: z.object({
      id: z.uuid().openapi({ example: '22222222-2222-4222-8222-222222222201' }),
      name: z.string().min(1).max(150).openapi({ example: 'CineVN Nguyễn Văn Cừ' }),
      address: z.string().min(1).max(500).openapi({ example: '227 Nguyễn Văn Cừ, Quận 5, TP.HCM' }),
      city: z.string().min(1).max(100).openapi({ example: 'TP. Hồ Chí Minh' }),
    }),
    auditorium: z.object({
      id: z.uuid().openapi({ example: '33333333-3333-4333-8333-333333333301' }),
      name: z.string().min(1).max(100).openapi({ example: 'Phòng 1' }),
    }),
  })
  .openapi('BookingLookupShowtime');

export const BookingLookupDtoSchema = z
  .object({
    bookingCode: bookingCodeSchema,
    status: showtimeBookingStatusSchema.openapi({ example: 'confirmed' }),
    customer: BookingLookupCustomerSchema,
    showtime: BookingLookupShowtimeSchema,
    tickets: z.array(BookingTicketItemSchema),
    concessions: z.array(BookingConcessionLineSchema),
    ticketsTotalVnd: z.number().int().min(0).openapi({ example: 190000 }),
    concessionsTotalVnd: z.number().int().min(0).openapi({ example: 89000 }),
    totalAmountVnd: z.number().int().min(0).openapi({ example: 279000 }),
    qrPayload: z.string().nullable().openapi({
      example: '{"bookingCode":"CVN-ABCD2345","showtimeId":"55555555-5555-4555-8555-555555555501","sig":"..."}',
      description: 'Chuỗi mã QR đã ký HMAC-SHA256 (chỉ trả khi đơn ở trạng thái confirmed, còn lại là null)',
    }),
    checkedInAt: z.string().nullable().openapi({
      example: null,
      description: 'Thời điểm nhân viên rạp đã soát vé (ISO-8601) hoặc null nếu chưa soát',
    }),
    createdAt: z.string().openapi({ example: '2026-12-25T15:00:00.000Z' }),
  })
  .openapi('BookingLookup');

export const BookingLookupResponseSchema = z
  .object({
    data: BookingLookupDtoSchema,
  })
  .openapi('BookingLookupResponse');

/** Query của `GET /api/v1/bookings/me`: phân trang và lọc theo trạng thái đơn. */
export const listMyBookingsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1).openapi({ example: 1 }),
  pageSize: z.coerce.number().int().min(1).max(50).default(10).openapi({ example: 10 }),
  status: showtimeBookingStatusSchema.optional(),
  checkedIn: z
    .enum(['true', 'false'])
    .optional()
    .openapi({ description: 'Lọc vé đã soát (`true`) hoặc chưa soát (`false`)' }),
});

export const MyBookingListResponseSchema = z
  .object({
    data: z.array(BookingLookupDtoSchema),
    meta: PaginationMetaSchema,
  })
  .openapi('MyBookingListResponse');

const optionalEmailSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  emailSchema.optional(),
);

const optionalCancelReasonSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string({ error: 'Lý do hủy vé phải là chuỗi ký tự' }).trim().max(255, 'Lý do hủy vé tối đa 255 ký tự').optional(),
);

/** Body của `POST /api/v1/bookings/cancel`: hủy vé cho cả Customer đăng nhập và Guest Checkout (Issue #43). */
export const CancelBookingBodySchema = z
  .object({
    bookingCode: z
      .string({ error: 'Mã đặt chỗ là bắt buộc' })
      .trim()
      .min(1, 'Vui lòng nhập mã đặt chỗ')
      .max(64, 'Mã đặt chỗ quá dài')
      .transform((value) => value.toUpperCase())
      .openapi({
        example: 'CVN-ABCD2345',
        description: 'Mã đặt chỗ cần hủy (không phân biệt chữ hoa/thường)',
      }),
    email: optionalEmailSchema,
    reason: optionalCancelReasonSchema,
  })
  .openapi('CancelBookingBody', {
    description:
      'Yêu cầu hủy vé theo chính sách (BR-05). Khách vãng lai bắt buộc truyền kèm email đặt vé; khách hàng đăng nhập xác thực qua Bearer token.',
  });

export const CancelBookingResultSchema = z
  .object({
    bookingCode: bookingCodeSchema,
    status: z.literal('cancelled').openapi({ example: 'cancelled' }),
    refundAmountVnd: z.number().int().min(0).openapi({ example: 279000 }),
    refunded: z.boolean().openapi({
      example: true,
      description:
        'true nếu Payment Service đã xác nhận hoàn tiền, false nếu đang chờ đối soát hoặc không có tiền hoàn',
    }),
    refundStatus: z.enum(BOOKING_REFUND_STATUSES).openapi({
      example: 'refunded',
      description: 'Trạng thái hoàn tiền: refunded | pending_reconciliation | not_applicable',
    }),
    releasedSeatCount: z.number().int().min(0).openapi({ example: 2 }),
    cancelledAt: z.string().openapi({ example: '2026-12-26T10:00:00.000Z' }),
  })
  .openapi('CancelBookingResult');

export const CancelBookingResponseSchema = z
  .object({
    data: CancelBookingResultSchema,
  })
  .openapi('CancelBookingResponse');
