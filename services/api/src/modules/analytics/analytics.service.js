import { buildPaginationMeta, resolveSort } from '../../http/pagination.js';
import {
  buildAnalyticsFiltersDto,
  createEmptySummaryDto,
  fillTimeSeriesGaps,
  resolveDateRangeBounds,
  toAnalyticsCinemaItemDto,
  toAnalyticsMovieItemDto,
  toAnalyticsSummaryDto,
  toAnalyticsTimePointDto,
} from './analytics.dto.js';

/** Ánh xạ whitelist đơn vị gộp thời gian sang tham số PostgreSQL `date_trunc` và `to_char`. */
const GROUP_BY_SQL_MAP = {
  day: { unit: 'day', format: 'YYYY-MM-DD' },
  week: { unit: 'week', format: 'IYYY-"W"IW' },
  month: { unit: 'month', format: 'YYYY-MM' },
};

/** Whitelist cột sắp xếp thống kê theo phim (chống SQL Injection). */
const MOVIE_SORT_COLUMN_MAP = {
  revenueVnd: 'revenue_vnd',
  ticketsSold: 'tickets_sold',
  bookingCount: 'booking_count',
  showtimeCount: 'showtime_count',
  occupancyRate: 'occupancy_rate',
  movieTitle: 'm.title',
};

/** Whitelist cột sắp xếp thống kê theo cụm rạp (chống SQL Injection). */
const CINEMA_SORT_COLUMN_MAP = {
  revenueVnd: 'revenue_vnd',
  ticketsSold: 'tickets_sold',
  bookingCount: 'booking_count',
  showtimeCount: 'showtime_count',
  occupancyRate: 'occupancy_rate',
  cinemaName: 'c.name',
};

const DEFAULT_GROUP_BY = 'day';
const DEFAULT_TOP_MOVIES_LIMIT = 10;
const OVERVIEW_MAX_CINEMAS = 100;

function resolveEffectiveCinemaId(requestedCinemaId, scopedCinemaId) {
  if (!scopedCinemaId) {
    return { empty: false, cinemaId: requestedCinemaId };
  }
  if (requestedCinemaId && requestedCinemaId !== scopedCinemaId) {
    return { empty: true, cinemaId: scopedCinemaId };
  }
  return { empty: false, cinemaId: scopedCinemaId };
}

/**
 * Dựng chuỗi CTE gộp ở mức độ mịn `showtime_id` để tránh hoàn toàn nhân bản dòng (fan-out)
 * khi nối `showtimes` với `seats`, `bookings` và `booking_seats`.
 * Chỉ tính đơn `bookings.status = 'confirmed'`, ghế `booking_seats.is_active = true`,
 * suất chiếu chưa hủy (`showtimes.status <> 'cancelled'`) và ghế phòng đang hoạt động (`seats.is_active = true`).
 *
 * @param {Record<string, any>} filters
 * @param {string | undefined} effectiveCinemaId
 */
