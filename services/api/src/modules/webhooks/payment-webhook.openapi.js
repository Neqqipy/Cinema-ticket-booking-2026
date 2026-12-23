import {
  ErrorResponseSchema,
  PaymentWebhookAckResponseSchema,
  PaymentWebhookPayloadSchema,
  WEBHOOK_HEADERS,
  WEBHOOK_SIGNATURE_REGEX,
  WEBHOOK_TIMESTAMP_REGEX,
  webhookEventIdSchema,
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
 * Đăng ký schema và endpoint `POST /api/v1/webhooks/payment` vào OpenAPI 3.1 registry.
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerPaymentWebhookOpenApi(registry) {
  registry.register('PaymentWebhookPayload', PaymentWebhookPayloadSchema);
  registry.register('PaymentWebhookAckResponse', PaymentWebhookAckResponseSchema);

  registry.registerPath({
    method: 'post',
    path: '/api/v1/webhooks/payment',
    operationId: 'receivePaymentWebhook',
    tags: ['Webhooks'],
    security: [],
    summary: 'Tiếp nhận Webhook thanh toán ký HMAC-SHA256 chống phát lại',
    description:
      'Endpoint liên dịch vụ nhận thông báo kết quả thanh toán từ `services/payment`. Xác thực chữ ký HMAC-SHA256 trên raw body (`x-webhook-signature`), cửa sổ timestamp 5 phút (`x-webhook-timestamp`) và chống xử lý trùng theo `x-webhook-event-id` trong bảng `processed_webhook_events`.',
    request: {
      headers: z.object({
        [WEBHOOK_HEADERS.EVENT_ID]: webhookEventIdSchema,
        [WEBHOOK_HEADERS.TIMESTAMP]: z
          .string()
          .regex(WEBHOOK_TIMESTAMP_REGEX)
          .openapi({ example: '1766500000', description: 'Unix timestamp (giây), chênh lệch tối đa 5 phút' }),
        [WEBHOOK_HEADERS.SIGNATURE]: z.string().regex(WEBHOOK_SIGNATURE_REGEX).openapi({
          example: 'sha256=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
          description: 'Chữ ký HMAC-SHA256 định dạng sha256=<hex> trên `${timestamp}.${eventId}.${rawBody}`',
        }),
      }),
      body: {
        required: true,
        content: {
          'application/json': {
            schema: PaymentWebhookPayloadSchema,
          },
        },
      },
    },
    responses: {
      200: {
        description: 'Đã tiếp nhận sự kiện webhook (bao gồm trường hợp trùng lặp idempotent `duplicate: true`)',
        content: {
          'application/json': {
            schema: PaymentWebhookAckResponseSchema,
          },
        },
      },
      401: jsonError('Thiếu header, timestamp quá 5 phút hoặc chữ ký HMAC-SHA256 không hợp lệ'),
      422: jsonError('Payload webhook sai định dạng hoặc eventId không khớp header'),
      500: jsonError('Lỗi nội bộ hệ thống'),
    },
  });
}
