import { describe, expect, it, vi } from 'vitest';
import {
  computeOccupancyRate,
  fillTimeSeriesGaps,
  resolveDateRangeBounds,
  toAnalyticsCinemaItemDto,
  toAnalyticsMovieItemDto,
  toAnalyticsSummaryDto,
} from '../src/modules/analytics/analytics.dto.js';
import { createAnalyticsService } from '../src/modules/analytics/analytics.service.js';

describe('analytics DTO & helpers', () => {
  it('tính occupancyRate chính xác và an toàn khi sức chứa bằng 0', () => {
    expect(computeOccupancyRate(0, 0)).toBe(0);
    expect(computeOccupancyRate(10, 0)).toBe(0);
    expect(computeOccupancyRate(1, 3)).toBe(33.33);
    expect(computeOccupancyRate(2, 3)).toBe(66.67);
    expect(computeOccupancyRate(100, 100)).toBe(100);
  });

  it('ép kiểu chuỗi bigint/numeric từ pg về number trong các DTO', () => {
    expect(
      toAnalyticsSummaryDto({
        revenue_vnd: '1900000',
        tickets_sold: '20',
        booking_count: '8',
        showtime_count: '2',
        seat_capacity: '160',
      }),
    ).toEqual({
      revenueVnd: 1900000,
      ticketsSold: 20,
      bookingCount: 8,
      showtimeCount: 2,
      seatCapacity: 160,
      occupancyRate: 12.5,
    });

    expect(
      toAnalyticsMovieItemDto({
        movie_id: '11111111-1111-4111-8111-111111111111',
        movie_title: 'Phim A',
        movie_slug: 'phim-a',
        revenue_vnd: '500000',
        tickets_sold: '5',
        booking_count: '2',
        showtime_count: '1',
        seat_capacity: '50',
      }),
    ).toMatchObject({ movieTitle: 'Phim A', revenueVnd: 500000, occupancyRate: 10 });

    expect(
      toAnalyticsCinemaItemDto({
        cinema_id: '22222222-2222-4222-8222-222222222222',
        cinema_name: 'Rạp A',
        cinema_slug: 'rap-a',
        city: 'Hồ Chí Minh',
        revenue_vnd: '0',
        tickets_sold: '0',
        booking_count: '0',
        showtime_count: '1',
        seat_capacity: '40',
      }),
    ).toMatchObject({ cinemaName: 'Rạp A', revenueVnd: 0, occupancyRate: 0 });
  });

  it('chuyển YYYY-MM-DD sang biên nửa mở [fromInclusive, toExclusive) theo UTC+7', () => {
    const bounds = resolveDateRangeBounds({ from: '2026-12-20', to: '2026-12-21' });
    expect(bounds.fromInclusive?.toISOString()).toBe('2026-12-19T17:00:00.000Z');
    expect(bounds.toExclusive?.toISOString()).toBe('2026-12-21T17:00:00.000Z');
    expect(bounds.toInclusive).toBeNull();
    expect(bounds.hasFullRange).toBe(true);
    expect(bounds.fromDateKey).toBe('2026-12-20');
    expect(bounds.toDateKey).toBe('2026-12-21');
  });

  it('lấp khoảng trống theo ngày, tuần ISO (vắt năm) và tháng', () => {
    const days = fillTimeSeriesGaps(
      [
        {
          period: '2026-12-20',
          periodStart: '2026-12-20',
          revenueVnd: 190000,
          ticketsSold: 2,
          bookingCount: 1,
          showtimeCount: 1,
          seatCapacity: 20,
          occupancyRate: 10,
        },
      ],
      { groupBy: 'day', fromDateKey: '2026-12-19', toDateKey: '2026-12-21' },
    );
    expect(days.map((d) => [d.period, d.revenueVnd])).toEqual([
      ['2026-12-19', 0],
      ['2026-12-20', 190000],
      ['2026-12-21', 0],
    ]);

    const weeks = fillTimeSeriesGaps([], {
      groupBy: 'week',
      fromDateKey: '2026-12-28',
      toDateKey: '2027-01-05',
    });
    expect(weeks.map((w) => [w.period, w.periodStart])).toEqual([
      ['2026-W53', '2026-12-28'],
      ['2027-W01', '2027-01-04'],
    ]);

    const months = fillTimeSeriesGaps([], {
      groupBy: 'month',
      fromDateKey: '2026-11-15',
      toDateKey: '2027-01-02',
    });
    expect(months.map((m) => [m.period, m.periodStart])).toEqual([
      ['2026-11', '2026-11-01'],
      ['2026-12', '2026-12-01'],
      ['2027-01', '2027-01-01'],
    ]);
  });
});

