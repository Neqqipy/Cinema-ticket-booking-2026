import { PaginationMetaSchema, PaginationQuerySchema } from './common.js';
import { z } from './openapi.js';
import { BOOKING_CODE_REGEX, bookingCodeSchema } from './payment.js';
import { SHOWTIME_SORT_DIRECTIONS, showtimeBookingStatusSchema, showtimeStatusSchema } from './showtimes.js';

/** Độ dài tối đa chuỗi dữ liệu quét từ mã QR. */
export const QR_PAYLOAD_MAX_LENGTH = 512;

/** Danh sách cột cho phép sắp xếp danh sách khán giả (whitelist chống SQL Injection). */
export const CHECK_IN_SORT_FIELDS = Object.freeze(['createdAt', 'checkedInAt', 'bookingCode', 'customerName']);

/** Giới hạn tần suất mặc định cho API soát vé của nhân viên (60 lượt / 60 giây). */
export const CHECK_IN_DEFAULT_RATE_LIMIT_MAX = 60;
export const CHECK_IN_DEFAULT_RATE_LIMIT_WINDOW_MS = 60000;

const uuidField = (label) =>
  z.uuid({ error: `${label} phải là UUID hợp lệ` }).openapi({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: `Mã UUID của ${label.toLowerCase()}`,
  });

const isoDateTimeField = (label, example = '2026-12-22T12:00:00.000Z') =>
  z.iso
    .datetime({
      offset: true,
      error: `${label} phải đúng chuẩn ISO 8601 kèm múi giờ (ví dụ 2026-12-22T12:00:00Z)`,
    })
    .openapi({
      example,
      description: `${label} theo chuẩn ISO 8601 có múi giờ (lưu UTC timestamptz)`,
    });

/**
 * Chuẩn hóa mã đặt chỗ từ chuỗi thô hoặc payload JSON quét từ mã QR.
 * Hỗ trợ:
 * - Mã đặt chỗ trực tiếp (ví dụ `CVN-20261222-ABCD`, tự cắt khoảng trắng và chuyển chữ hoa).
 * - Chuỗi JSON chứa `bookingCode` hoặc `booking_code` (ví dụ `{"bookingCode":"CVN-20261222-ABCD"}`).
 *
 * @param {unknown} rawInput
 * @returns {{ ok: true, bookingCode: string } | { ok: false, message: string }}
 */
export function parseBookingCodeInput(rawInput) {
  if (typeof rawInput !== 'string') {
    return { ok: false, message: 'Dữ liệu mã vé phải là chuỗi ký tự' };
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, message: 'Mã đặt chỗ hoặc dữ liệu mã QR không được để trống' };
  }
  if (trimmed.length > QR_PAYLOAD_MAX_LENGTH) {
    return { ok: false, message: `Dữ liệu mã QR tối đa ${QR_PAYLOAD_MAX_LENGTH} ký tự` };
  }

  let candidate = trimmed;
  if (trimmed.startsWith('{')) {
    let parsedJson;
    try {
      parsedJson = JSON.parse(trimmed);
    } catch {
      return { ok: false, message: 'Dữ liệu mã QR không phải JSON hợp lệ' };
    }
    if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
      return { ok: false, message: 'Dữ liệu mã QR JSON phải là một đối tượng chứa mã đặt chỗ' };
    }
    const rawFromJson = parsedJson.bookingCode ?? parsedJson.booking_code;
    if (typeof rawFromJson !== 'string') {
      return { ok: false, message: 'Dữ liệu mã QR không chứa trường bookingCode hợp lệ' };
    }
    candidate = rawFromJson;
  }

  const normalized = candidate.trim().toUpperCase();
  if (normalized.length < 3 || normalized.length > 32 || !BOOKING_CODE_REGEX.test(normalized)) {
    return {
      ok: false,
      message: 'Mã đặt chỗ phải dài 3-32 ký tự và chỉ gồm chữ in hoa, chữ số và dấu gạch ngang',
    };
  }

  return { ok: true, bookingCode: normalized };
}

