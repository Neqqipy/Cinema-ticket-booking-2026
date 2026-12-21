import {
  ErrorResponseSchema,
  ShowtimeDetailResponseSchema,
  ShowtimeDtoSchema,
  ShowtimeListResponseSchema,
  createShowtimeBodySchema,
  listShowtimesQuerySchema,
  showtimeIdParamsSchema,
  updateShowtimeBodySchema,
} from '@cinema/shared-schemas';

const jsonError = (description) => ({
  description,
  content: {
    'application/json': {
      schema: ErrorResponseSchema,
    },
  },
});

/**
 * Đăng ký toàn bộ schema và endpoint `/api/v1/showtimes` vào OpenAPI 3.1 registry dùng chung.
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerShowtimeOpenApi(registry) {
  registry.register('Showtime', ShowtimeDtoSchema);
  registry.register('CreateShowtimeRequest', createShowtimeBodySchema);
  registry.register('UpdateShowtimeRequest', updateShowtimeBodySchema);
  registry.register('ShowtimeDetailResponse', ShowtimeDetailResponseSchema);
  registry.register('ShowtimeListResponse', ShowtimeListResponseSchema);

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes',
    operationId: 'listShowtimes',
    tags: ['Showtimes'],
    security: [],
    summary: 'Lấy danh sách suất chiếu có phân trang và bộ lọc',
    description:
      'Endpoint công khai trả về danh sách suất chiếu hỗ trợ phân trang (`pageSize <= 100`), sắp xếp theo whitelist và lọc theo cụm rạp (`cinemaId`), phim, phòng chiếu, trạng thái, định dạng và khoảng thời gian.',
    request: {
      query: listShowtimesQuerySchema,
    },
    responses: {
      200: {
        description: 'Danh sách suất chiếu kèm thông tin phân trang',
        content: {
          'application/json': {
            schema: ShowtimeListResponseSchema,
          },
        },
      },
      422: jsonError('Tham số lọc hoặc phân trang không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{id}',
    operationId: 'getShowtime',
    tags: ['Showtimes'],
    security: [],
    summary: 'Lấy thông tin chi tiết một suất chiếu',
    description:
      'Endpoint công khai trả về thông tin chi tiết suất chiếu theo UUID; tự động cô lập theo `cinemaId` khi gắn `scopeToCinema`.',
    request: {
      params: showtimeIdParamsSchema,
    },
    responses: {
      200: {
        description: 'Chi tiết suất chiếu',
        content: {
          'application/json': {
            schema: ShowtimeDetailResponseSchema,
          },
        },
      },
      404: jsonError('Không tìm thấy suất chiếu'),
      422: jsonError('Mã suất chiếu không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/showtimes',
    operationId: 'createShowtime',
    tags: ['Showtimes'],
    summary: 'Tạo suất chiếu mới và kiểm tra trùng giờ phòng chiếu',
    description:
      'Tạo lịch chiếu mới, tự tính `endsAt` theo thời lượng phim cộng thời gian dọn phòng, đồng thời chặn trùng khung giờ trong cùng phòng chiếu (`409 Conflict`). Yêu cầu xác thực và phân quyền hợp lệ.',
    request: {
      body: {
        required: true,
        content: {
          'application/json': {
            schema: createShowtimeBodySchema,
          },
        },
      },
    },
    responses: {
      201: {
        description: 'Tạo suất chiếu thành công',
        content: {
          'application/json': {
            schema: ShowtimeDetailResponseSchema,
          },
        },
      },
      400: jsonError('JSON gửi lên sai cú pháp'),
      401: jsonError('Chưa xác thực hoặc Access Token không hợp lệ'),
      403: jsonError('Không đủ quyền thực hiện thao tác này'),
      404: jsonError('Không tìm thấy phim hoặc phòng chiếu'),
      409: jsonError('Trùng khung giờ chiếu trong cùng phòng chiếu'),
      422: jsonError('Dữ liệu đầu vào không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/showtimes/{id}',
    operationId: 'updateShowtime',
    tags: ['Showtimes'],
    summary: 'Cập nhật lịch suất chiếu ở trạng thái nháp',
    description:
      'Cập nhật phim, phòng chiếu hoặc giờ bắt đầu cho suất chiếu đang ở trạng thái `draft`, tự tính lại `endsAt`, kiểm tra trùng giờ phòng chiếu và xử lý cập nhật đồng thời (`409 CONCURRENT_MODIFICATION`). Yêu cầu xác thực và phân quyền hợp lệ.',
    request: {
      params: showtimeIdParamsSchema,
      body: {
        required: true,
        content: {
          'application/json': {
            schema: updateShowtimeBodySchema,
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Cập nhật suất chiếu thành công',
        content: {
          'application/json': {
            schema: ShowtimeDetailResponseSchema,
          },
        },
      },
      400: jsonError('JSON gửi lên sai cú pháp'),
      401: jsonError('Chưa xác thực hoặc Access Token không hợp lệ'),
      403: jsonError('Không đủ quyền thực hiện thao tác này'),
      404: jsonError('Không tìm thấy suất chiếu, phim hoặc phòng chiếu'),
      409: jsonError('Suất chiếu không ở trạng thái cho phép sửa, trùng khung giờ hoặc xung đột cập nhật đồng thời'),
      422: jsonError('Dữ liệu cập nhật không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/showtimes/{id}',
    operationId: 'deleteShowtime',
    tags: ['Showtimes'],
    summary: 'Xóa suất chiếu ở trạng thái nháp',
    description:
      'Xóa suất chiếu đang ở trạng thái `draft`; chặn xóa bằng `409 Conflict` nếu suất đã mở bán, đang có dữ liệu liên quan hoặc xung đột đồng thời. Yêu cầu xác thực và phân quyền hợp lệ.',
    request: {
      params: showtimeIdParamsSchema,
    },
    responses: {
      204: {
        description: 'Xóa suất chiếu thành công',
      },
      401: jsonError('Chưa xác thực hoặc Access Token không hợp lệ'),
      403: jsonError('Không đủ quyền thực hiện thao tác này'),
      404: jsonError('Không tìm thấy suất chiếu'),
      409: jsonError('Không thể xóa suất chiếu không ở trạng thái nháp hoặc xung đột đồng thời'),
      422: jsonError('Mã suất chiếu không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });
}
