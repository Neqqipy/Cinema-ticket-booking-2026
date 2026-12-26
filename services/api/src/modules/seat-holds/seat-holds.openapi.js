import {
  ErrorResponseSchema,
  SeatHoldDtoSchema,
  SeatHoldResponseSchema,
  ShowtimeSeatItemSchema,
  ShowtimeSeatsResponseSchema,
  ShowtimeSeatsSummarySchema,
  createSeatHoldBodySchema,
  holdTokenSchema,
  releaseSeatHoldParamsSchema,
  releaseSeatHoldQuerySchema,
  showtimeIdParamsSchema,
  showtimeSeatsQuerySchema,
} from '@cinema/shared-schemas';
import { z } from '@cinema/shared-schemas/openapi';

const jsonError = (description) => ({
  description,
  content: {
    'application/json': {
      schema: ErrorResponseSchema,
    },
  },
});

/**
 * Đăng ký schema và đường dẫn trạng thái ghế & giữ ghế tạm thời TTL vào OpenAPI 3.1 registry.
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerSeatHoldsOpenApi(registry) {
  registry.register('ShowtimeSeatItem', ShowtimeSeatItemSchema);
  registry.register('ShowtimeSeatsSummary', ShowtimeSeatsSummarySchema);
  registry.register('ShowtimeSeatsResponse', ShowtimeSeatsResponseSchema);
  registry.register('CreateSeatHoldBody', createSeatHoldBodySchema);
  registry.register('SeatHold', SeatHoldDtoSchema);
  registry.register('SeatHoldResponse', SeatHoldResponseSchema);

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{id}/seats',
    operationId: 'getShowtimeSeats',
    tags: ['Seat Holds'],
    security: [],
    summary: 'Lấy trạng thái sơ đồ ghế trực tiếp của một suất chiếu',
    description:
      'Trả danh sách ghế kèm trạng thái (`available`, `held`, `booked`, `unavailable`), tự động loại trừ các `seat_holds` đã quá hạn `expires_at`. Truyền header `X-Hold-Token` để nhận diện `heldByMe` (không hỗ trợ qua query string để tránh lộ token trong URL/log).',
    request: {
      params: showtimeIdParamsSchema,
      query: showtimeSeatsQuerySchema,
      headers: z.object({
        'x-hold-token': holdTokenSchema.optional(),
      }),
    },
    responses: {
      200: {
        description: 'Trạng thái toàn bộ ghế của suất chiếu',
        content: {
          'application/json': {
            schema: ShowtimeSeatsResponseSchema,
          },
        },
      },
      404: jsonError('Không tìm thấy suất chiếu'),
      422: jsonError('Mã suất chiếu hoặc holdToken không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/holds',
    operationId: 'createSeatHold',
    tags: ['Seat Holds'],
    security: [],
    summary: 'Giữ ghế tạm thời theo TTL (chống race condition và giới hạn chống giữ ghế ảo)',
    description:
      'Hỗ trợ cả khách vãng lai (Guest) và khách hàng đăng nhập (Bearer tùy chọn). Khóa giao dịch CSDL chống giữ trùng ghế, kiểm tra quy tắc BR-01 (ghế lẻ, cặp ghế đôi, số ghế tối đa) và áp dụng rate limit chống bot.',
    request: {
      body: {
        required: true,
        content: {
          'application/json': {
            schema: createSeatHoldBodySchema,
          },
        },
      },
    },
    responses: {
      201: {
        description: 'Giữ ghế thành công kèm mã holdToken và thời hạn expiresAt',
        content: {
          'application/json': {
            schema: SeatHoldResponseSchema,
          },
        },
      },
      401: jsonError('Header Authorization Bearer không hợp lệ'),
      404: jsonError('Không tìm thấy suất chiếu hoặc ghế'),
      409: jsonError(
        'Ghế đã bán, đang được người khác giữ, bảo trì, suất chiếu không còn mở bán hoặc phiên giữ ghế không tồn tại/đã hết hạn',
      ),
      422: jsonError('Dữ liệu đầu vào hoặc quy tắc chọn ghế BR-01 không hợp lệ'),
      429: jsonError('Vượt quá giới hạn tần suất yêu cầu giữ ghế'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/holds/{holdToken}',
    operationId: 'releaseSeatHold',
    tags: ['Seat Holds'],
    security: [],
    summary: 'Nhả các ghế đang giữ theo mã phiên holdToken',
    description: 'Giải phóng ngay các ghế đang được giữ tạm bởi `holdToken` (có thể lọc theo `showtimeId` qua query).',
    request: {
      params: releaseSeatHoldParamsSchema,
      query: releaseSeatHoldQuerySchema,
    },
    responses: {
      204: {
        description: 'Đã nhả ghế (idempotent)',
      },
      401: jsonError('Header Authorization Bearer không hợp lệ'),
      422: jsonError('holdToken hoặc showtimeId không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });
}
