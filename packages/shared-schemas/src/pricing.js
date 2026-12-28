import { z } from './openapi.js';
import { PaginationMetaSchema, PaginationQuerySchema } from './common.js';

export const PRICING_FORMATS = Object.freeze(['2D', '3D', 'IMAX']);
export const PRICING_SEAT_TYPES = Object.freeze(['standard', 'vip', 'couple']);
export const PRICING_DAY_TYPES = Object.freeze(['weekday', 'weekend']);
export const PRICING_TIME_SLOT_REGEX = /^[a-z][a-z0-9_]*$/;
export const CONCESSION_CODE_REGEX = /^[A-Z0-9][A-Z0-9_]*$/;

/**
 * TODO(FB-006 / FB-009 — Needs Team Decision):
 * Hợp đồng mốc `end_time = '24:00:00'` giữa DB, API và Frontend đang chờ nhóm thống nhất.
 * Validator thời gian được cô lập tại đây để tương thích với PostgreSQL `TIME` và seed `late_night`
 * (`22:00:00` – `24:00:00`) hiện có trên `main`, đồng thời dễ dàng chuyển đổi nếu nhóm chốt phương án khác.
 */
export const PRICING_START_TIME_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
export const PRICING_END_TIME_REGEX = /^(?:(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?|24:00(?::00)?)$/;

export const PRICING_RULE_SORT_FIELDS = Object.freeze([
  'name',
  '-name',
  'format',
  '-format',
  'seatType',
  '-seatType',
  'dayType',
  '-dayType',
  'startTime',
  '-startTime',
  'priceVnd',
  '-priceVnd',
  'priority',
  '-priority',
  'createdAt',
  '-createdAt',
]);

export const CONCESSION_SORT_FIELDS = Object.freeze([
  'code',
  '-code',
  'name',
  '-name',
  'priceVnd',
  '-priceVnd',
  'createdAt',
  '-createdAt',
]);

const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';

const booleanQuerySchema = z.preprocess((val) => {
  if (val === 'true' || val === true) return true;
  if (val === 'false' || val === false) return false;
  return val;
}, z.boolean());

/** Chuẩn hóa chuỗi giờ `HH:mm` hoặc `HH:mm:ss` thành `HH:mm:ss` (hỗ trợ `24:00:00`). */
export function normalizeTimeString(value) {
  const trimmed = String(value).trim();
  return trimmed.length === 5 ? `${trimmed}:00` : trimmed;
}

/** Chuyển chuỗi giờ `HH:mm[:ss]` (`00:00:00`..`24:00:00`) sang số giây kể từ 00:00:00. */
export function timeStringToSeconds(value) {
  const normalized = normalizeTimeString(value);
  const [hours, minutes, seconds] = normalized.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

/** Kiểm tra 2 khoảng nửa mở `[aStart, aEnd)` và `[bStart, bEnd)` có chồng lấp nhau không. */
export function isHalfOpenTimeRangeOverlap(aStart, aEnd, bStart, bEnd) {
  const aStartSec = timeStringToSeconds(aStart);
  const aEndSec = timeStringToSeconds(aEnd);
  const bStartSec = timeStringToSeconds(bStart);
  const bEndSec = timeStringToSeconds(bEnd);
  return aStartSec < bEndSec && aEndSec > bStartSec;
}

export const PricingIdParamSchema = z
  .object({
    id: z.uuid('ID không đúng định dạng UUID').openapi({
      example: '66666666-6666-4666-8666-666666666601',
      description: 'Định danh UUID của tài nguyên',
    }),
  })
  .openapi('PricingIdParam');

const startTimeField = z
  .string()
  .trim()
  .regex(PRICING_START_TIME_REGEX, 'Giờ bắt đầu phải theo định dạng HH:mm hoặc HH:mm:ss (00:00:00–23:59:59)')
  .transform(normalizeTimeString)
  .openapi({ example: '17:00:00', description: 'Mốc bắt đầu khung giờ (Asia/Ho_Chi_Minh)' });

const endTimeField = z
  .string()
  .trim()
  .regex(PRICING_END_TIME_REGEX, 'Giờ kết thúc phải theo định dạng HH:mm hoặc HH:mm:ss (00:00:00–24:00:00)')
  .transform(normalizeTimeString)
  .openapi({
    example: '24:00:00',
    description: 'Mốc kết thúc khung giờ nửa mở [startTime, endTime) (tạm hỗ trợ 24:00:00 theo DB/seed hiện tại)',
  });

export const PricingRuleSchema = z
  .object({
    id: z.uuid().openapi({ example: '66666666-6666-4666-8666-666666666601' }),
    name: z.string().min(1).max(150).openapi({ example: '2D · STANDARD · Ngày thường · Tối (17:00-22:00)' }),
    format: z.enum(PRICING_FORMATS).openapi({ example: '2D' }),
    seatType: z.enum(PRICING_SEAT_TYPES).openapi({ example: 'standard' }),
    dayType: z.enum(PRICING_DAY_TYPES).openapi({ example: 'weekday' }),
    timeSlot: z.string().regex(PRICING_TIME_SLOT_REGEX).max(30).openapi({ example: 'evening' }),
    startTime: z.string().regex(PRICING_START_TIME_REGEX).openapi({ example: '17:00:00' }),
    endTime: z.string().regex(PRICING_END_TIME_REGEX).openapi({ example: '22:00:00' }),
    priceVnd: z.number().int().min(0).openapi({ example: 100000 }),
    priority: z.number().int().openapi({ example: 0 }),
    isActive: z.boolean().openapi({ example: true }),
    createdAt: z.union([z.string(), z.date()]).openapi({ example: '2026-12-20T10:00:00.000Z' }),
    updatedAt: z.union([z.string(), z.date()]).openapi({ example: '2026-12-20T10:00:00.000Z' }),
  })
  .openapi('PricingRule');

export const CreatePricingRuleBodySchema = z
  .object({
    name: z.string().trim().min(2, 'Tên quy tắc giá tối thiểu 2 ký tự').max(150, 'Tên quy tắc giá tối đa 150 ký tự'),
    format: z.enum(PRICING_FORMATS, { error: 'Định dạng phòng chiếu phải là 2D, 3D hoặc IMAX' }),
    seatType: z.enum(PRICING_SEAT_TYPES, { error: 'Loại ghế phải là standard, vip hoặc couple' }),
    dayType: z.enum(PRICING_DAY_TYPES, { error: 'Loại ngày phải là weekday hoặc weekend' }),
    timeSlot: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'timeSlot tối thiểu 2 ký tự')
      .max(30, 'timeSlot tối đa 30 ký tự')
      .regex(PRICING_TIME_SLOT_REGEX, 'timeSlot phải dùng snake_case bắt đầu bằng chữ thường (a-z)'),
    startTime: startTimeField,
    endTime: endTimeField,
    priceVnd: z.number().int('Giá vé phải là số nguyên VND').min(0, 'Giá vé không được âm'),
    priority: z.number().int('Độ ưu tiên phải là số nguyên').default(0),
    isActive: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (timeStringToSeconds(data.startTime) >= timeStringToSeconds(data.endTime)) {
      ctx.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'Giờ kết thúc (endTime) phải lớn hơn giờ bắt đầu (startTime)',
      });
    }
  })
  .openapi('CreatePricingRuleBody');

