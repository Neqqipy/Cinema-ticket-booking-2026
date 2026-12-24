import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import {
  AnalyticsCinemasResponseSchema,
  AnalyticsMoviesResponseSchema,
  AnalyticsOverviewResponseSchema,
  AnalyticsRevenueResponseSchema,
} from '@cinema/shared-schemas';
import { createApp } from '../src/app.js';
import { createAccessGuards } from '../src/http/rbac.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { generateOpenApiDocument } from '../src/openapi/document.js';

const CINEMA_ID = '11111111-1111-4111-8111-111111111111';
const MOVIE_ID = '22222222-2222-4222-8222-222222222222';

const sampleSummary = {
  revenueVnd: 380000,
  ticketsSold: 4,
  bookingCount: 2,
  showtimeCount: 1,
  seatCapacity: 40,
  occupancyRate: 10,
};

const sampleFilters = {
  from: '2026-12-20',
  to: '2026-12-20',
  cinemaId: CINEMA_ID,
  movieId: null,
  timezone: 'Asia/Ho_Chi_Minh',
};

const samplePoint = {
  period: '2026-12-20',
  periodStart: '2026-12-20',
  ...sampleSummary,
};

const sampleMovie = {
  movieId: MOVIE_ID,
  movieTitle: 'Đất Rừng Phương Nam',
  movieSlug: 'dat-rung-phuong-nam',
  ...sampleSummary,
};

const sampleCinema = {
  cinemaId: CINEMA_ID,
  cinemaName: 'CineVN Nguyễn Văn Cừ',
  cinemaSlug: 'cinemavn-nguyen-van-cu',
  city: 'Hồ Chí Minh',
  ...sampleSummary,
};

function createMockAnalyticsService() {
  return {
    getOverview: vi.fn(async () => ({
      data: {
        filters: { ...sampleFilters, groupBy: 'day' },
        summary: sampleSummary,
        byTime: [samplePoint],
        byMovie: [sampleMovie],
        byCinema: [sampleCinema],
      },
    })),
    getRevenueSeries: vi.fn(async () => ({
      data: {
        filters: { ...sampleFilters, groupBy: 'day' },
        summary: sampleSummary,
        series: [samplePoint],
      },
    })),
    getByMovie: vi.fn(async () => ({
      data: [sampleMovie],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      filters: sampleFilters,
    })),
    getByCinema: vi.fn(async () => ({
      data: [sampleCinema],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      filters: sampleFilters,
    })),
  };
}

