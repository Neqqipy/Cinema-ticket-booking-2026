import { z } from 'zod';
import {
  bookingCancelledBodySchema,
  bookingConfirmationBodySchema,
  bookingRefundedBodySchema,
  emailVerificationBodySchema,
} from '@cinema/shared-schemas/notification';

/**
 * Trường dạng `string().trim().max().pipe(z.email())` cho ra hai nửa: chế độ `input` giữ `maxLength`,
 * chế độ `output` giữ `format`. Gộp hai nửa theo từng thuộc tính, kể cả object và mảng lồng nhau;
 * `additionalProperties` của `output` bị bỏ vì route chỉ lược trường lạ chứ không từ chối.
 */
function mergeSchemas(input, output) {
  if (input.type === 'object') {
    const properties = Object.fromEntries(
      Object.entries(input.properties).map(([key, value]) => [key, mergeSchemas(value, output.properties[key])]),
    );
    return { type: 'object', properties, required: input.required };
  }
  if (input.type === 'array') return { ...output, ...input, items: mergeSchemas(input.items, output.items) };
  return { ...output, ...input };
}

/**
 * Chuyển schema body sang JSON Schema 2020-12, đúng dialect của OpenAPI 3.1.
 * Dùng chính schema mà route kiểm chứng nên đặc tả không lệch khỏi mã nguồn.
 */
function toRequestSchema(schema) {
  return mergeSchemas(z.toJSONSchema(schema, { io: 'input' }), z.toJSONSchema(schema, { io: 'output' }));
}

const errorResponse = (description) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
});

/** Endpoint nội bộ cần đồng thời API key và Service Token. */
const internalSecurity = [{ apiKey: [], serviceToken: [] }];
const unauthorized = errorResponse('Thiếu hoặc sai API key, Service Token, `aud`, `scope`, hoặc token hết hạn');

/** Mô tả chung cho mọi endpoint gửi email (cùng xác thực, cùng tập mã phản hồi). */
const emailPath = ({ operationId, summary, description, schemaName, example }) => ({
  post: {
    tags: ['Notifications'],
    security: internalSecurity,
    operationId,
    summary,
    description,
    parameters: [
      {
        name: 'x-request-id',
        in: 'header',
        required: false,
        description: 'Mã truy vết truyền từ Core API; thiếu thì dịch vụ tự sinh',
        schema: { type: 'string' },
      },
    ],
    requestBody: {
      required: true,
      content: { 'application/json': { schema: { $ref: `#/components/schemas/${schemaName}` }, example } },
    },
    responses: {
      202: {
        description: 'Máy chủ SMTP đã nhận email',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/MessageAcceptedResponse' } } },
      },
      401: unauthorized,
      400: errorResponse('Body không phải JSON hợp lệ (`INVALID_JSON`)'),
      413: errorResponse('Body quá lớn (`PAYLOAD_TOO_LARGE`)'),
      422: errorResponse('Dữ liệu không hợp lệ (`VALIDATION_ERROR`, kèm `details` từng trường)'),
      502: errorResponse('Máy chủ SMTP từ chối hoặc không kết nối được (`MAIL_DELIVERY_FAILED`)'),
    },
  },
});

const bookingExample = { to: 'khach@example.com', customerName: 'Nguyễn Văn An', bookingCode: 'CVN-ABCD2345' };
const ticketExample = {
  movieTitle: 'Mai',
  cinemaName: 'CinemaVN Nguyễn Văn Cừ',
  cinemaAddress: '227 Nguyễn Văn Cừ, Quận 5',
  auditoriumName: 'Phòng 1',
  startsAt: '2026-12-26T12:30:00.000Z',
  seats: ['A1', 'A2'],
  concessions: [{ name: 'Combo Solo', quantity: 1 }],
};

