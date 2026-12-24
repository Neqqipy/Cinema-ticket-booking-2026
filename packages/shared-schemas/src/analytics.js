import { PaginationMetaSchema, PaginationQuerySchema } from './common.js';
import { z } from './openapi.js';

export const ANALYTICS_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const ANALYTICS_GROUP_BY = Object.freeze(['day', 'week', 'month']);
export const ANALYTICS_MAX_RANGE_DAYS = 366;
export const ANALYTICS_DEFAULT_TOP_MOVIES_LIMIT = 10;
export const ANALYTICS_MAX_TOP_MOVIES_LIMIT = 50;

export const ANALYTICS_MOVIE_SORT_FIELDS = Object.freeze([
  'revenueVnd',
  '-revenueVnd',
  'ticketsSold',
  '-ticketsSold',
  'bookingCount',
  '-bookingCount',
  'showtimeCount',
  '-showtimeCount',
  'occupancyRate',
  '-occupancyRate',
  'movieTitle',
  '-movieTitle',
]);

export const ANALYTICS_CINEMA_SORT_FIELDS = Object.freeze([
  'revenueVnd',
  '-revenueVnd',
  'ticketsSold',
  '-ticketsSold',
  'bookingCount',
  '-bookingCount',
  'showtimeCount',
  '-showtimeCount',
  'occupancyRate',
  '-occupancyRate',
  'cinemaName',
  '-cinemaName',
]);

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_WITH_OFFSET_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const vietnamDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ANALYTICS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Kiểm tra chuỗi ngày `YYYY-MM-DD` có tồn tại thật trên lịch Gregory hay không
 * (tránh trường hợp `2026-02-30` bị `Date` tự cuộn sang `2026-03-02`).
 *
 * @param {string} value
 */
export function isValidDateOnlyString(value) {
  const match = DATE_ONLY_REGEX.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

/**
 * Chuyển một `Date` UTC sang khóa ngày `YYYY-MM-DD` theo múi giờ `Asia/Ho_Chi_Minh`.
 *
 * @param {Date} date
 */
export function formatVietnamDateKey(date) {
  return vietnamDateFormatter.format(date);
}

/**
 * Phân tích mốc `from`/`to` chấp nhận `YYYY-MM-DD` (theo giờ Việt Nam `+07:00`)
 * hoặc ISO 8601 có múi giờ.
 *
 * @param {string} value
 * @param {'start' | 'end'} bound
 * @returns {{ kind: 'date' | 'datetime', date: Date, dateKey: string } | null}
 */
export function parseAnalyticsDateBound(value, bound) {
  const trimmed = String(value).trim();
  if (DATE_ONLY_REGEX.test(trimmed)) {
    if (!isValidDateOnlyString(trimmed)) return null;
    const suffix = bound === 'start' ? 'T00:00:00.000+07:00' : 'T23:59:59.999+07:00';
    const date = new Date(`${trimmed}${suffix}`);
    if (Number.isNaN(date.getTime())) return null;
    return { kind: 'date', date, dateKey: trimmed };
  }
  if (!ISO_DATETIME_WITH_OFFSET_REGEX.test(trimmed)) return null;
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return { kind: 'datetime', date, dateKey: formatVietnamDateKey(date) };
}

const uuidField = (label) =>
  z.uuid({ error: `${label} phải là UUID hợp lệ` }).openapi({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: `Mã UUID của ${label.toLowerCase()}`,
  });

const dateBoundField = (label, bound, example) =>
  z
    .string()
    .trim()
    .refine((value) => parseAnalyticsDateBound(value, bound) !== null, {
      message: `${label} phải đúng định dạng YYYY-MM-DD hoặc ISO 8601 kèm múi giờ`,
    })
    .openapi({
      example,
      description: `${label} (YYYY-MM-DD hiểu theo múi giờ ${ANALYTICS_TIMEZONE}, hoặc ISO 8601 có offset)`,
    });

function validateAnalyticsDateRange(data, ctx) {
  if (!data.from || !data.to) return;
  const fromParsed = parseAnalyticsDateBound(data.from, 'start');
  const toParsed = parseAnalyticsDateBound(data.to, 'end');
  if (!fromParsed || !toParsed) return;

  if (fromParsed.date.getTime() > toParsed.date.getTime()) {
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: 'Mốc thời gian kết thúc phải lớn hơn hoặc bằng mốc bắt đầu',
    });
    return;
  }

  const spanDays = (toParsed.date.getTime() - fromParsed.date.getTime()) / MS_PER_DAY;
  if (spanDays > ANALYTICS_MAX_RANGE_DAYS) {
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: `Khoảng thời gian thống kê tối đa ${ANALYTICS_MAX_RANGE_DAYS} ngày`,
    });
  }
}

