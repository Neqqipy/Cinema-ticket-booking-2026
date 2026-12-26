import {
  ErrorResponseSchema,
  ShowtimeBookingDtoSchema,
  ShowtimeBookingListResponseSchema,
  ShowtimeDetailResponseSchema,
  ShowtimeDtoSchema,
  ShowtimeListResponseSchema,
  createShowtimeBodySchema,
  listBookingsForShowtimeQuerySchema,
  listShowtimeBookingsQuerySchema,
  listShowtimesQuerySchema,
  showtimeIdParamsSchema,
  transitionShowtimeStatusBodySchema,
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
 * Lỗi 403 của các route ghi và danh sách đặt chỗ (guard `authorize('admin', 'manager')` + `scopeToCinema()`).
 */
const forbiddenError = jsonError(
  'Không đủ quyền: `FORBIDDEN` khi vai trò không phải Admin hoặc Manager; ' +
    '`CINEMA_SCOPE_REQUIRED` khi tài khoản Manager chưa được phân công cụm rạp',
);

/**
 * Đăng ký toàn bộ schema và endpoint `/api/v1/showtimes` vào OpenAPI 3.1 registry dùng chung.
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerShowtimeOpenApi(registry) {
  registry.register('Showtime', ShowtimeDtoSchema);
  registry.register('CreateShowtimeRequest', createShowtimeBodySchema);
  registry.register('UpdateShowtimeRequest', updateShowtimeBodySchema);
  registry.register('TransitionShowtimeStatusRequest', transitionShowtimeStatusBodySchema);
  registry.register('ShowtimeDetailResponse', ShowtimeDetailResponseSchema);
  registry.register('ShowtimeListResponse', ShowtimeListResponseSchema);
  registry.register('ShowtimeBooking', ShowtimeBookingDtoSchema);
  registry.register('ShowtimeBookingListResponse', ShowtimeBookingListResponseSchema);

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes',
    operationId: 'listShowtimes',
    tags: ['Showtimes'],
    security: [],
    summary: 'Lấy danh sách suất chiếu có phân trang và bộ lọc',
    description:
      'Endpoint công khai trả về danh sách suất chiếu hỗ trợ phân trang (`pageSize <= 100`), sắp xếp theo whitelist và lọc theo cụm rạp (`cinemaId`), phim, phòng chiếu, trạng thái, định dạng và khoảng thời gian. Tự động ẩn suất `draft` với người dùng công khai; chỉ Admin toàn chuỗi và Manager trong phạm vi cụm rạp phụ trách (kèm Bearer token) mới xem được suất `draft`.',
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
      'Endpoint công khai trả về thông tin chi tiết suất chiếu theo UUID; tự động ẩn suất `draft` (trả `404`) với truy cập công khai và cô lập theo `cinemaId` khi Manager đã xác thực.',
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
      'Tạo lịch chiếu mới (bắt buộc `startsAt > now()`), tự tính `endsAt` theo thời lượng phim cộng thời gian dọn phòng, đồng thời chặn trùng khung giờ trong cùng phòng chiếu (`409 Conflict`). Yêu cầu xác thực và phân quyền hợp lệ.',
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
      403: forbiddenError,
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
      'Cập nhật phim, phòng chiếu hoặc giờ bắt đầu (`startsAt > now()`) cho suất chiếu đang ở trạng thái `draft`, tự tính lại `endsAt`, kiểm tra trùng giờ phòng chiếu và xử lý cập nhật đồng thời (`409 CONCURRENT_MODIFICATION`). Yêu cầu xác thực và phân quyền hợp lệ.',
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
      403: forbiddenError,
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
      403: forbiddenError,
      404: jsonError('Không tìm thấy suất chiếu'),
      409: jsonError('Không thể xóa suất chiếu không ở trạng thái nháp hoặc xung đột đồng thời'),
      422: jsonError('Mã suất chiếu không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/showtimes/{id}/status',
    operationId: 'transitionShowtimeStatus',
    tags: ['Showtimes'],
    summary: 'Chuyển trạng thái vòng đời suất chiếu',
    description:
      'Chuyển trạng thái suất chiếu theo máy trạng thái hợp lệ (`draft -> on_sale -> started -> completed` và nhánh hủy `draft/on_sale -> cancelled`). Chặn chuyển ngược hoặc sai quy trình bằng `422`. Khi chuyển sang `started` hoặc `cancelled`, hệ thống giải phóng toàn bộ ghế đang giữ tạm.',
    request: {
      params: showtimeIdParamsSchema,
      body: {
        required: true,
        content: {
          'application/json': {
            schema: transitionShowtimeStatusBodySchema,
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Chuyển trạng thái suất chiếu thành công',
        content: {
          'application/json': {
            schema: ShowtimeDetailResponseSchema,
          },
        },
      },
      400: jsonError('JSON gửi lên sai cú pháp'),
      401: jsonError('Chưa xác thực hoặc Access Token không hợp lệ'),
      403: forbiddenError,
      404: jsonError('Không tìm thấy suất chiếu'),
      409: jsonError('Xung đột cập nhật đồng thời'),
      422: jsonError('Bước chuyển trạng thái bất hợp lệ hoặc điều kiện mở bán không thỏa mãn'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/bookings',
    operationId: 'listShowtimeBookings',
    tags: ['Showtimes'],
    summary: 'Xem danh sách đơn đặt chỗ theo cụm rạp và bộ lọc',
    description:
      'Trả về danh sách đơn đặt chỗ phân trang (`pageSize <= 100`) kèm thông tin suất chiếu và danh sách ghế cho Manager/Admin. Tự động cô lập cứng theo cụm rạp phụ trách (`scopeToCinema`).',
    request: {
      query: listShowtimeBookingsQuerySchema,
    },
    responses: {
      200: {
        description: 'Danh sách đơn đặt chỗ kèm thông tin phân trang',
        content: {
          'application/json': {
            schema: ShowtimeBookingListResponseSchema,
          },
        },
      },
      401: jsonError('Chưa xác thực hoặc Access Token không hợp lệ'),
      403: forbiddenError,
      422: jsonError('Tham số lọc hoặc phân trang không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{id}/bookings',
    operationId: 'listBookingsByShowtime',
    tags: ['Showtimes'],
    summary: 'Xem danh sách đơn đặt chỗ theo một suất chiếu cụ thể',
    description:
      'Trả về danh sách đơn đặt chỗ phân trang thuộc một suất chiếu cụ thể cho Manager/Admin; trả `404` nếu suất chiếu không tồn tại hoặc nằm ngoài cụm rạp được phân công.',
    request: {
      params: showtimeIdParamsSchema,
      query: listBookingsForShowtimeQuerySchema,
    },
    responses: {
      200: {
        description: 'Danh sách đơn đặt chỗ của suất chiếu',
        content: {
          'application/json': {
            schema: ShowtimeBookingListResponseSchema,
          },
        },
      },
      401: jsonError('Chưa xác thực hoặc Access Token không hợp lệ'),
      403: forbiddenError,
      404: jsonError('Không tìm thấy suất chiếu'),
      422: jsonError('Mã suất chiếu hoặc tham số lọc không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });
}