export const UpdatePricingRuleBodySchema = z
  .object({
    name: z.string().trim().min(2, 'Tên quy tắc giá tối thiểu 2 ký tự').max(150).optional(),
    format: z.enum(PRICING_FORMATS).optional(),
    seatType: z.enum(PRICING_SEAT_TYPES).optional(),
    dayType: z.enum(PRICING_DAY_TYPES).optional(),
    timeSlot: z.string().trim().toLowerCase().min(2).max(30).regex(PRICING_TIME_SLOT_REGEX).optional(),
    startTime: startTimeField.optional(),
    endTime: endTimeField.optional(),
    priceVnd: z.number().int('Giá vé phải là số nguyên VND').min(0, 'Giá vé không được âm').optional(),
    priority: z.number().int('Độ ưu tiên phải là số nguyên').optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message: 'Cần cung cấp ít nhất một trường để cập nhật quy tắc giá',
      });
    }
    if (data.startTime !== undefined && data.endTime !== undefined) {
      if (timeStringToSeconds(data.startTime) >= timeStringToSeconds(data.endTime)) {
        ctx.addIssue({
          code: 'custom',
          path: ['endTime'],
          message: 'Giờ kết thúc (endTime) phải lớn hơn giờ bắt đầu (startTime)',
        });
      }
    }
  })
  .openapi('UpdatePricingRuleBody');