export const checkInRequestBodySchema = z
  .object({
    bookingCode: bookingCodeSchema.optional().openapi({
      example: 'CVN-20261222-ABCD',
      description: 'Mã đặt chỗ in trên vé (có thể bỏ trống nếu gửi qrPayload)',
    }),
    qrPayload: z
      .string({ error: 'Dữ liệu mã QR phải là chuỗi ký tự' })
      .trim()
      .min(1, 'Dữ liệu mã QR không được để trống')
      .max(QR_PAYLOAD_MAX_LENGTH, `Dữ liệu mã QR tối đa ${QR_PAYLOAD_MAX_LENGTH} ký tự`)
      .optional()
      .openapi({
        example: 'CVN-20261222-ABCD',
        description: 'Chuỗi dữ liệu quét trực tiếp từ mã QR (mã đặt chỗ thuần hoặc JSON chứa bookingCode)',
      }),
  })
  .superRefine((data, ctx) => {
    if (!data.bookingCode && !data.qrPayload) {
      ctx.addIssue({
        code: 'custom',
        path: ['bookingCode'],
        message: 'Cần cung cấp bookingCode hoặc qrPayload để soát vé',
      });
      return;
    }

    if (data.qrPayload) {
      const parsed = parseBookingCodeInput(data.qrPayload);
      if (!parsed.ok) {
        ctx.addIssue({
          code: 'custom',
          path: ['qrPayload'],
          message: parsed.message,
        });
        return;
      }
      if (data.bookingCode && data.bookingCode !== parsed.bookingCode) {
        ctx.addIssue({
          code: 'custom',
          path: ['qrPayload'],
          message: 'Mã đặt chỗ trong qrPayload không khớp với bookingCode đã gửi',
        });
      }
    }
  })
  .openapi('CheckInRequest');

export const listAttendeesQuerySchema = PaginationQuerySchema.extend({
  status: showtimeBookingStatusSchema.optional(),
  checkedIn: z
    .enum(['true', 'false'], {
      error: 'Tham số checkedIn chỉ nhận true hoặc false',
    })
    .optional()
    .openapi({
      example: 'true',
      description: 'Lọc theo trạng thái soát vé: true (đã check-in), false (chưa check-in)',
    }),
  bookingCode: z
    .string()
    .trim()
    .min(1, 'Mã đặt chỗ tìm kiếm không được để trống')
    .max(32, 'Mã đặt chỗ tìm kiếm tối đa 32 ký tự')
    .optional()
    .openapi({
      example: 'CVN-20261222',
      description: 'Lọc theo tiền tố mã đặt chỗ (không phân biệt hoa thường)',
    }),
  sortBy: z
    .enum(CHECK_IN_SORT_FIELDS, {
      error: `Trường sắp xếp chỉ nhận một trong: ${CHECK_IN_SORT_FIELDS.join(', ')}`,
    })
    .default('createdAt')
    .openapi({ example: 'createdAt', description: 'Cột sắp xếp theo whitelist' }),
  sortDir: z
    .enum(SHOWTIME_SORT_DIRECTIONS, {
      error: `Chiều sắp xếp chỉ nhận một trong: ${SHOWTIME_SORT_DIRECTIONS.join(', ')}`,
    })
    .default('desc')
    .openapi({ example: 'desc', description: 'Chiều sắp xếp tăng dần (asc) hoặc giảm dần (desc)' }),
}).openapi('ListAttendeesQuery');

export const CheckInConcessionItemSchema = z
  .object({
    name: z.string().min(1).openapi({ example: 'Combo Bắp Nước Đôi', description: 'Tên combo bắp nước' }),
    quantity: z.number().int().min(1).openapi({ example: 1, description: 'Số lượng combo' }),
  })
  .openapi('CheckInConcessionItem');

