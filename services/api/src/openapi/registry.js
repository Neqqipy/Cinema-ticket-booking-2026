import { ErrorResponseSchema, HealthResponseSchema, OpenAPIRegistry } from '@cinema/shared-schemas';
import { registerAnalyticsOpenApi } from '../modules/analytics/analytics.openapi.js';
import { registerAssistantOpenApi } from '../modules/assistant/assistant.openapi.js';
import { registerAuditoriumsOpenApi } from '../modules/auditoriums/auditoriums.openapi.js';
import { registerBookingsOpenApi } from '../modules/bookings/bookings.openapi.js';
import { registerCatalogOpenApi } from '../modules/catalog/catalog.openapi.js';
import { registerCheckInOpenApi } from '../modules/check-in/check-in.openapi.js';
import { registerCinemasAndAdminUsersOpenApi } from '../modules/cinemas/cinemas.openapi.js';
import { registerPricingOpenApi } from '../modules/pricing/pricing.openapi.js';
import { registerSeatHoldsOpenApi } from '../modules/seat-holds/seat-holds.openapi.js';
import { registerShowtimeOpenApi } from '../modules/showtimes/showtimes.openapi.js';
import { registerPaymentWebhookOpenApi } from '../modules/webhooks/payment-webhook.openapi.js';

/**
 * Registry OpenAPI 3.1 dùng chung cho toàn bộ route của `services/api`.
 * Các module API ở những task sau chỉ cần import `openApiRegistry` và đăng ký route bằng `registerPath(...)`.
 */
export const openApiRegistry = new OpenAPIRegistry();

openApiRegistry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
  description: 'Access Token JWT (hạn 15 phút) cấp sau khi đăng nhập',
});

openApiRegistry.register('HealthResponse', HealthResponseSchema);
openApiRegistry.register('ErrorResponse', ErrorResponseSchema);

openApiRegistry.registerPath({
  method: 'get',
  path: '/health',
  operationId: 'getHealth',
  tags: ['System'],
  security: [],
  summary: 'Kiểm tra trạng thái dịch vụ Core API',
  description: 'Endpoint công khai trả về trạng thái hoạt động của dịch vụ, dùng cho Docker Compose và giám sát.',
  responses: {
    200: {
      description: 'Dịch vụ đang hoạt động bình thường',
      content: {
        'application/json': {
          schema: HealthResponseSchema,
        },
      },
    },
    500: {
      description: 'Lỗi nội bộ hệ thống',
      content: {
        'application/json': {
          schema: ErrorResponseSchema,
        },
      },
    },
  },
});

registerAnalyticsOpenApi(openApiRegistry);
registerAssistantOpenApi(openApiRegistry);
registerAuditoriumsOpenApi(openApiRegistry);
registerBookingsOpenApi(openApiRegistry);
registerCatalogOpenApi(openApiRegistry);
registerCheckInOpenApi(openApiRegistry);
registerCinemasAndAdminUsersOpenApi(openApiRegistry);
registerPricingOpenApi(openApiRegistry);
registerSeatHoldsOpenApi(openApiRegistry);
registerShowtimeOpenApi(openApiRegistry);
registerPaymentWebhookOpenApi(openApiRegistry);