const analyticsGroupByField = z
  .enum(ANALYTICS_GROUP_BY, {
    error: `groupBy chỉ nhận một trong: ${ANALYTICS_GROUP_BY.join(', ')}`,
  })
  .default('day')
  .openapi({
    example: 'day',
    description: 'Đơn vị gộp chuỗi thời gian theo múi giờ Asia/Ho_Chi_Minh',
  });

const baseAnalyticsFilterShape = {
  from: dateBoundField('Ngày bắt đầu', 'start', '2026-12-01').optional(),
  to: dateBoundField('Ngày kết thúc', 'end', '2026-12-31').optional(),
  cinemaId: uuidField('Cụm rạp').optional(),
  movieId: uuidField('Phim').optional(),
};

export const analyticsOverviewQuerySchema = z
  .object({
    ...baseAnalyticsFilterShape,
    groupBy: analyticsGroupByField,
    topMoviesLimit: z.coerce
      .number()
      .int()
      .min(1)
      .max(ANALYTICS_MAX_TOP_MOVIES_LIMIT)
      .default(ANALYTICS_DEFAULT_TOP_MOVIES_LIMIT)
      .openapi({
        example: 10,
        description: `Số phim tối đa trong bảng xếp hạng (1-${ANALYTICS_MAX_TOP_MOVIES_LIMIT})`,
      }),
  })
  .superRefine(validateAnalyticsDateRange)
  .openapi('AnalyticsOverviewQuery');

export const analyticsRevenueQuerySchema = z
  .object({
    ...baseAnalyticsFilterShape,
    groupBy: analyticsGroupByField,
  })
  .superRefine(validateAnalyticsDateRange)
  .openapi('AnalyticsRevenueQuery');

export const analyticsMoviesQuerySchema = PaginationQuerySchema.extend({
  ...baseAnalyticsFilterShape,
  sort: z
    .enum(ANALYTICS_MOVIE_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ`,
    })
    .default('-revenueVnd')
    .openapi({
      example: '-revenueVnd',
      description: 'Cột sắp xếp theo whitelist (tiền tố - để giảm dần)',
    }),
})
  .superRefine(validateAnalyticsDateRange)
  .openapi('AnalyticsMoviesQuery');

export const analyticsCinemasQuerySchema = PaginationQuerySchema.extend({
  ...baseAnalyticsFilterShape,
  sort: z
    .enum(ANALYTICS_CINEMA_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ`,
    })
    .default('-revenueVnd')
    .openapi({
      example: '-revenueVnd',
      description: 'Cột sắp xếp theo whitelist (tiền tố - để giảm dần)',
    }),
})
  .superRefine(validateAnalyticsDateRange)
  .openapi('AnalyticsCinemasQuery');

export const AnalyticsFiltersSchema = z
  .object({
    from: z.string().nullable().openapi({ example: '2026-12-01' }),
    to: z.string().nullable().openapi({ example: '2026-12-31' }),
    cinemaId: z.uuid().nullable().openapi({ example: null }),
    movieId: z.uuid().nullable().openapi({ example: null }),
    groupBy: z.enum(ANALYTICS_GROUP_BY).optional().openapi({ example: 'day' }),
    timezone: z.literal(ANALYTICS_TIMEZONE).openapi({ example: ANALYTICS_TIMEZONE }),
  })
  .openapi('AnalyticsFilters');