/** Đặc tả OpenAPI 3.1 của Notification Service, phục vụ tại `GET /openapi.json`. */
export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'CinemaVN Notification Service',
    version: '0.1.0',
    description:
      'Dịch vụ nội bộ gửi email (xác thực tài khoản, vé điện tử) qua SMTP. Chỉ Core API được gọi; ' +
      'xác thực bằng API key + Service Token Ed25519.',
  },
  servers: [{ url: 'http://localhost:3002', description: 'Local / Docker Compose' }],
  tags: [
    { name: 'System', description: 'Trạng thái dịch vụ' },
    { name: 'Notifications', description: 'Gửi email cho người dùng' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        operationId: 'getHealth',
        summary: 'Kiểm tra dịch vụ đang chạy',
        responses: {
          200: {
            description: 'Dịch vụ hoạt động',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthResponse' } } },
          },
        },
      },
    },
    '/api/v1/notifications/email-verification': emailPath({
      operationId: 'sendEmailVerification',
      summary: 'Gửi email xác thực tài khoản',
      description:
        'Dựng email HTML tiếng Việt (họ tên và liên kết đều được escape chống XSS) rồi gửi qua SMTP. ' +
        'Trả 202 khi máy chủ SMTP đã nhận thư.',
      schemaName: 'EmailVerificationRequest',
      example: {
        to: 'khach.moi@example.com',
        fullName: 'Nguyễn Khách Mới',
        verifyUrl: 'http://localhost:5173/verify-email?token=abc123',
      },
    }),
    '/api/v1/notifications/booking-confirmation': emailPath({
      operationId: 'sendBookingConfirmation',
      summary: 'Gửi email vé điện tử kèm mã QR',
      description:
        'Sinh ảnh QR từ `qrPayload` đã ký HMAC (Core API ký) và đính kèm inline `cid:ticket-qr`. ' +
        'Từ chối payload thiếu chữ ký, khác mã đặt chỗ hoặc chứa trường ngoài định dạng ký.',
      schemaName: 'BookingConfirmationRequest',
      example: {
        ...bookingExample,
        totalAmountVnd: 279000,
        qrPayload: `CVN-ABCD2345.${'a'.repeat(64)}`,
        ticket: ticketExample,
      },
    }),
    '/api/v1/notifications/booking-cancelled': emailPath({
      operationId: 'sendBookingCancelled',
      summary: 'Gửi email xác nhận hủy vé',
      description: 'Gửi sau khi khách hủy vé theo chính sách. `refunded=false` khi việc hoàn tiền còn chờ xử lý.',
      schemaName: 'BookingCancelledRequest',
      example: { ...bookingExample, refundAmountVnd: 279000, refunded: true, ticket: ticketExample },
    }),
    '/api/v1/notifications/booking-refunded': emailPath({
      operationId: 'sendBookingRefunded',
      summary: 'Gửi email hoàn tiền do thanh toán muộn',
      description: 'Gửi khi thanh toán thành công nhưng đơn đã hết hạn hoặc đã hủy (Late Payment).',
      schemaName: 'BookingRefundedRequest',
      example: { ...bookingExample, amountVnd: 279000, reason: 'LATE_PAYMENT_BOOKING_EXPIRED', refunded: true },
    }),
  },
  components: {
    securitySchemes: {
      apiKey: { type: 'apiKey', in: 'header', name: 'x-api-key', description: 'API key nội bộ giữa các dịch vụ' },
      serviceToken: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Service Token ký Ed25519, hạn 60 giây, đúng `aud` và `scope`',
      },
    },
    schemas: {
      EmailVerificationRequest: toRequestSchema(emailVerificationBodySchema),
      BookingConfirmationRequest: toRequestSchema(bookingConfirmationBodySchema),
      BookingCancelledRequest: toRequestSchema(bookingCancelledBodySchema),
      BookingRefundedRequest: toRequestSchema(bookingRefundedBodySchema),
      HealthResponse: {
        type: 'object',
        required: ['status', 'service'],
        properties: { status: { type: 'string', const: 'ok' }, service: { type: 'string', const: 'notification' } },
      },
      MessageAcceptedResponse: {
        type: 'object',
        required: ['data'],
        properties: {
          data: {
            type: 'object',
            required: ['messageId'],
            properties: { messageId: { type: 'string', description: 'Message-ID do Nodemailer sinh' } },
          },
        },
      },
      ErrorResponse: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', examples: ['VALIDATION_ERROR'] },
              message: { type: 'string' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  required: ['field', 'message'],
                  properties: { field: { type: 'string' }, message: { type: 'string' } },
                },
              },
              requestId: { type: 'string' },
            },
          },
        },
      },
    },
  },
};