export const ListPricingRulesQuerySchema = PaginationQuerySchema.extend({
  format: z.enum(PRICING_FORMATS).optional(),
  seatType: z.enum(PRICING_SEAT_TYPES).optional(),
  dayType: z.enum(PRICING_DAY_TYPES).optional(),
  timeSlot: z.string().trim().toLowerCase().regex(PRICING_TIME_SLOT_REGEX).optional(),
  isActive: booleanQuerySchema.optional(),
  sort: z
    .enum(PRICING_RULE_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ. Chỉ chấp nhận: ${PRICING_RULE_SORT_FIELDS.join(', ')}`,
    })
    .default('format'),
}).openapi('ListPricingRulesQuery');

export const PricingRuleListResponseSchema = z
  .object({
    data: z.array(PricingRuleSchema),
    meta: PaginationMetaSchema,
  })
  .openapi('PricingRuleListResponse');

export const PricingRuleSingleResponseSchema = z
  .object({
    data: PricingRuleSchema,
  })
  .openapi('PricingRuleSingleResponse');

export const ConcessionSchema = z
  .object({
    id: z.uuid().openapi({ example: '77777777-7777-4777-8777-777777777701' }),
    code: z.string().regex(CONCESSION_CODE_REGEX).max(50).openapi({ example: 'COMBO_SOLO' }),
    name: z.string().min(1).max(150).openapi({ example: 'Combo Solo (1 Bắp Lớn + 1 Nước Lớn)' }),
    description: z.string().openapi({ example: '1 hộp bắp rang bơ cỡ lớn và 1 ly nước ngọt 22oz.' }),
    priceVnd: z.number().int().min(0).openapi({ example: 89000 }),
    imageUrl: z.string().nullable().openapi({ example: '/images/concessions/combo-solo.jpg' }),
    isAvailable: z.boolean().openapi({ example: true }),
    createdAt: z.union([z.string(), z.date()]).openapi({ example: '2026-12-20T10:00:00.000Z' }),
    updatedAt: z.union([z.string(), z.date()]).openapi({ example: '2026-12-20T10:00:00.000Z' }),
  })
  .openapi('Concession');

const safeConcessionImageUrlSchema = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
  z
    .string()
    .trim()
    .max(1000, 'Đường dẫn ảnh tối đa 1000 ký tự')
    .refine(
      (val) => {
        if (val.startsWith('/')) return !val.startsWith('//') && !val.startsWith('/\\') && val.length > 1;
        try {
          const parsed = new URL(val);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message: 'imageUrl chỉ chấp nhận đường dẫn nội bộ bắt đầu bằng / hoặc URL http(s):// hợp lệ' },
    )
    .nullable(),
);

export const CreateConcessionBodySchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, 'Mã combo tối thiểu 2 ký tự')
      .max(50, 'Mã combo tối đa 50 ký tự')
      .regex(CONCESSION_CODE_REGEX, 'Mã combo chỉ gồm chữ in hoa, số và dấu gạch dưới')
      .openapi({ example: 'COMBO_SOLO' }),
    name: z.string().trim().min(2, 'Tên combo tối thiểu 2 ký tự').max(150, 'Tên combo tối đa 150 ký tự'),
    description: z.string().trim().max(2000).default(''),
    priceVnd: z.number().int('Giá combo phải là số nguyên VND').min(0, 'Giá combo không được âm'),
    imageUrl: safeConcessionImageUrlSchema.optional(),
    isAvailable: z.boolean().default(true),
  })
  .openapi('CreateConcessionBody');

export const UpdateConcessionBodySchema = z
  .object({
    code: z.string().trim().toUpperCase().min(2).max(50).regex(CONCESSION_CODE_REGEX).optional(),
    name: z.string().trim().min(2).max(150).optional(),
    description: z.string().trim().max(2000).optional(),
    priceVnd: z.number().int('Giá combo phải là số nguyên VND').min(0, 'Giá combo không được âm').optional(),
    imageUrl: safeConcessionImageUrlSchema.optional(),
    isAvailable: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật combo bắp nước',
  })
  .openapi('UpdateConcessionBody');

export const ListConcessionsQuerySchema = PaginationQuerySchema.extend({
  q: z.string().trim().min(1).max(150).optional(),
  isAvailable: booleanQuerySchema.optional(),
  sort: z
    .enum(CONCESSION_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ. Chỉ chấp nhận: ${CONCESSION_SORT_FIELDS.join(', ')}`,
    })
    .default('name'),
}).openapi('ListConcessionsQuery');

