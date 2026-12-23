import {
  AttendeeItemDtoSchema,
  AttendeeSummarySchema,
  CheckInConcessionItemSchema,
  CheckInResponseSchema,
  CheckInTicketDtoSchema,
  ErrorResponseSchema,
  ShowtimeAttendeesResponseSchema,
  checkInRequestBodySchema,
  listAttendeesQuerySchema,
  showtimeIdParamsSchema,
} from '@cinema/shared-schemas';

const jsonError = (description) => ({
  description,
  content: {
    'application/json': {
      schema: ErrorResponseSchema,
    },
  },
});

const staffForbiddenError = jsonError(
  'Không đủ quyền: `FORBIDDEN` khi vai trò không phải Staff, Manager hoặc Admin; ' +
    '`CINEMA_SCOPE_REQUIRED` khi tài khoản Staff/Manager chưa được phân công cụm rạp',
);

/**
 * Đăng ký toàn bộ schema và endpoint `/api/v1/staff/*` vào OpenAPI 3.1 registry.
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerCheckInOpenApi(registry) {
  registry.register('CheckInRequest', checkInRequestBodySchema);
  registry.register('CheckInConcessionItem', CheckInConcessionItemSchema);
  registry.register('CheckInTicket', CheckInTicketDtoSchema);
  registry.register('CheckInResponse', CheckInResponseSchema);
  registry.register('ShowtimeAttendee', AttendeeItemDtoSchema);
  registry.register('ShowtimeAttendeesSummary', AttendeeSummarySchema);
  registry.register('ShowtimeAttendeesResponse', ShowtimeAttendeesResponseSchema);

  registry.registerPath({
    method: 'post',
    path: '/api/v1/staff/check-in',
    operationId: 'staffCheckInTicket',
    tags: ['Staff Check-in'],
    summary: 'Nhân viên rạp soát vé Check-in bằng mã QR đã ký HMAC-SHA256 hoặc mã đặt chỗ nhập tay',
    description:
      'Chỉ chấp nhận tài khoản `staff`, `manager` (trong cụm rạp được phân công qua `scopeToCinema`) hoặc `admin` (toàn chuỗi). ' +
      'Khi gửi `qrPayload` (hoặc kèm `signature`), hệ thống bắt buộc xác thực chữ ký HMAC-SHA256 bằng `crypto.timingSafeEqual` ' +
      '(chữ ký sai hoặc lệch `showtimeId` trả `422 INVALID_QR_SIGNATURE`, không trả `401` để tránh hiểu nhầm hết phiên đăng nhập). ' +
      'Hỗ trợ nhập tay `bookingCode` đơn lẻ dự phòng khi camera không quét được QR (ghi log kiểm toán `method: "manual"`). ' +
      'Cập nhật nguyên tử `checked_in_at` và `checked_in_by` để chặn quét trùng đồng thời; áp dụng rate limit riêng theo tài khoản.',
    request: {
      body: {
        required: true,
        content: {
          'application/json': {
            schema: checkInRequestBodySchema,
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Soát vé thành công',
        content: {
          'application/json': {
            schema: CheckInResponseSchema,
          },
        },
      },
      400: jsonError('JSON gửi lên sai cú pháp'),
      401: jsonError('Chưa xác thực hoặc Access Token không hợp lệ'),
      403: staffForbiddenError,
      404: jsonError('Không tìm thấy vé thuộc cụm rạp này'),
      409: jsonError(
        'Xung đột trạng thái: `ALREADY_CHECKED_IN` (kèm thời điểm đã soát), `BOOKING_NOT_PAID`, `BOOKING_CANCELLED`, `BOOKING_EXPIRED`, `SHOWTIME_CANCELLED` hoặc `SHOWTIME_NOT_OPEN_FOR_CHECK_IN`',
      ),
      422: jsonError(
        'Dữ liệu mã QR, chữ ký HMAC hoặc mã đặt chỗ không hợp lệ / thiếu chữ ký trên `qrPayload` (`VALIDATION_ERROR`, `INVALID_QR_SIGNATURE`)',
      ),
      429: jsonError('Vượt quá giới hạn tần suất soát vé'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/staff/showtimes/{id}/attendees',
    operationId: 'listShowtimeAttendees',
    tags: ['Staff Check-in'],
    summary: 'Xem danh sách khán giả và tiến độ check-in theo suất chiếu',
    description:
      'Trả về danh sách khán giả phân trang (`pageSize <= 100`) kèm thống kê tổng hợp `summary` (tổng đơn confirmed, số đã check-in, số ghế) cho `staff`, `manager` và `admin`. ' +
      'Cô lập dữ liệu theo cụm rạp phụ trách; suất chiếu ngoài phạm vi trả `404`.',
    request: {
      params: showtimeIdParamsSchema,
      query: listAttendeesQuerySchema,
    },
    responses: {
      200: {
        description: 'Danh sách khán giả kèm thống kê soát vé và thông tin phân trang',
        content: {
          'application/json': {
            schema: ShowtimeAttendeesResponseSchema,
          },
        },
      },
      401: jsonError('Chưa xác thực hoặc Access Token không hợp lệ'),
      403: staffForbiddenError,
      404: jsonError('Không tìm thấy suất chiếu'),
      422: jsonError('Mã suất chiếu hoặc tham số lọc không hợp lệ'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });
}
