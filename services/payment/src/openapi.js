import { z } from 'zod';
import {
  PAYMENT_MAX_AMOUNT_VND,
  PAYMENT_STATUSES,
  confirmPaymentBodySchema,
  createPaymentSessionBodySchema,
  refundPaymentBodySchema,
} from '@cinema/shared-schemas/payment';

function toRequestSchema(schema) {
  const input = z.toJSONSchema(schema, { io: 'input' });
  const output = z.toJSONSchema(schema, { io: 'output' });
  const properties = Object.fromEntries(
    Object.entries(input.properties).map(([key, value]) => [key, { ...output.properties[key], ...value }]),
  );
  return { type: 'object', properties, required: input.required };
}

const errorResponse = (description) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
});

const requestIdParam = {
  name: 'x-request-id',
  in: 'header',
  required: false,
  description: 'Mã truy vết yêu cầu xuyên suốt các dịch vụ',
  schema: { type: 'string', pattern: '^[A-Za-z0-9._:-]{1,128}$' },
};

const idPathParam = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'UUID của phiên thanh toán',
  schema: { type: 'string', format: 'uuid' },
};

/** Endpoint nội bộ cần đồng thời API key và Service Token. */
const internalSecurity = [{ apiKey: [], serviceToken: [] }];
const unauthorized = errorResponse('Thiếu hoặc sai API key, Service Token, `aud`, `scope`, hoặc token hết hạn');