export const ConcessionListResponseSchema = z
  .object({
    data: z.array(ConcessionSchema),
    meta: PaginationMetaSchema,
  })
  .openapi('ConcessionListResponse');

export const ConcessionSingleResponseSchema = z
  .object({
    data: ConcessionSchema,
  })
  .openapi('ConcessionSingleResponse');

/** Lỗi nghiệp vụ thuần khiết của hàm tính tổng tiền dùng chung FE/BE. */
export class OrderCalculationError extends Error {
  /**
   * @param {string} code Mã lỗi (ví dụ: `INVALID_COUPLE_PAIR`, `PRICING_RULE_NOT_FOUND`, `INVALID_ORDER_INPUT`)
   * @param {string} message Thông báo tiếng Việt rõ ràng
   */
  constructor(code, message) {
    super(message);
    this.name = 'OrderCalculationError';
    this.code = code;
  }
}

const vnDateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: VIETNAM_TIMEZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/**
 * Quy đổi thời điểm suất chiếu (`Date` hoặc ISO string) sang ngữ cảnh ngày/giờ Việt Nam (`Asia/Ho_Chi_Minh`).
 * Thứ 7 (`Sat`) và Chủ nhật (`Sun`) thuộc `weekend`; Thứ 2–Thứ 6 thuộc `weekday`.
 */
export function resolveVietnamShowtimeContext(startsAt) {
  const date = startsAt instanceof Date ? startsAt : new Date(startsAt);
  if (Number.isNaN(date.getTime())) {
    throw new OrderCalculationError('INVALID_ORDER_INPUT', 'Thời điểm bắt đầu suất chiếu (startsAt) không hợp lệ');
  }

  const parts = Object.fromEntries(vnDateTimeFormatter.formatToParts(date).map((p) => [p.type, p.value]));
  const dayType = parts.weekday === 'Sat' || parts.weekday === 'Sun' ? 'weekend' : 'weekday';
  const hour = parts.hour === '24' ? '00' : parts.hour;
  const localTime = `${hour}:${parts.minute}:${parts.second}`;

  return {
    timezone: VIETNAM_TIMEZONE,
    dayType,
    localTime,
    timeSeconds: timeStringToSeconds(localTime),
  };
}

