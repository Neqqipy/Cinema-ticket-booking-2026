import { ROW_LABEL_REGEX, SEAT_TYPES } from './auditorium.js';
import { emailSchema, fullNameSchema, phoneSchema } from './auth.js';
import { z } from './openapi.js';
import { PAYMENT_STATUSES, bookingCodeSchema } from './payment.js';
import { holdTokenSchema } from './seat-holds.js';
import { showtimeBookingStatusSchema } from './showtimes.js';

/** Giới hạn số dòng combo bắp nước trong 1 đơn đặt vé. */
export const BOOKING_MAX_CONCESSION_LINES = 20;

/** Giới hạn số lượng tối đa của mỗi combo bắp nước trong 1 đơn. */
export const BOOKING_MAX_CONCESSION_QUANTITY = 20;

/** Giới hạn tần suất mặc định cho API tạo đơn đặt vé (10 lượt / 60 giây). */
export const BOOKING_CREATE_RATE_LIMIT_MAX = 10;
export const BOOKING_CREATE_RATE_LIMIT_WINDOW_MS = 60000;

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