/** Đặc tả OpenAPI 3.1 của Payment Service, phục vụ tại `GET /openapi.json`. */
export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'CinemaVN Payment Service',
    version: '0.1.0',
    description:
      'Dịch vụ thanh toán giả lập và hoàn tiền sở hữu CSDL riêng `cinema_payment`. ' +
      'Chỉ Core API được gọi, xác thực bằng API key + Service Token Ed25519; kết quả gửi về qua Webhook HMAC-SHA256.',
  },
  servers: [{ url: 'http://localhost:3001', description: 'Local / Docker Compose' }],
  tags: [
    { name: 'System', description: 'Trạng thái dịch vụ' },
    { name: 'Payments', description: 'Phiên thanh toán giả lập, SePay Sandbox và hoàn tiền' },
    { name: 'Webhooks', description: 'Endpoint nhận IPN từ cổng thanh toán ngoài' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        operationId: 'getPaymentHealth',
        summary: 'Kiểm tra dịch vụ thanh toán đang chạy',
        responses: {
          200: {
            description: 'Dịch vụ hoạt động',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthResponse' } } },
          },
        },
      },
    },
    '/health/db': {
      get: {
        tags: ['System'],
        operationId: 'getPaymentDatabaseHealth',
        summary: 'Kiểm tra kết nối CSDL cinema_payment',
        responses: {
          200: {
            description: 'CSDL phản hồi bình thường',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthResponse' } } },
          },
          503: {
            description: 'Không kết nối được CSDL (`DATABASE_UNAVAILABLE`)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
          },
        },
      },
    },
    '/api/v1/payments/sessions': {
      post: {
        tags: ['Payments'],
        security: internalSecurity,
        operationId: 'createPaymentSession',
        summary: 'Tạo phiên thanh toán giả lập',
        parameters: [requestIdParam],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: toRequestSchema(createPaymentSessionBodySchema) } },
        },
        responses: {
          201: {
            description: 'Tạo phiên thanh toán thành công (trạng thái pending)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PaymentSingleResponse' } } },
          },
          401: unauthorized,
          400: errorResponse('Body không phải JSON hợp lệ'),
          409: errorResponse('Đơn đặt chỗ đã được thanh toán thành công trước đó'),
          422: errorResponse('Dữ liệu đầu vào không hợp lệ'),
        },
      },
    },
    '/api/v1/payments': {
      get: {
        tags: ['Payments'],
        security: internalSecurity,
        operationId: 'listPayments',
        summary: 'Lấy danh sách giao dịch thanh toán có phân trang',
        parameters: [
          requestIdParam,
          {
            name: 'bookingCode',
            in: 'query',
            required: false,
            schema: { type: 'string', minLength: 3, maxLength: 32, pattern: '^[A-Z0-9-]+$' },
          },
          { name: 'status', in: 'query', required: false, schema: { type: 'string', enum: [...PAYMENT_STATUSES] } },
          { name: 'page', in: 'query', required: false, schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'pageSize',
            in: 'query',
            required: false,
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        ],
        responses: {
          200: {
            description: 'Danh sách giao dịch thanh toán',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PaymentListResponse' } } },
          },
          401: unauthorized,
          422: errorResponse('Tham số truy vấn không hợp lệ'),
        },
      },
    },
    '/api/v1/payments/{id}': {
      get: {
        tags: ['Payments'],
        security: internalSecurity,
        operationId: 'getPaymentById',
        summary: 'Xem chi tiết phiên thanh toán theo UUID',
        parameters: [requestIdParam, idPathParam],
        responses: {
          200: {
            description: 'Thông tin phiên thanh toán',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PaymentSingleResponse' } } },
          },
          401: unauthorized,
          404: errorResponse('Không tìm thấy giao dịch thanh toán'),
          422: errorResponse('UUID không hợp lệ'),
        },
      },
    },
    '/api/v1/payments/{id}/confirm': {
      post: {
        tags: ['Payments'],
        security: internalSecurity,
        operationId: 'confirmPayment',
        summary: 'Xác nhận kết quả thanh toán giả lập (succeeded hoặc failed)',
        parameters: [requestIdParam, idPathParam],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: toRequestSchema(confirmPaymentBodySchema) } },
        },
        responses: {
          200: {
            description: 'Cập nhật trạng thái thanh toán thành công',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PaymentSingleResponse' } } },
          },
          401: unauthorized,
          400: errorResponse('Body không phải JSON hợp lệ'),
          404: errorResponse('Không tìm thấy giao dịch thanh toán'),
          409: errorResponse('Trạng thái giao dịch không hợp lệ hoặc đơn đã thanh toán thành công'),
          422: errorResponse('Dữ liệu đầu vào không hợp lệ'),
        },
      },
    },
    '/api/v1/payments/{id}/refund': {
      post: {
        tags: ['Payments'],
        security: internalSecurity,
        operationId: 'refundPayment',
        summary: 'Xử lý hoàn tiền cho giao dịch đã thanh toán thành công',
        parameters: [requestIdParam, idPathParam],
        requestBody: {
          required: false,
          content: { 'application/json': { schema: toRequestSchema(refundPaymentBodySchema) } },
        },
        responses: {
          200: {
            description: 'Hoàn tiền thành công (trạng thái refunded)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PaymentSingleResponse' } } },
          },
          401: unauthorized,
          404: errorResponse('Không tìm thấy giao dịch thanh toán'),
          409: errorResponse('Giao dịch chưa thành công hoặc đã hoàn tiền trước đó'),
          422: errorResponse('Dữ liệu đầu vào không hợp lệ'),
        },
      },
    },
    '/api/v1/webhooks/sepay': {
      post: {
        tags: ['Webhooks'],
        operationId: 'receiveSepayWebhook',
        summary: 'Nhận Webhook chuyển khoản ngân hàng từ SePay Test Mode',
        description:
          'Endpoint công khai chỉ bật khi `PAYMENT_PROVIDER=sepay`. Xác thực qua header `Authorization: Apikey <SEPAY_API_KEY>`, ' +
          'kiểm tra khớp số tiền VND và xử lý idempotent theo khóa dòng CSDL.',
        parameters: [
          requestIdParam,
          {
            name: 'authorization',
            in: 'header',
            required: true,
            description: 'Khóa xác thực dạng `Apikey <SEPAY_API_KEY>` cấu hình trên SePay Webhook',
            schema: { type: 'string' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['id', 'transferType', 'transferAmount'],
                properties: {
                  id: { type: ['integer', 'string'], example: 92704 },
                  gateway: { type: 'string', example: 'Vietcombank' },
                  transactionDate: { type: 'string', example: '2026-12-27 09:50:00' },
                  accountNumber: { type: 'string', example: '0123499999' },
                  code: { type: ['string', 'null'] },
                  content: { type: 'string', example: 'Thanh toan CVN-2026-0001' },
                  transferType: { type: 'string', enum: ['in', 'out'] },
                  transferAmount: { type: ['number', 'string'], example: 190000 },
                  referenceCode: { type: ['string', 'null'], example: 'MBVCB.3278907687' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Đã tiếp nhận và xử lý (hoặc bỏ qua idempotent) Webhook hợp lệ',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['success'],
                  properties: {
                    success: { type: 'boolean', example: true },
                    idempotent: { type: 'boolean', example: false },
                    ignored: { type: 'boolean', example: false },
                  },
                },
              },
            },
          },
          401: errorResponse('Thiếu hoặc sai header Authorization Apikey từ SePay'),
          404: errorResponse('Không tìm thấy giao dịch tương ứng mã đặt chỗ'),
          409: errorResponse('Trạng thái giao dịch không hợp lệ để cập nhật'),
          422: errorResponse('Payload Webhook không hợp lệ hoặc lệch số tiền VND'),
          503: errorResponse('Chưa đồng bộ được kết quả sang Core API, SePay cần thử lại'),
        },
      },
    },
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
      HealthResponse: {
        type: 'object',
        required: ['status', 'service'],
        properties: {
          status: { type: 'string', enum: ['ok'] },
          service: { type: 'string', example: 'payment' },
        },
      },
      PaymentTransaction: {
        type: 'object',
        required: [
          'id',
          'bookingCode',
          'amountVnd',
          'status',
          'providerRef',
          'checkoutUrl',
          'paidAt',
          'refundedAt',
          'createdAt',
          'updatedAt',
        ],
        properties: {
          id: { type: 'string', format: 'uuid' },
          bookingCode: { type: 'string', example: 'CVN-2026-0001' },
          amountVnd: { type: 'integer', minimum: 0, maximum: PAYMENT_MAX_AMOUNT_VND, example: 190000 },
          status: { type: 'string', enum: [...PAYMENT_STATUSES] },
          providerRef: { type: ['string', 'null'], example: 'MOCK-A1B2C3D4E5F6' },
          checkoutUrl: { type: 'string', example: '/checkout/11111111-1111-4111-8111-111111111111' },
          paidAt: { type: ['string', 'null'], format: 'date-time' },
          refundedAt: { type: ['string', 'null'], format: 'date-time' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      PaymentSingleResponse: {
        type: 'object',
        required: ['data'],
        properties: { data: { $ref: '#/components/schemas/PaymentTransaction' } },
      },
      PaymentListResponse: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: { type: 'array', items: { $ref: '#/components/schemas/PaymentTransaction' } },
          meta: {
            type: 'object',
            required: ['page', 'pageSize', 'total', 'totalPages'],
            properties: {
              page: { type: 'integer', minimum: 1 },
              pageSize: { type: 'integer', minimum: 1, maximum: 100 },
              total: { type: 'integer', minimum: 0 },
              totalPages: { type: 'integer', minimum: 0 },
            },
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
              code: { type: 'string', example: 'VALIDATION_ERROR' },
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
