import { ANALYTICS_TIMEZONE, parseAnalyticsDateBound } from '@cinema/shared-schemas/analytics';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Tính tỉ lệ lấp đầy ghế theo phần trăm (0..100, làm tròn 2 chữ số thập phân).
 * Trả `0` khi không có ghế khả dụng để tránh chia cho 0.
 *
 * @param {number} ticketsSold
 * @param {number} seatCapacity
 */
export function computeOccupancyRate(ticketsSold, seatCapacity) {
  const safeSold = Number(ticketsSold) || 0;
  const safeCapacity = Number(seatCapacity) || 0;
  if (safeCapacity <= 0) return 0;
  return Number(((safeSold * 100) / safeCapacity).toFixed(2));
}

function toMetricsDto(row) {
  const revenueVnd = Number(row?.revenue_vnd ?? 0);
  const ticketsSold = Number(row?.tickets_sold ?? 0);
  const bookingCount = Number(row?.booking_count ?? 0);
  const showtimeCount = Number(row?.showtime_count ?? 0);
  const seatCapacity = Number(row?.seat_capacity ?? 0);

  return {
    revenueVnd,
    ticketsSold,
    bookingCount,
    showtimeCount,
    seatCapacity,
    occupancyRate: computeOccupancyRate(ticketsSold, seatCapacity),
  };
}

export function createEmptySummaryDto() {
  return {
    revenueVnd: 0,
    ticketsSold: 0,
    bookingCount: 0,
    showtimeCount: 0,
    seatCapacity: 0,
    occupancyRate: 0,
  };
}

/** @param {Record<string, any> | undefined} row */
export function toAnalyticsSummaryDto(row) {
  return toMetricsDto(row);
}

/** @param {Record<string, any>} row */
export function toAnalyticsTimePointDto(row) {
  return {
    period: String(row.period),
    periodStart: String(row.period_start),
    ...toMetricsDto(row),
  };
}

/** @param {Record<string, any>} row */
export function toAnalyticsMovieItemDto(row) {
  return {
    movieId: row.movie_id,
    movieTitle: row.movie_title,
    movieSlug: row.movie_slug,
    ...toMetricsDto(row),
  };
}

/** @param {Record<string, any>} row */
export function toAnalyticsCinemaItemDto(row) {
  return {
    cinemaId: row.cinema_id,
    cinemaName: row.cinema_name,
    cinemaSlug: row.cinema_slug,
    city: row.city,
    ...toMetricsDto(row),
  };
}

/**
 * Chuẩn hóa cặp mốc `from`/`to` thành điều kiện SQL nửa mở cho `YYYY-MM-DD` (tránh bỏ sót microsecond)
 * hoặc so sánh đóng cho timestamp đầy đủ có offset.
 *
 * @param {{ from?: string, to?: string }} filters
 */
export function resolveDateRangeBounds(filters) {
  const fromParsed = filters.from ? parseAnalyticsDateBound(filters.from, 'start') : null;
  const toParsed = filters.to ? parseAnalyticsDateBound(filters.to, 'end') : null;

  const fromInclusive = fromParsed ? fromParsed.date : null;
  let toExclusive = null;
  let toInclusive = null;

  if (toParsed) {
    if (toParsed.kind === 'date') {
      const startOfToDay = new Date(`${toParsed.dateKey}T00:00:00.000+07:00`);
      toExclusive = new Date(startOfToDay.getTime() + MS_PER_DAY);
    } else {
      toInclusive = toParsed.date;
    }
  }

  return {
    fromInclusive,
    toExclusive,
    toInclusive,
    hasFullRange: Boolean(fromParsed && toParsed),
    fromDateKey: fromParsed?.dateKey ?? null,
    toDateKey: toParsed?.dateKey ?? null,
  };
}

/**
 * Dựng object `filters` trả về kèm response để client biết chính xác phạm vi đã áp dụng.
 *
 * @param {Record<string, any>} filters
 * @param {string | undefined} effectiveCinemaId
 * @param {{ includeGroupBy?: boolean }} [options]
 */
