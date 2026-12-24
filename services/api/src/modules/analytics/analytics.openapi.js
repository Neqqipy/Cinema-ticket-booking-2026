import {
  AnalyticsCinemaItemSchema,
  AnalyticsCinemasResponseSchema,
  AnalyticsFiltersSchema,
  AnalyticsMovieItemSchema,
  AnalyticsMoviesResponseSchema,
  AnalyticsOverviewResponseSchema,
  AnalyticsRevenueResponseSchema,
  AnalyticsSummarySchema,
  AnalyticsTimePointSchema,
  ErrorResponseSchema,
  analyticsCinemasQuerySchema,
  analyticsMoviesQuerySchema,
  analyticsOverviewQuerySchema,
  analyticsRevenueQuerySchema,
} from '@cinema/shared-schemas';

const jsonError = (description) => ({
  description,
  content: {
    'application/json': {
      schema: ErrorResponseSchema,
    },
  },
});

const analyticsForbiddenError = jsonError(
  'Không đủ quyền: `FORBIDDEN` khi vai trò không phải Admin hoặc Manager; ' +
    '`CINEMA_SCOPE_REQUIRED` khi tài khoản Manager chưa được phân công cụm rạp',
);

const analyticsCommonErrors = {
  401: jsonError('Chưa xác thực hoặc Access Token không hợp lệ'),
  403: analyticsForbiddenError,
  422: jsonError('Tham số lọc, khoảng ngày hoặc trường sắp xếp không hợp lệ'),
  500: jsonError('Lỗi nội bộ hệ thống'),
};

/**
 * Đăng ký toàn bộ schema và endpoint `/api/v1/analytics/*` vào OpenAPI 3.1 registry.
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerAnalyticsOpenApi(registry) {
  registry.register('AnalyticsFilters', AnalyticsFiltersSchema);
  registry.register('AnalyticsSummary', AnalyticsSummarySchema);
  registry.register('AnalyticsTimePoint', AnalyticsTimePointSchema);
  registry.register('AnalyticsMovieItem', AnalyticsMovieItemSchema);
  registry.register('AnalyticsCinemaItem', AnalyticsCinemaItemSchema);
  registry.register('AnalyticsOverviewResponse', AnalyticsOverviewResponseSchema);
  registry.register('AnalyticsRevenueResponse', AnalyticsRevenueResponseSchema);
  registry.register('AnalyticsMoviesResponse', AnalyticsMoviesResponseSchema);
  registry.register('AnalyticsCinemasResponse', AnalyticsCinemasResponseSchema);

  registry.registerPath({
    method: 'get',
    path: '/api/v1/analytics/overview',
    operationId: 'getAnalyticsOverview',
    tags: ['Analytics'],
    summary: 'Tổng quan doanh thu, số vé bán và tỉ lệ lấp đầy ghế',
    description:
      'Trả về đồng thời tổng hợp `summary`, chuỗi thời gian `byTime`, bảng xếp hạng phim `byMovie` và cụm rạp `byCinema`. ' +
      'Chỉ tính đơn ở trạng thái `confirmed` và suất chiếu không bị hủy (`starts_at` quy đổi theo múi giờ `Asia/Ho_Chi_Minh`). ' +
      'Manager chỉ xem được số liệu cụm rạp được phân công qua `scopeToCinema`; nếu truyền `cinemaId` ngoài phạm vi sẽ nhận số liệu rỗng.',
    request: {
      query: analyticsOverviewQuerySchema,
    },
    responses: {
      200: {
        description: 'Báo cáo tổng quan thống kê',
        content: {
          'application/json': {
            schema: AnalyticsOverviewResponseSchema,
          },
        },
      },
      ...analyticsCommonErrors,
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/analytics/revenue',
    operationId: 'getAnalyticsRevenueSeries',
    tags: ['Analytics'],
    summary: 'Chuỗi thời gian doanh thu, số vé bán và tỉ lệ lấp đầy ghế',
    description:
      'Gộp số liệu theo `day`, `week` hoặc `month` dựa trên `showtimes.starts_at` theo múi giờ `Asia/Ho_Chi_Minh`. ' +
      'Khi truyền đầy đủ `from` và `to`, các kỳ không phát sinh suất chiếu hoặc giao dịch vẫn được điền giá trị `0`.',
    request: {
      query: analyticsRevenueQuerySchema,
    },
    responses: {
      200: {
        description: 'Số liệu tổng hợp kèm chuỗi thời gian',
        content: {
          'application/json': {
            schema: AnalyticsRevenueResponseSchema,
          },
        },
      },
      ...analyticsCommonErrors,
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/analytics/movies',
    operationId: 'getAnalyticsByMovie',
    tags: ['Analytics'],
    summary: 'Thống kê doanh thu, số vé bán và tỉ lệ lấp đầy theo phim',
    description:
      'Trả về danh sách thống kê gộp theo phim có phân trang (`pageSize <= 100`) và sắp xếp theo whitelist cột an toàn.',
    request: {
      query: analyticsMoviesQuerySchema,
    },
    responses: {
      200: {
        description: 'Danh sách thống kê theo phim kèm phân trang',
        content: {
          'application/json': {
            schema: AnalyticsMoviesResponseSchema,
          },
        },
      },
      ...analyticsCommonErrors,
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/analytics/cinemas',
    operationId: 'getAnalyticsByCinema',
    tags: ['Analytics'],
    summary: 'Thống kê doanh thu, số vé bán và tỉ lệ lấp đầy theo cụm rạp',
    description:
      'Trả về danh sách thống kê gộp theo cụm rạp có phân trang (`pageSize <= 100`) và sắp xếp theo whitelist cột an toàn.',
    request: {
      query: analyticsCinemasQuerySchema,
    },
    responses: {
      200: {
        description: 'Danh sách thống kê theo cụm rạp kèm phân trang',
        content: {
          'application/json': {
            schema: AnalyticsCinemasResponseSchema,
          },
        },
      },
      ...analyticsCommonErrors,
    },
  });
}
