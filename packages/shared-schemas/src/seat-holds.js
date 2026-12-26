import { z } from './openapi.js';
import { AUDITORIUM_FORMATS, ROW_LABEL_REGEX, SEAT_TYPES } from './auditorium.js';

export const SEAT_AVAILABILITY_STATUSES = Object.freeze(['available', 'held', 'booked', 'unavailable']);
export const HOLD_TOKEN_MIN_LENGTH = 16;
export const HOLD_TOKEN_MAX_LENGTH = 128;
export const HOLD_TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
export const DEFAULT_SEAT_HOLD_TTL_SECONDS = 420;

export const holdTokenSchema = z
  .string({ error: 'Mã phiên giữ ghế phải là chuỗi ký tự' })
  .trim()
  .regex(HOLD_TOKEN_REGEX, 'Mã phiên giữ ghế phải dài 16-128 ký tự (chữ, số, gạch dưới hoặc gạch ngang)')
  .openapi({
    example: '9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d',
    description: 'Token định danh phiên giữ ghế tạm thời (tự sinh phía server ở lần giữ đầu tiên)',
  });

/** Query rỗng cho `GET /api/v1/showtimes/:id/seats`; `holdToken` chỉ nhận qua header `X-Hold-Token`. */
export const showtimeSeatsQuerySchema = z.object({}).openapi('ShowtimeSeatsQuery');

export const ShowtimeSeatItemSchema = z
  .object({
    id: z.uuid().openapi({ example: '33333333-3333-4333-8333-333333333301' }),
    rowLabel: z.string().regex(ROW_LABEL_REGEX).openapi({ example: 'A' }),
    seatNumber: z.number().int().min(1).max(40).openapi({ example: 1 }),
    seatType: z.enum(SEAT_TYPES).openapi({ example: 'standard' }),
    coupleGroup: z.string().max(20).nullable().openapi({ example: null }),
    isActive: z.boolean().openapi({ example: true }),
    status: z.enum(SEAT_AVAILABILITY_STATUSES).openapi({ example: 'available' }),
    heldByMe: z.boolean().openapi({ example: false }),
    holdExpiresAt: z.string().nullable().openapi({ example: null }),
  })
  .openapi('ShowtimeSeatItem');

export const ShowtimeSeatsSummarySchema = z
  .object({
    total: z.number().int().min(0).openapi({ example: 80 }),
    available: z.number().int().min(0).openapi({ example: 74 }),
    held: z.number().int().min(0).openapi({ example: 2 }),
    booked: z.number().int().min(0).openapi({ example: 4 }),
    unavailable: z.number().int().min(0).openapi({ example: 0 }),
  })
  .openapi('ShowtimeSeatsSummary');

export const ShowtimeSeatsResponseSchema = z
  .object({
    data: z.object({
      showtimeId: z.uuid().openapi({ example: '55555555-5555-4555-8555-555555555501' }),
      auditoriumId: z.uuid().openapi({ example: '22222222-2222-4222-8222-222222222201' }),
      format: z.enum(AUDITORIUM_FORMATS).openapi({ example: '2D' }),
      startsAt: z.string().openapi({ example: '2026-12-25T12:00:00.000Z' }),
      status: z.string().openapi({ example: 'on_sale' }),
      summary: ShowtimeSeatsSummarySchema,
      seats: z.array(ShowtimeSeatItemSchema),
    }),
  })
  .openapi('ShowtimeSeatsResponse');

export const createSeatHoldBodySchema = z
  .object({
    showtimeId: z.uuid('Mã suất chiếu không đúng định dạng UUID').openapi({
      example: '55555555-5555-4555-8555-555555555501',
    }),
    seatIds: z
      .array(z.uuid('Mã ghế không đúng định dạng UUID'), { error: 'Danh sách ghế phải là mảng UUID' })
      .min(1, 'Vui lòng chọn ít nhất 1 ghế')
      .max(20, 'Số lượng ghế trong một yêu cầu không hợp lệ')
      .refine((ids) => new Set(ids).size === ids.length, 'Danh sách ghế không được chứa mã trùng lặp')
      .openapi({
        example: ['33333333-3333-4333-8333-333333333301', '33333333-3333-4333-8333-333333333302'],
      }),
    holdToken: holdTokenSchema.optional(),
  })
  .openapi('CreateSeatHoldBody');

export const SeatHoldDtoSchema = z
  .object({
    holdToken: holdTokenSchema,
    showtimeId: z.uuid().openapi({ example: '55555555-5555-4555-8555-555555555501' }),
    seatIds: z.array(z.uuid()).openapi({
      example: ['33333333-3333-4333-8333-333333333301', '33333333-3333-4333-8333-333333333302'],
    }),
    expiresAt: z.string().openapi({ example: '2026-12-22T08:07:00.000Z' }),
    ttlSeconds: z.number().int().positive().openapi({ example: 420 }),
  })
  .openapi('SeatHold');

export const SeatHoldResponseSchema = z
  .object({
    data: SeatHoldDtoSchema,
  })
  .openapi('SeatHoldResponse');

export const releaseSeatHoldParamsSchema = z
  .object({
    holdToken: holdTokenSchema,
  })
  .openapi('ReleaseSeatHoldParams');

export const releaseSeatHoldQuerySchema = z
  .object({
    showtimeId: z.uuid('Mã suất chiếu không đúng định dạng UUID').optional().openapi({
      example: '55555555-5555-4555-8555-555555555501',
    }),
  })
  .openapi('ReleaseSeatHoldQuery');