const metricsShape = {
  revenueVnd: z.number().int().min(0).openapi({
    example: 15200000,
    description: 'Tổng doanh thu từ các đơn ở trạng thái confirmed (VND)',
  }),
  ticketsSold: z.number().int().min(0).openapi({
    example: 152,
    description: 'Tổng số vé bán ra (số ghế đang hiệu lực của đơn confirmed)',
  }),
  bookingCount: z.number().int().min(0).openapi({
    example: 64,
    description: 'Tổng số đơn đặt vé ở trạng thái confirmed',
  }),
  showtimeCount: z.number().int().min(0).openapi({
    example: 12,
    description: 'Tổng số suất chiếu không bị hủy trong phạm vi lọc',
  }),
  seatCapacity: z.number().int().min(0).openapi({
    example: 960,
    description: 'Tổng sức chứa ghế đang hoạt động của các suất chiếu không bị hủy',
  }),
  occupancyRate: z.number().min(0).max(100).openapi({
    example: 15.83,
    description: 'Tỉ lệ lấp đầy ghế (%) = ticketsSold / seatCapacity * 100 (làm tròn 2 chữ số thập phân)',
  }),
};

export const AnalyticsSummarySchema = z.object(metricsShape).openapi('AnalyticsSummary');

export const AnalyticsTimePointSchema = z
  .object({
    period: z
      .string()
      .openapi({ example: '2026-12-20', description: 'Nhãn kỳ thống kê (YYYY-MM-DD, IYYY-Www, YYYY-MM)' }),
    periodStart: z.string().openapi({ example: '2026-12-20', description: 'Ngày bắt đầu của kỳ theo giờ Việt Nam' }),
    ...metricsShape,
  })
  .openapi('AnalyticsTimePoint');

export const AnalyticsMovieItemSchema = z
  .object({
    movieId: z.uuid().openapi({ example: '550e8400-e29b-41d4-a716-446655440000' }),
    movieTitle: z.string().openapi({ example: 'Đất Rừng Phương Nam' }),
    movieSlug: z.string().openapi({ example: 'dat-rung-phuong-nam' }),
    ...metricsShape,
  })
  .openapi('AnalyticsMovieItem');

export const AnalyticsCinemaItemSchema = z
  .object({
    cinemaId: z.uuid().openapi({ example: '550e8400-e29b-41d4-a716-446655440001' }),
    cinemaName: z.string().openapi({ example: 'CineVN Nguyễn Văn Cừ' }),
    cinemaSlug: z.string().openapi({ example: 'cinemavn-nguyen-van-cu' }),
    city: z.string().openapi({ example: 'Hồ Chí Minh' }),
    ...metricsShape,
  })
  .openapi('AnalyticsCinemaItem');

export const AnalyticsOverviewResponseSchema = z
  .object({
    data: z.object({
      filters: AnalyticsFiltersSchema,
      summary: AnalyticsSummarySchema,
      byTime: z.array(AnalyticsTimePointSchema),
      byMovie: z.array(AnalyticsMovieItemSchema),
      byCinema: z.array(AnalyticsCinemaItemSchema),
    }),
  })
  .openapi('AnalyticsOverviewResponse');

export const AnalyticsRevenueResponseSchema = z
  .object({
    data: z.object({
      filters: AnalyticsFiltersSchema,
      summary: AnalyticsSummarySchema,
      series: z.array(AnalyticsTimePointSchema),
    }),
  })
  .openapi('AnalyticsRevenueResponse');

export const AnalyticsMoviesResponseSchema = z
  .object({
    data: z.array(AnalyticsMovieItemSchema),
    meta: PaginationMetaSchema,
    filters: AnalyticsFiltersSchema,
  })
  .openapi('AnalyticsMoviesResponse');

export const AnalyticsCinemasResponseSchema = z
  .object({
    data: z.array(AnalyticsCinemaItemSchema),
    meta: PaginationMetaSchema,
    filters: AnalyticsFiltersSchema,
  })
  .openapi('AnalyticsCinemasResponse');