/** Tìm quy tắc giá đang hoạt động khớp `(format, seatType, dayType)` với khoảng nửa mở `[startTime, endTime)`. */
export function matchPricingRule({ pricingRules, format, seatType, dayType, timeSeconds }) {
  const candidates = pricingRules.filter((rule) => {
    const isActive = rule.isActive ?? rule.is_active ?? true;
    if (!isActive) return false;
    if (rule.format !== format) return false;
    if ((rule.seatType ?? rule.seat_type) !== seatType) return false;
    if ((rule.dayType ?? rule.day_type) !== dayType) return false;

    const startSec = timeStringToSeconds(rule.startTime ?? rule.start_time);
    const endSec = timeStringToSeconds(rule.endTime ?? rule.end_time);
    return timeSeconds >= startSec && timeSeconds < endSec;
  });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const prioDiff = Number(b.priority ?? 0) - Number(a.priority ?? 0);
    if (prioDiff !== 0) return prioDiff;
    return timeStringToSeconds(a.startTime ?? a.start_time) - timeStringToSeconds(b.startTime ?? b.start_time);
  });

  return candidates[0];
}

/**
 * Hàm thuần khiết tính tổng tiền đơn đặt vé (VND số nguyên) dùng chung giữa FE (`apps/web`) và BE (`services/api`).
 * Không truy cập CSDL, mạng, filesystem hay biến môi trường.
 *
 * Quy ước giá ghế đôi (`couple`, FB-008):
 * - `pricing_rules.price_vnd` cho `seatType = 'couple'` là giá của **cả cặp 2 ghế** cùng `coupleGroup`
 *   (khớp bảng seed hiện tại: 2D standard 85.000 ₫, vip 105.000 ₫, couple 195.000 ₫/cặp).
 * - Khi phân bổ về từng dòng `booking_seats` (2 dòng/cặp), tách nguyên VND `Math.ceil(p/2)` và `Math.floor(p/2)`
 *   để `SUM(booking_seats.price_vnd)` luôn bằng chính xác `pairPriceVnd` (khớp báo cáo doanh thu #34).
 *
 * @param {object} input
 * @param {'2D'|'3D'|'IMAX'} input.format
 * @param {Date|string} input.startsAt
 * @param {Array<{ seatId?: string, seatType: 'standard'|'vip'|'couple', coupleGroup?: string|null }>} input.seats
 * @param {Array<{ concessionId?: string, code?: string, name?: string, priceVnd: number, quantity: number }>} [input.concessions]
 * @param {Array<object>} input.pricingRules
 */
