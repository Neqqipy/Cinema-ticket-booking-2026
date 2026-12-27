import {
  BookingConcessionInputSchema,
  BookingConcessionLineSchema,
  BookingCustomerInputSchema,
  BookingDtoSchema,
  BookingLookupBodySchema,
  BookingLookupCustomerSchema,
  BookingLookupDtoSchema,
  BookingLookupResponseSchema,
  BookingLookupShowtimeSchema,
  BookingPaymentInfoSchema,
  BookingTicketItemSchema,
  CancelBookingBodySchema,
  CancelBookingResponseSchema,
  CancelBookingResultSchema,
  CreateBookingBodySchema,
  CreateBookingResponseSchema,
  ErrorResponseSchema,
  MyBookingListResponseSchema,
  holdTokenSchema,
  listMyBookingsQuerySchema,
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
 * Đăng ký schema và đường dẫn Đặt vé Customer & Guest Checkout vào OpenAPI 3.1 registry (Issue #32).
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerBookingsOpenApi(registry) {
  registry.register('BookingCustomerInput', BookingCustomerInputSchema);
  registry.register('BookingConcessionInput', BookingConcessionInputSchema);
  registry.register('CreateBookingBody', CreateBookingBodySchema);
  registry.register('BookingTicketItem', BookingTicketItemSchema);
  registry.register('BookingConcessionLine', BookingConcessionLineSchema);
  registry.register('BookingPaymentInfo', BookingPaymentInfoSchema);
  registry.register('Booking', BookingDtoSchema);
  registry.register('CreateBookingResponse', CreateBookingResponseSchema);
  registry.register('BookingLookupBody', BookingLookupBodySchema);
  registry.register('BookingLookupCustomer', BookingLookupCustomerSchema);
  registry.register('BookingLookupShowtime', BookingLookupShowtimeSchema);
  registry.register('BookingLookup', BookingLookupDtoSchema);
  registry.register('BookingLookupResponse', BookingLookupResponseSchema);
  registry.register('CancelBookingBody', CancelBookingBodySchema);
  registry.register('CancelBookingResult', CancelBookingResultSchema);
  registry.register('CancelBookingResponse', CancelBookingResponseSchema);

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings',
    operationId: 'createBooking',
    tags: ['Bookings'],
    security: [{}, { bearerAuth: [] }],
    summary: 'Tạo đơn đặt vé cho Khách hàng đăng nhập hoặc Khách vãng lai (Guest Checkout)',
    description:
      'Kiểm tra hiệu lực phiên giữ ghế (`X-Hold-Token` hoặc `holdToken`), tự tính lại toàn bộ tiền vé và combo bắp nước ở server, sinh mã đặt chỗ khó đoán (`bookingCode`), tạo đơn ở trạng thái `pending_payment` và gọi Payment Service khởi tạo phiên thanh toán kèm `checkoutUrl`. Trả header `Cache-Control: no-store`.',
    request: {
      headers: z.object({
        'x-hold-token': holdTokenSchema.optional(),
      }),
      body: {
        required: true,
        content: {
          'application/json': {
            schema: CreateBookingBodySchema,
          },
        },
      },
    },
    responses: {
      201: {
        description: 'Tạo đơn đặt vé và phiên thanh toán thành công',
        content: {
          'application/json': {
            schema: CreateBookingResponseSchema,
          },
        },
      },
      401: jsonError('Access token Bearer không hợp lệ hoặc tài khoản bị khóa'),
      404: jsonError('Không tìm thấy suất chiếu hoặc combo bắp nước'),
      409: jsonError('Phiên giữ ghế đã hết hạn, ghế đã bị đặt, suất chiếu ngừng mở bán hoặc combo tạm ngưng'),
      422: jsonError('Dữ liệu đầu vào, thông tin khách vãng lai hoặc quy tắc chọn ghế không hợp lệ'),
      429: jsonError('Vượt quá giới hạn tần suất tạo đơn đặt vé'),
      502: jsonError('Không thể kết nối Payment Service (ghế đã được tự động giải phóng)'),
      503: jsonError('Không thể sinh mã đặt chỗ tạm thời, vui lòng thử lại'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/lookup',
    operationId: 'lookupBookingByCode',
    tags: ['Bookings'],
    security: [{}, { bearerAuth: [] }],
    summary: 'Tra cứu vé điện tử bằng mã đặt chỗ và email đặt vé cho khách vãng lai',
    description:
      'Tra cứu trạng thái đơn đặt vé, suất chiếu, ghế và combo bắp nước bằng JSON body (`bookingCode`, `email`) để tránh lộ email trên URL và access log. Bắt buộc khớp email không phân biệt chữ hoa/thường; mã sai định dạng, không tồn tại hoặc sai email đều trả 404 thống nhất để chống IDOR. Che bớt email/SĐT (PII masking), gắn header `Cache-Control: no-store` và chỉ trả `qrPayload` đã ký HMAC khi đơn ở trạng thái `confirmed`.',
    request: {
      body: {
        required: true,
        content: {
          'application/json': {
            schema: BookingLookupBodySchema,
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Tìm thấy thông tin vé khớp mã đặt chỗ và email (đã che PII, kèm header Cache-Control: no-store)',
        content: {
          'application/json': {
            schema: BookingLookupResponseSchema,
          },
        },
      },
      404: jsonError('Không tìm thấy đơn đặt vé phù hợp (mã sai định dạng, không tồn tại hoặc không khớp email)'),
      422: jsonError('Thiếu mã đặt chỗ hoặc email không đúng định dạng'),
      429: jsonError('Vượt quá giới hạn tần suất tra cứu vé'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings/me',
    operationId: 'listMyBookings',
    tags: ['Bookings'],
    summary: 'Lịch sử đặt vé của người dùng đang đăng nhập',
    description:
      'Danh sách đơn gắn với tài khoản, mới nhất trước, có phân trang và lọc theo trạng thái. Mỗi đơn cùng cấu trúc với kết quả tra cứu vé (đã che PII, `qrPayload` chỉ có khi `confirmed`). Header `Cache-Control: no-store`.',
    request: { query: listMyBookingsQuerySchema },
    responses: {
      200: {
        description: 'Danh sách đơn đặt vé của tài khoản',
        content: { 'application/json': { schema: MyBookingListResponseSchema } },
      },
      401: jsonError('Thiếu, sai hoặc hết hạn Access Token'),
      422: jsonError('Tham số phân trang hoặc trạng thái không hợp lệ'),
      429: jsonError('Vượt quá giới hạn tần suất toàn API'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/cancel',
    operationId: 'cancelBooking',
    tags: ['Bookings'],
    security: [{}, { bearerAuth: [] }],
    summary: 'Hủy vé theo chính sách trước giờ chiếu và kích hoạt hoàn tiền',
    description:
      'Hỗ trợ cả Khách hàng đăng nhập (`Authorization: Bearer` đối chiếu `user_id`) và Khách vãng lai (đối chiếu `bookingCode` + `email`). ' +
      'Chặn hủy nếu vé đã check-in, chưa thanh toán, đã hủy hoặc sát giờ chiếu (mặc định < 120 phút). ' +
      'Thực hiện atomic UPDATE sang `cancelled` và giải phóng ghế trước khi gọi Payment Service hoàn tiền kèm `Idempotency-Key`, sau đó gửi email xác nhận hủy qua Notification Service. Header `Cache-Control: no-store`.',
    request: {
      body: {
        required: true,
        content: {
          'application/json': {
            schema: CancelBookingBodySchema,
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Hủy vé thành công, ghế đã được giải phóng và đã xử lý/ghi nhận hoàn tiền',
        content: { 'application/json': { schema: CancelBookingResponseSchema } },
      },
      401: jsonError('Access token Bearer không hợp lệ hoặc đã hết hạn'),
      404: jsonError('Không tìm thấy đơn đặt vé phù hợp hoặc không có quyền hủy (chống IDOR)'),
      409: jsonError('Không thể hủy do vé đã soát, đã hủy trước đó, chưa thanh toán hoặc quá hạn hủy trước giờ chiếu'),
      422: jsonError('Dữ liệu gửi lên không hợp lệ hoặc khách vãng lai thiếu email xác minh'),
      429: jsonError('Vượt quá giới hạn tần suất hủy vé'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });
}