function buildShowtimeMetricsCte(filters, effectiveCinemaId) {
  const whereClauses = ["fs.status <> 'cancelled'"];
  const bindings = [];
  const bounds = resolveDateRangeBounds(filters);

  if (effectiveCinemaId) {
    whereClauses.push('fs.cinema_id = ?');
    bindings.push(effectiveCinemaId);
  }
  if (filters.movieId) {
    whereClauses.push('fs.movie_id = ?');
    bindings.push(filters.movieId);
  }
  if (bounds.fromInclusive) {
    whereClauses.push('fs.starts_at >= ?');
    bindings.push(bounds.fromInclusive);
  }
  if (bounds.toExclusive) {
    whereClauses.push('fs.starts_at < ?');
    bindings.push(bounds.toExclusive);
  } else if (bounds.toInclusive) {
    whereClauses.push('fs.starts_at <= ?');
    bindings.push(bounds.toInclusive);
  }

  const sql = `
    WITH filtered_showtimes AS (
      SELECT fs.id, fs.cinema_id, fs.movie_id, fs.auditorium_id, fs.starts_at
      FROM showtimes fs
      WHERE ${whereClauses.join(' AND ')}
    ),
    auditorium_capacity AS (
      SELECT st.auditorium_id, COUNT(*)::int AS seat_count
      FROM seats st
      WHERE st.is_active = true
        AND st.auditorium_id IN (SELECT DISTINCT auditorium_id FROM filtered_showtimes)
      GROUP BY st.auditorium_id
    ),
    showtime_bookings AS (
      SELECT
        b.showtime_id,
        COUNT(*)::int AS booking_count,
        COALESCE(SUM(b.total_amount_vnd), 0)::bigint AS revenue_vnd
      FROM bookings b
      WHERE b.status = 'confirmed'
        AND b.showtime_id IN (SELECT id FROM filtered_showtimes)
      GROUP BY b.showtime_id
    ),
    showtime_tickets AS (
      SELECT
        bs.showtime_id,
        COUNT(*)::int AS tickets_sold
      FROM booking_seats bs
      INNER JOIN bookings b
        ON b.id = bs.booking_id AND b.showtime_id = bs.showtime_id
      WHERE b.status = 'confirmed'
        AND bs.is_active = true
        AND bs.showtime_id IN (SELECT id FROM filtered_showtimes)
      GROUP BY bs.showtime_id
    ),
    showtime_metrics AS (
      SELECT
        fs.id AS showtime_id,
        fs.cinema_id,
        fs.movie_id,
        fs.starts_at,
        COALESCE(ac.seat_count, 0)::int AS seat_capacity,
        COALESCE(sb.booking_count, 0)::int AS booking_count,
        COALESCE(sb.revenue_vnd, 0)::bigint AS revenue_vnd,
        COALESCE(st.tickets_sold, 0)::int AS tickets_sold
      FROM filtered_showtimes fs
      LEFT JOIN auditorium_capacity ac ON ac.auditorium_id = fs.auditorium_id
      LEFT JOIN showtime_bookings sb ON sb.showtime_id = fs.id
      LEFT JOIN showtime_tickets st ON st.showtime_id = fs.id
    )
  `;

  return { sql, bindings, bounds };
}

const OCCUPANCY_RATE_SQL = `
  CASE
    WHEN COALESCE(SUM(sm.seat_capacity), 0) = 0 THEN 0
    ELSE ROUND((SUM(sm.tickets_sold)::numeric * 100.0) / SUM(sm.seat_capacity)::numeric, 2)
  END
`;