describe('createAnalyticsService', () => {
  const CINEMA_A = '11111111-1111-4111-8111-111111111111';
  const CINEMA_B = '22222222-2222-4222-8222-222222222222';

  it('trả dữ liệu rỗng và không truy vấn DB khi Manager truyền cinemaId ngoài phạm vi', async () => {
    const raw = vi.fn();
    const service = createAnalyticsService({ db: { raw } });

    const overview = await service.getOverview({ cinemaId: CINEMA_B }, { scopedCinemaId: CINEMA_A });
    expect(overview.data.summary).toEqual({
      revenueVnd: 0,
      ticketsSold: 0,
      bookingCount: 0,
      showtimeCount: 0,
      seatCapacity: 0,
      occupancyRate: 0,
    });
    expect(overview.data.byTime).toEqual([]);
    expect(overview.data.byMovie).toEqual([]);
    expect(overview.data.byCinema).toEqual([]);
    expect(overview.data.filters.cinemaId).toBe(CINEMA_A);

    const movies = await service.getByMovie(
      { cinemaId: CINEMA_B, page: 1, pageSize: 10 },
      { scopedCinemaId: CINEMA_A },
    );
    expect(movies.data).toEqual([]);
    expect(movies.meta.total).toBe(0);
    expect(raw).not.toHaveBeenCalled();
  });

  it('ép lọc scopedCinemaId và chỉ chạy đúng 1 truy vấn SQL gộp cho getByMovie', async () => {
    const raw = vi.fn(async () => ({
      rows: [
        {
          movie_id: '33333333-3333-4333-8333-333333333333',
          movie_title: 'Đất Rừng Phương Nam',
          movie_slug: 'dat-rung-phuong-nam',
          revenue_vnd: '380000',
          tickets_sold: '4',
          booking_count: '2',
          showtime_count: '1',
          seat_capacity: '40',
          total_count: '1',
        },
      ],
    }));
    const service = createAnalyticsService({ db: { raw } });

    const result = await service.getByMovie(
      { from: '2026-12-20', to: '2026-12-20', page: 1, pageSize: 20, sort: '-ticketsSold' },
      { scopedCinemaId: CINEMA_A },
    );

    expect(raw).toHaveBeenCalledTimes(1);
    const [sql, bindings] = raw.mock.calls[0];
    expect(sql).toContain("b.status = 'confirmed'");
    expect(sql).toContain('bs.is_active = true');
    expect(sql).toContain("fs.status <> 'cancelled'");
    expect(sql).toContain('ORDER BY tickets_sold desc');
    expect(bindings[0]).toBe(CINEMA_A);
    expect(result.data[0]).toMatchObject({ revenueVnd: 380000, ticketsSold: 4, occupancyRate: 10 });
    expect(result.meta).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
  });

  it('tính chính xác tổng số bản ghi khi page vượt quá số trang hiện có', async () => {
    const raw = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ total: 3 }] });
    const service = createAnalyticsService({ db: { raw } });

    const result = await service.getByCinema({ page: 5, pageSize: 2 });
    expect(raw).toHaveBeenCalledTimes(2);
    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({ page: 5, pageSize: 2, total: 3, totalPages: 2 });
  });
});