describe('Analytics API routes, RBAC & OpenAPI contract', () => {
  const accessTokens = createAccessTokenService({
    secret: 'analytics-route-test-secret-0123456789abcdef',
    issuer: 'cinema-api-test',
    audience: 'cinema-web-test',
  });
  const { analyticsGuard } = createAccessGuards(accessTokens);

  it('mặc định fail-closed 401 khi không tiêm guard', async () => {
    const app = createApp({ analyticsService: createMockAnalyticsService() });
    const res = await request(app).get('/api/v1/analytics/overview');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  it('chặn customer, staff và manager chưa phân công cụm rạp bằng 403', async () => {
    const analyticsService = createMockAnalyticsService();
    const app = createApp({ analyticsService, analyticsGuard });

    const customerToken = await accessTokens.sign({ id: 'u-1', role: 'customer', cinema_id: null });
    const staffToken = await accessTokens.sign({ id: 'u-2', role: 'staff', cinema_id: CINEMA_ID });
    const orphanManagerToken = await accessTokens.sign({ id: 'u-3', role: 'manager', cinema_id: null });

    for (const [token, expectedCode] of [
      [customerToken, 'FORBIDDEN'],
      [staffToken, 'FORBIDDEN'],
      [orphanManagerToken, 'CINEMA_SCOPE_REQUIRED'],
    ]) {
      const res = await request(app).get('/api/v1/analytics/overview').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe(expectedCode);
    }
    expect(analyticsService.getOverview).not.toHaveBeenCalled();
  });

  it('truyền scopedCinemaId của Manager và khớp schema OpenAPI + Cache-Control: no-store', async () => {
    const analyticsService = createMockAnalyticsService();
    const app = createApp({ analyticsService, analyticsGuard });
    const managerToken = await accessTokens.sign({ id: 'u-m', role: 'manager', cinema_id: CINEMA_ID });

    const overviewRes = await request(app)
      .get('/api/v1/analytics/overview?from=2026-12-20&to=2026-12-20&groupBy=day')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.headers['cache-control']).toBe('no-store');
    expect(AnalyticsOverviewResponseSchema.safeParse(overviewRes.body).success).toBe(true);
    expect(analyticsService.getOverview).toHaveBeenCalledWith(
      { from: '2026-12-20', to: '2026-12-20', groupBy: 'day', topMoviesLimit: 10 },
      { scopedCinemaId: CINEMA_ID },
    );

    const revenueRes = await request(app)
      .get('/api/v1/analytics/revenue?groupBy=week')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(revenueRes.status).toBe(200);
    expect(revenueRes.headers['cache-control']).toBe('no-store');
    expect(AnalyticsRevenueResponseSchema.safeParse(revenueRes.body).success).toBe(true);

    const moviesRes = await request(app)
      .get('/api/v1/analytics/movies?page=1&pageSize=10&sort=-occupancyRate')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(moviesRes.status).toBe(200);
    expect(AnalyticsMoviesResponseSchema.safeParse(moviesRes.body).success).toBe(true);

    const cinemasRes = await request(app)
      .get('/api/v1/analytics/cinemas')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(cinemasRes.status).toBe(200);
    expect(AnalyticsCinemasResponseSchema.safeParse(cinemasRes.body).success).toBe(true);
  });

  it('Admin gọi không bị giới hạn scopedCinemaId', async () => {
    const analyticsService = createMockAnalyticsService();
    const app = createApp({ analyticsService, analyticsGuard });
    const adminToken = await accessTokens.sign({ id: 'u-a', role: 'admin', cinema_id: null });

    const res = await request(app).get('/api/v1/analytics/cinemas').set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(analyticsService.getByCinema).toHaveBeenCalledWith(
      { page: 1, pageSize: 20, sort: '-revenueVnd' },
      { scopedCinemaId: undefined },
    );
  });

  it('trả 422 VALIDATION_ERROR khi query sai định dạng, đảo ngày hoặc sort ngoài whitelist', async () => {
    const app = createApp({ analyticsService: createMockAnalyticsService(), analyticsGuard });
    const adminToken = await accessTokens.sign({ id: 'u-a', role: 'admin', cinema_id: null });

    for (const url of [
      '/api/v1/analytics/overview?from=2026-12-25&to=2026-12-20',
      '/api/v1/analytics/revenue?from=2026-02-30',
      '/api/v1/analytics/movies?sort=dropTable',
      '/api/v1/analytics/cinemas?pageSize=101',
    ]) {
      const res = await request(app).get(url).set('Authorization', `Bearer ${adminToken}`);
      expect(res.status, url).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('đăng ký đầy đủ 4 endpoint Analytics trong đặc tả OpenAPI 3.1', () => {
    const doc = generateOpenApiDocument();
    expect(doc.paths?.['/api/v1/analytics/overview']?.get?.operationId).toBe('getAnalyticsOverview');
    expect(doc.paths?.['/api/v1/analytics/revenue']?.get?.operationId).toBe('getAnalyticsRevenueSeries');
    expect(doc.paths?.['/api/v1/analytics/movies']?.get?.operationId).toBe('getAnalyticsByMovie');
    expect(doc.paths?.['/api/v1/analytics/cinemas']?.get?.operationId).toBe('getAnalyticsByCinema');
    expect(doc.components?.schemas).toHaveProperty('AnalyticsOverviewResponse');
  });
});