export const CheckInTicketDtoSchema = z
  .object({
    bookingId: uuidField('Đơn đặt vé'),
    bookingCode: z
      .string()
      .min(3)
      .max(32)
      .openapi({ example: 'CVN-20261222-ABCD', description: 'Mã đặt chỗ duy nhất' }),
    showtimeId: uuidField('Suất chiếu'),
    cinemaId: uuidField('Cụm rạp'),
    cinemaName: z.string().min(1).openapi({ example: 'CinemaVN Nguyễn Văn Cừ', description: 'Tên cụm rạp' }),
    auditoriumId: uuidField('Phòng chiếu'),
    auditoriumName: z.string().min(1).openapi({ example: 'Phòng 1 - 2D', description: 'Tên phòng chiếu' }),
    movieId: uuidField('Phim'),
    movieTitle: z.string().min(1).openapi({ example: 'Đất Rừng Phương Nam', description: 'Tên phim' }),
    showtimeStartsAt: isoDateTimeField('Thời gian bắt đầu suất chiếu', '2026-12-22T12:00:00.000Z'),
    showtimeEndsAt: isoDateTimeField('Thời gian kết thúc suất chiếu', '2026-12-22T14:05:00.000Z'),
    showtimeStatus: showtimeStatusSchema,
    customerName: z.string().min(1).max(100).openapi({ example: 'Nguyễn Văn An', description: 'Tên khán giả đặt vé' }),
    totalAmountVnd: z.number().int().min(0).openapi({ example: 190000, description: 'Tổng tiền đơn đặt vé (VND)' }),
    status: showtimeBookingStatusSchema,
    seatCount: z.number().int().min(0).openapi({ example: 2, description: 'Số lượng ghế hợp lệ trong vé' }),
    seats: z.array(z.string().min(1)).openapi({ example: ['A1', 'A2'], description: 'Danh sách mã ghế của vé' }),
    concessions: z
      .array(CheckInConcessionItemSchema)
      .openapi({ description: 'Danh sách combo bắp nước kèm theo vé (nếu có)' }),
    checkedInAt: isoDateTimeField('Thời điểm soát vé', '2026-12-22T11:45:00.000Z'),
    checkedInBy: uuidField('Nhân viên soát vé'),
    checkedInByName: z
      .string()
      .min(1)
      .nullable()
      .openapi({ example: 'Lê Thu Soát', description: 'Họ tên nhân viên thực hiện soát vé' }),
  })
  .openapi('CheckInTicket');

export const CheckInResponseSchema = z
  .object({
    data: CheckInTicketDtoSchema,
  })
  .openapi('CheckInResponse');

export const AttendeeItemDtoSchema = z
  .object({
    bookingId: uuidField('Đơn đặt vé'),
    bookingCode: z
      .string()
      .min(3)
      .max(32)
      .openapi({ example: 'CVN-20261222-ABCD', description: 'Mã đặt chỗ duy nhất' }),
    showtimeId: uuidField('Suất chiếu'),
    customerName: z.string().min(1).max(100).openapi({ example: 'Nguyễn Văn An', description: 'Tên khán giả' }),
    totalAmountVnd: z.number().int().min(0).openapi({ example: 190000, description: 'Tổng tiền đơn đặt vé (VND)' }),
    status: showtimeBookingStatusSchema,
    seatCount: z.number().int().min(0).openapi({ example: 2, description: 'Số ghế hiệu lực trong đơn' }),
    seats: z.array(z.string().min(1)).openapi({ example: ['A1', 'A2'], description: 'Danh sách mã ghế hiệu lực' }),
    checkedInAt: isoDateTimeField('Thời điểm soát vé', '2026-12-22T11:45:00.000Z').nullable(),
    checkedInBy: uuidField('Nhân viên soát vé').nullable(),
    checkedInByName: z
      .string()
      .min(1)
      .nullable()
      .openapi({ example: 'Lê Thu Soát', description: 'Họ tên nhân viên đã soát vé' }),
    createdAt: isoDateTimeField('Thời điểm tạo đơn', '2026-12-21T10:00:00.000Z'),
  })
  .openapi('ShowtimeAttendee');

export const AttendeeSummarySchema = z
  .object({
    totalBookings: z.number().int().min(0).openapi({ example: 45, description: 'Tổng số đơn của suất chiếu' }),
    totalConfirmed: z
      .number()
      .int()
      .min(0)
      .openapi({ example: 40, description: 'Tổng số đơn đã thanh toán (confirmed)' }),
    checkedInCount: z.number().int().min(0).openapi({ example: 28, description: 'Số đơn confirmed đã soát vé' }),
    pendingCheckInCount: z.number().int().min(0).openapi({ example: 12, description: 'Số đơn confirmed chưa soát vé' }),
    totalSeatsConfirmed: z
      .number()
      .int()
      .min(0)
      .openapi({ example: 80, description: 'Tổng số ghế hiệu lực của các đơn confirmed' }),
    checkedInSeatsCount: z
      .number()
      .int()
      .min(0)
      .openapi({ example: 54, description: 'Tổng số ghế hiệu lực đã soát vé' }),
  })
  .openapi('ShowtimeAttendeesSummary');

export const ShowtimeAttendeesResponseSchema = z
  .object({
    data: z.array(AttendeeItemDtoSchema),
    summary: AttendeeSummarySchema,
    meta: PaginationMetaSchema,
  })
  .openapi('ShowtimeAttendeesResponse');
