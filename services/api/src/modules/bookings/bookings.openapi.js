import {
  BookingConcessionInputSchema,
  BookingConcessionLineSchema,
  BookingCustomerInputSchema,
  BookingDtoSchema,
  BookingPaymentInfoSchema,
  BookingTicketItemSchema,
  CreateBookingBodySchema,
  CreateBookingResponseSchema,
  ErrorResponseSchema,
  holdTokenSchema,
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
}
