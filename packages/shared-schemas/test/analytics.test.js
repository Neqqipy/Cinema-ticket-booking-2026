import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_MAX_RANGE_DAYS,
  analyticsCinemasQuerySchema,
  analyticsMoviesQuerySchema,
  analyticsOverviewQuerySchema,
  analyticsRevenueQuerySchema,
  isValidDateOnlyString,
  parseAnalyticsDateBound,
} from '../src/analytics.js';

describe('analytics shared schemas', () => {
  it('chấp nhận ngày lịch hợp lệ và từ chối ngày không tồn tại', () => {
    expect(isValidDateOnlyString('2026-12-23')).toBe(true);
    expect(isValidDateOnlyString('2024-02-29')).toBe(true);
    expect(isValidDateOnlyString('2026-02-29')).toBe(false);
    expect(isValidDateOnlyString('2026-02-30')).toBe(false);
    expect(isValidDateOnlyString('2026-13-01')).toBe(false);
    expect(isValidDateOnlyString('23-12-2026')).toBe(false);
  });

  it('phân tích YYYY-MM-DD theo múi giờ Việt Nam +07:00 và ISO timestamp có offset', () => {
    const start = parseAnalyticsDateBound('2026-12-20', 'start');
    const end = parseAnalyticsDateBound('2026-12-20', 'end');
    expect(start).toEqual({
      kind: 'date',
      date: new Date('2026-12-19T17:00:00.000Z'),
      dateKey: '2026-12-20',
    });
    expect(end).toEqual({
      kind: 'date',
      date: new Date('2026-12-20T16:59:59.999Z'),
      dateKey: '2026-12-20',
    });

    const iso = parseAnalyticsDateBound('2026-12-20T17:30:00Z', 'start');
    expect(iso?.kind).toBe('datetime');
    expect(iso?.dateKey).toBe('2026-12-21');
    expect(parseAnalyticsDateBound('2026-12-20T17:30:00', 'start')).toBeNull();
  });

  it('áp dụng giá trị mặc định cho overview và revenue query', () => {
    const overview = analyticsOverviewQuerySchema.parse({});
    expect(overview).toEqual({ groupBy: 'day', topMoviesLimit: 10 });

    const revenue = analyticsRevenueQuerySchema.parse({ groupBy: 'week', from: '2026-12-01', to: '2026-12-31' });
    expect(revenue.groupBy).toBe('week');
  });

  it('từ chối khoảng thời gian đảo ngược hoặc vượt quá giới hạn tối đa', () => {
    const inverted = analyticsOverviewQuerySchema.safeParse({ from: '2026-12-25', to: '2026-12-20' });
    expect(inverted.success).toBe(false);

    const tooLong = analyticsRevenueQuerySchema.safeParse({ from: '2025-01-01', to: '2026-12-31' });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error.issues[0].message).toContain(String(ANALYTICS_MAX_RANGE_DAYS));
  });

  it('kiểm chứng whitelist cột sort và giới hạn phân trang cho movies/cinemas', () => {
    const validMovies = analyticsMoviesQuerySchema.parse({ page: '2', pageSize: '50', sort: '-occupancyRate' });
    expect(validMovies).toMatchObject({ page: 2, pageSize: 50, sort: '-occupancyRate' });

    expect(analyticsMoviesQuerySchema.safeParse({ sort: 'revenue_vnd; DROP TABLE bookings' }).success).toBe(false);
    expect(analyticsMoviesQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);

    const validCinemas = analyticsCinemasQuerySchema.parse({ sort: 'cinemaName' });
    expect(validCinemas).toMatchObject({ page: 1, pageSize: 20, sort: 'cinemaName' });
    expect(analyticsCinemasQuerySchema.safeParse({ sort: 'movieTitle' }).success).toBe(false);
  });

  it('từ chối topMoviesLimit vượt giới hạn hoặc UUID sai định dạng', () => {
    expect(analyticsOverviewQuerySchema.safeParse({ topMoviesLimit: 51 }).success).toBe(false);
    expect(analyticsOverviewQuerySchema.safeParse({ topMoviesLimit: 0 }).success).toBe(false);
    expect(analyticsOverviewQuerySchema.safeParse({ cinemaId: 'not-a-uuid' }).success).toBe(false);
    expect(analyticsMoviesQuerySchema.safeParse({ movieId: '123' }).success).toBe(false);
  });

  it('từ chối giá trị groupBy không nằm trong whitelist', () => {
    expect(analyticsRevenueQuerySchema.safeParse({ groupBy: 'year' }).success).toBe(false);
  });
});