export function buildAnalyticsFiltersDto(filters, effectiveCinemaId, { includeGroupBy = false } = {}) {
  const result = {
    from: filters.from ?? null,
    to: filters.to ?? null,
    cinemaId: effectiveCinemaId ?? null,
    movieId: filters.movieId ?? null,
    timezone: ANALYTICS_TIMEZONE,
  };
  if (includeGroupBy) {
    result.groupBy = filters.groupBy ?? 'day';
  }
  return result;
}

function parseDateKeyUtc(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcDateKey(date) {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Tính nhãn tuần ISO (`IYYY-Www`) khớp hàm PostgreSQL `to_char(date_trunc('week', ...), 'IYYY-"W"IW')`.
 * Mọi phép tính dùng UTC để không phụ thuộc múi giờ của máy chủ Node.
 *
 * @param {Date} utcDate
 */
function getIsoWeekStartAndKey(utcDate) {
  const dayOfWeek = utcDate.getUTCDay() || 7;
  const monday = new Date(Date.UTC(utcDate.getUTCFullYear(), utcDate.getUTCMonth(), utcDate.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - (dayOfWeek - 1));

  const thursday = new Date(monday.getTime());
  thursday.setUTCDate(thursday.getUTCDate() + 3);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const firstMonday = new Date(Date.UTC(isoYear, 0, 4 - (jan4Day - 1)));
  const weekNumber = Math.floor((monday.getTime() - firstMonday.getTime()) / (7 * MS_PER_DAY)) + 1;

  return {
    period: `${isoYear}-W${String(weekNumber).padStart(2, '0')}`,
    periodStart: formatUtcDateKey(monday),
    nextDate: new Date(monday.getTime() + 7 * MS_PER_DAY),
  };
}

function getBucketDescriptor(cursor, groupBy) {
  if (groupBy === 'week') {
    return getIsoWeekStartAndKey(cursor);
  }
  if (groupBy === 'month') {
    const year = cursor.getUTCFullYear();
    const month = cursor.getUTCMonth();
    const period = `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}`;
    const periodStart = `${period}-01`;
    const nextDate = new Date(Date.UTC(year, month + 1, 1));
    return { period, periodStart, nextDate };
  }
  const dateKey = formatUtcDateKey(cursor);
  return {
    period: dateKey,
    periodStart: dateKey,
    nextDate: new Date(cursor.getTime() + MS_PER_DAY),
  };
}

/**
 * Lấp các kỳ trống bằng số `0` khi client truyền đủ cả `from` và `to`
 * để biểu đồ chuỗi thời gian hiển thị liên tục.
 *
 * @param {Array<ReturnType<typeof toAnalyticsTimePointDto>>} points
 * @param {{ groupBy: 'day' | 'week' | 'month', fromDateKey: string | null, toDateKey: string | null }} options
 */
export function fillTimeSeriesGaps(points, { groupBy, fromDateKey, toDateKey }) {
  if (!fromDateKey || !toDateKey) return points;

  const byStart = new Map(points.map((point) => [point.periodStart, point]));
  const endDate = parseDateKeyUtc(toDateKey);
  let cursor = parseDateKeyUtc(fromDateKey);
  if (groupBy === 'month') {
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), 1));
  } else if (groupBy === 'week') {
    cursor = parseDateKeyUtc(getIsoWeekStartAndKey(cursor).periodStart);
  }

  const filled = [];
  const MAX_BUCKETS = 400;
  for (let i = 0; i < MAX_BUCKETS && cursor.getTime() <= endDate.getTime(); i += 1) {
    const bucket = getBucketDescriptor(cursor, groupBy);
    filled.push(
      byStart.get(bucket.periodStart) ?? {
        period: bucket.period,
        periodStart: bucket.periodStart,
        ...createEmptySummaryDto(),
      },
    );
    cursor = bucket.nextDate;
  }

  return filled;
}
