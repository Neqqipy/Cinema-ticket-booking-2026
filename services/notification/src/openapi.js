import { z } from 'zod';
import { emailVerificationBodySchema } from '@cinema/shared-schemas/notification';

/**
 * Chuyển schema body (z.object phẳng) sang JSON Schema 2020-12, đúng dialect của OpenAPI 3.1.
 * Dùng chính schema mà route kiểm chứng nên đặc tả không lệch khỏi mã nguồn.
 *
 * Trường dạng `string().trim().max().pipe(z.email())` cho ra hai nửa: chế độ `input` giữ `maxLength`,
 * chế độ `output` giữ `format`. Gộp hai nửa theo từng thuộc tính; `additionalProperties` của `output`
 * bị bỏ vì route chỉ lược trường lạ chứ không từ chối.
 */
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

/** Endpoint nội bộ cần đồng thời API key và Service Token. */
const internalSecurity = [{ apiKey: [], serviceToken: [] }];
const unauthorized = errorResponse('Thiếu hoặc sai API key, Service Token, `aud`, `scope`, hoặc token hết hạn');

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
    '/api/v1/notifications/email-verification': {
      post: {
        tags: ['Notifications'],
        security: internalSecurity,
        operationId: 'sendEmailVerification',
        summary: 'Gửi email xác thực tài khoản',
        description:
          'Dựng email HTML tiếng Việt (họ tên và liên kết đều được escape chống XSS) rồi gửi qua SMTP. ' +
          'Trả 202 khi máy chủ SMTP đã nhận thư.',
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
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/EmailVerificationRequest' },
              example: {
                to: 'khach.moi@example.com',
                fullName: 'Nguyễn Khách Mới',
                verifyUrl: 'http://localhost:5173/verify-email?token=abc123',
              },
            },
          },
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
      EmailVerificationRequest: toRequestSchema(emailVerificationBodySchema),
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