/**
 * Nghiệp vụ Thống kê & Báo cáo doanh thu, số vé bán và tỉ lệ lấp đầy ghế.
 * Toàn bộ truy vấn dùng CTE gộp (`GROUP BY`, aggregate) để tránh hoàn toàn N+1 và nhân bản dòng.
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 */
export function createAnalyticsService({ db }) {
  async function querySummary(filters, effectiveCinemaId) {
    const cte = buildShowtimeMetricsCte(filters, effectiveCinemaId);
    const result = await db.raw(
      `
      ${cte.sql}
      SELECT
        COALESCE(SUM(revenue_vnd), 0)::bigint AS revenue_vnd,
        COALESCE(SUM(tickets_sold), 0)::int AS tickets_sold,
        COALESCE(SUM(booking_count), 0)::int AS booking_count,
        COUNT(*)::int AS showtime_count,
        COALESCE(SUM(seat_capacity), 0)::int AS seat_capacity
      FROM showtime_metrics
      `,
      cte.bindings,
    );
    return toAnalyticsSummaryDto(result.rows?.[0]);
  }

  async function queryTimeSeries(filters, effectiveCinemaId, groupBy) {
    const sqlGroup = GROUP_BY_SQL_MAP[groupBy] ?? GROUP_BY_SQL_MAP.day;
    const cte = buildShowtimeMetricsCte(filters, effectiveCinemaId);
    const result = await db.raw(
      `
      ${cte.sql}
      SELECT
        to_char(date_trunc(?, starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), ?) AS period,
        date_trunc(?, starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS period_start,
        COALESCE(SUM(revenue_vnd), 0)::bigint AS revenue_vnd,
        COALESCE(SUM(tickets_sold), 0)::int AS tickets_sold,
        COALESCE(SUM(booking_count), 0)::int AS booking_count,
        COUNT(*)::int AS showtime_count,
        COALESCE(SUM(seat_capacity), 0)::int AS seat_capacity
      FROM showtime_metrics
      GROUP BY 1, 2
      ORDER BY period_start ASC
      `,
      [...cte.bindings, sqlGroup.unit, sqlGroup.format, sqlGroup.unit],
    );

    const points = (result.rows ?? []).map(toAnalyticsTimePointDto);
    if (cte.bounds.hasFullRange) {
      return fillTimeSeriesGaps(points, {
        groupBy,
        fromDateKey: cte.bounds.fromDateKey,
        toDateKey: cte.bounds.toDateKey,
      });
    }
    return points;
  }

  async function queryByMovie(filters, effectiveCinemaId, { page = 1, pageSize = 20, sort = '-revenueVnd' } = {}) {
    const { column, direction } = resolveSort(sort, MOVIE_SORT_COLUMN_MAP, {
      column: 'revenue_vnd',
      direction: 'desc',
    });
    const offset = (page - 1) * pageSize;
    const cte = buildShowtimeMetricsCte(filters, effectiveCinemaId);

    const result = await db.raw(
      `
      ${cte.sql}
      SELECT
        m.id AS movie_id,
        m.title AS movie_title,
        m.slug AS movie_slug,
        COALESCE(SUM(sm.revenue_vnd), 0)::bigint AS revenue_vnd,
        COALESCE(SUM(sm.tickets_sold), 0)::int AS tickets_sold,
        COALESCE(SUM(sm.booking_count), 0)::int AS booking_count,
        COUNT(*)::int AS showtime_count,
        COALESCE(SUM(sm.seat_capacity), 0)::int AS seat_capacity,
        ${OCCUPANCY_RATE_SQL} AS occupancy_rate,
        COUNT(*) OVER()::int AS total_count
      FROM showtime_metrics sm
      INNER JOIN movies m ON m.id = sm.movie_id
      GROUP BY m.id, m.title, m.slug
      ORDER BY ${column} ${direction}, m.title ASC
      LIMIT ? OFFSET ?
      `,
      [...cte.bindings, pageSize, offset],
    );

    const rows = result.rows ?? [];
    let total = rows.length > 0 ? Number(rows[0].total_count) : 0;

    if (rows.length === 0 && page > 1) {
      const countResult = await db.raw(
        `
        ${cte.sql}
        SELECT COUNT(DISTINCT sm.movie_id)::int AS total
        FROM showtime_metrics sm
        `,
        cte.bindings,
      );
      total = Number(countResult.rows?.[0]?.total ?? 0);
    }

    return {
      data: rows.map(toAnalyticsMovieItemDto),
      meta: buildPaginationMeta(page, pageSize, total),
    };
  }

  async function queryByCinema(filters, effectiveCinemaId, { page = 1, pageSize = 20, sort = '-revenueVnd' } = {}) {
    const { column, direction } = resolveSort(sort, CINEMA_SORT_COLUMN_MAP, {
      column: 'revenue_vnd',
      direction: 'desc',
    });
    const offset = (page - 1) * pageSize;
    const cte = buildShowtimeMetricsCte(filters, effectiveCinemaId);

    const result = await db.raw(
      `
      ${cte.sql}
      SELECT
        c.id AS cinema_id,
        c.name AS cinema_name,
        c.slug AS cinema_slug,
        c.city AS city,
        COALESCE(SUM(sm.revenue_vnd), 0)::bigint AS revenue_vnd,
        COALESCE(SUM(sm.tickets_sold), 0)::int AS tickets_sold,
        COALESCE(SUM(sm.booking_count), 0)::int AS booking_count,
        COUNT(*)::int AS showtime_count,
        COALESCE(SUM(sm.seat_capacity), 0)::int AS seat_capacity,
        ${OCCUPANCY_RATE_SQL} AS occupancy_rate,
        COUNT(*) OVER()::int AS total_count
      FROM showtime_metrics sm
      INNER JOIN cinemas c ON c.id = sm.cinema_id
      GROUP BY c.id, c.name, c.slug, c.city
      ORDER BY ${column} ${direction}, c.name ASC
      LIMIT ? OFFSET ?
      `,
      [...cte.bindings, pageSize, offset],
    );

    const rows = result.rows ?? [];
    let total = rows.length > 0 ? Number(rows[0].total_count) : 0;

    if (rows.length === 0 && page > 1) {
      const countResult = await db.raw(
        `
        ${cte.sql}
        SELECT COUNT(DISTINCT sm.cinema_id)::int AS total
        FROM showtime_metrics sm
        `,
        cte.bindings,
      );
      total = Number(countResult.rows?.[0]?.total ?? 0);
    }

    return {
      data: rows.map(toAnalyticsCinemaItemDto),
      meta: buildPaginationMeta(page, pageSize, total),
    };
  }

  return {
    async getOverview(filters = {}, { scopedCinemaId } = {}) {
      const groupBy = filters.groupBy ?? DEFAULT_GROUP_BY;
      const topMoviesLimit = filters.topMoviesLimit ?? DEFAULT_TOP_MOVIES_LIMIT;
      const scope = resolveEffectiveCinemaId(filters.cinemaId, scopedCinemaId);
      const responseFilters = buildAnalyticsFiltersDto({ ...filters, groupBy }, scope.cinemaId, {
        includeGroupBy: true,
      });

      if (scope.empty) {
        return {
          data: {
            filters: responseFilters,
            summary: createEmptySummaryDto(),
            byTime: [],
            byMovie: [],
            byCinema: [],
          },
        };
      }

      const [summary, byTime, moviesResult, cinemasResult] = await Promise.all([
        querySummary(filters, scope.cinemaId),
        queryTimeSeries(filters, scope.cinemaId, groupBy),
        queryByMovie(filters, scope.cinemaId, { page: 1, pageSize: topMoviesLimit, sort: '-revenueVnd' }),
        queryByCinema(filters, scope.cinemaId, { page: 1, pageSize: OVERVIEW_MAX_CINEMAS, sort: '-revenueVnd' }),
      ]);

      return {
        data: {
          filters: responseFilters,
          summary,
          byTime,
          byMovie: moviesResult.data,
          byCinema: cinemasResult.data,
        },
      };
    },

    async getRevenueSeries(filters = {}, { scopedCinemaId } = {}) {
      const groupBy = filters.groupBy ?? DEFAULT_GROUP_BY;
      const scope = resolveEffectiveCinemaId(filters.cinemaId, scopedCinemaId);
      const responseFilters = buildAnalyticsFiltersDto({ ...filters, groupBy }, scope.cinemaId, {
        includeGroupBy: true,
      });

      if (scope.empty) {
        return {
          data: {
            filters: responseFilters,
            summary: createEmptySummaryDto(),
            series: [],
          },
        };
      }

      const [summary, series] = await Promise.all([
        querySummary(filters, scope.cinemaId),
        queryTimeSeries(filters, scope.cinemaId, groupBy),
      ]);

      return {
        data: {
          filters: responseFilters,
          summary,
          series,
        },
      };
    },

    async getByMovie(filters = {}, { scopedCinemaId } = {}) {
      const page = filters.page ?? 1;
      const pageSize = filters.pageSize ?? 20;
      const scope = resolveEffectiveCinemaId(filters.cinemaId, scopedCinemaId);
      const responseFilters = buildAnalyticsFiltersDto(filters, scope.cinemaId);

      if (scope.empty) {
        return {
          data: [],
          meta: buildPaginationMeta(page, pageSize, 0),
          filters: responseFilters,
        };
      }

      const result = await queryByMovie(filters, scope.cinemaId, {
        page,
        pageSize,
        sort: filters.sort ?? '-revenueVnd',
      });

      return {
        ...result,
        filters: responseFilters,
      };
    },

    async getByCinema(filters = {}, { scopedCinemaId } = {}) {
      const page = filters.page ?? 1;
      const pageSize = filters.pageSize ?? 20;
      const scope = resolveEffectiveCinemaId(filters.cinemaId, scopedCinemaId);
      const responseFilters = buildAnalyticsFiltersDto(filters, scope.cinemaId);

      if (scope.empty) {
        return {
          data: [],
          meta: buildPaginationMeta(page, pageSize, 0),
          filters: responseFilters,
        };
      }

      const result = await queryByCinema(filters, scope.cinemaId, {
        page,
        pageSize,
        sort: filters.sort ?? '-revenueVnd',
      });

      return {
        ...result,
        filters: responseFilters,
      };
    },
  };
}