export function calculateOrderTotal({ format, startsAt, seats, concessions = [], pricingRules }) {
  if (!PRICING_FORMATS.includes(format)) {
    throw new OrderCalculationError('INVALID_ORDER_INPUT', `Định dạng phòng chiếu không hợp lệ: "${format}"`);
  }
  if (!Array.isArray(seats)) {
    throw new OrderCalculationError('INVALID_ORDER_INPUT', 'Danh sách ghế (seats) phải là một mảng');
  }
  if (!Array.isArray(concessions)) {
    throw new OrderCalculationError('INVALID_ORDER_INPUT', 'Danh sách combo bắp nước (concessions) phải là một mảng');
  }
  if (!Array.isArray(pricingRules)) {
    throw new OrderCalculationError('INVALID_ORDER_INPUT', 'Danh sách quy tắc giá (pricingRules) phải là một mảng');
  }

  const context = resolveVietnamShowtimeContext(startsAt);

  // Kiểm tra tính trọn cặp của ghế đôi (couple) trước khi tính tiền
  const coupleGroupCounts = new Map();
  for (const seat of seats) {
    if (!seat || !PRICING_SEAT_TYPES.includes(seat.seatType)) {
      throw new OrderCalculationError('INVALID_ORDER_INPUT', `Loại ghế không hợp lệ: "${seat?.seatType}"`);
    }
    if (seat.seatType === 'couple') {
      const groupKey = typeof seat.coupleGroup === 'string' ? seat.coupleGroup.trim() : '';
      if (!groupKey) {
        throw new OrderCalculationError('INVALID_COUPLE_PAIR', 'Ghế đôi phải có mã cặp (coupleGroup) hợp lệ');
      }
      coupleGroupCounts.set(groupKey, (coupleGroupCounts.get(groupKey) ?? 0) + 1);
    }
  }
  for (const [groupKey, count] of coupleGroupCounts.entries()) {
    if (count !== 2) {
      throw new OrderCalculationError(
        'INVALID_COUPLE_PAIR',
        `Ghế đôi (${groupKey}) phải được chọn trọn cặp 2 ghế liền kề`,
      );
    }
  }

  const coupleGroupSeen = new Map();
  const ticketLines = [];
  let ticketsTotalVnd = 0;

  for (const seat of seats) {
    const rule = matchPricingRule({
      pricingRules,
      format,
      seatType: seat.seatType,
      dayType: context.dayType,
      timeSeconds: context.timeSeconds,
    });

    if (!rule) {
      throw new OrderCalculationError(
        'PRICING_RULE_NOT_FOUND',
        `Không tìm thấy quy tắc giá cho ${format} / ${seat.seatType} / ${context.dayType} tại ${context.localTime} (${VIETNAM_TIMEZONE})`,
      );
    }

    const rulePriceVnd = Number(rule.priceVnd ?? rule.price_vnd);
    if (!Number.isInteger(rulePriceVnd) || rulePriceVnd < 0) {
      throw new OrderCalculationError('INVALID_ORDER_INPUT', 'Giá vé trong quy tắc giá phải là số nguyên không âm');
    }

    let unitPriceVnd = rulePriceVnd;
    if (seat.seatType === 'couple') {
      const groupKey = seat.coupleGroup.trim();
      const indexInPair = coupleGroupSeen.get(groupKey) ?? 0;
      coupleGroupSeen.set(groupKey, indexInPair + 1);
      unitPriceVnd = indexInPair === 0 ? Math.ceil(rulePriceVnd / 2) : Math.floor(rulePriceVnd / 2);
    }

    ticketsTotalVnd += unitPriceVnd;
    ticketLines.push({
      seatId: seat.seatId ?? null,
      seatType: seat.seatType,
      coupleGroup: seat.seatType === 'couple' ? seat.coupleGroup.trim() : null,
      pricingRuleId: rule.id ?? null,
      timeSlot: rule.timeSlot ?? rule.time_slot ?? null,
      priceVnd: unitPriceVnd,
    });
  }

  const concessionLines = [];
  let concessionsTotalVnd = 0;

  for (const item of concessions) {
    const quantity = item?.quantity;
    const unitPriceVnd = item?.priceVnd;
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new OrderCalculationError('INVALID_ORDER_INPUT', 'Số lượng combo bắp nước phải là số nguyên dương');
    }
    if (!Number.isInteger(unitPriceVnd) || unitPriceVnd < 0) {
      throw new OrderCalculationError('INVALID_ORDER_INPUT', 'Đơn giá combo bắp nước phải là số nguyên VND không âm');
    }

    const lineTotalVnd = unitPriceVnd * quantity;
    concessionsTotalVnd += lineTotalVnd;
    concessionLines.push({
      concessionId: item.concessionId ?? null,
      code: item.code ?? null,
      name: item.name ?? null,
      quantity,
      unitPriceVnd,
      lineTotalVnd,
    });
  }

  return {
    currency: 'VND',
    timezone: context.timezone,
    dayType: context.dayType,
    localTime: context.localTime,
    tickets: ticketLines,
    concessions: concessionLines,
    ticketsTotalVnd,
    concessionsTotalVnd,
    totalAmountVnd: ticketsTotalVnd + concessionsTotalVnd,
  };
}
