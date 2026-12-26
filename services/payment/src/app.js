import express from 'express';
import helmet from 'helmet';
import { createLogger, requestLogger } from '@cinema/observability';
import { SERVICE_NAME } from './config/env.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { createMockCheckoutRouter } from './modules/payments/mock-checkout.routes.js';
import { createPaymentsRouter } from './modules/payments/payments.routes.js';
import { openApiDocument } from './openapi.js';

/**
 * Tạo Express app (tách khỏi server.js để Supertest gọi trực tiếp không cần mở cổng).
 * `logger` mặc định ghi JSON ra stdout (im lặng khi chạy Vitest, NODE_ENV=test).
 * Nhóm route thanh toán chỉ được gắn khi truyền `paymentService` (server.js dựng từ CSDL thật).
 *
 * @param {object} [options]
 * @param {import('pino').Logger} [options.logger]
 * @param {ReturnType<import('./modules/payments/payment.service.js').createPaymentService>} [options.paymentService]
 * @param {ReturnType<import('@cinema/shared-schemas/s2s').createServiceAuthenticator>} [options.serviceAuth] Bắt buộc khi có `paymentService`
 * @param {ReturnType<import('./modules/payments/checkout-token.js').createCheckoutTokens>} [options.checkoutTokens] Bắt buộc khi có `paymentService`
 * @param {boolean} [options.exposeOpenApi=true] Công khai `/openapi.json`; server.js tắt khi NODE_ENV=production
 * @param {boolean} [options.enableMockCheckout=true] Gắn trang thanh toán giả lập `/checkout/:id`
 */
export function createApp({
  logger = createLogger({ service: SERVICE_NAME }),
  paymentService,
  serviceAuth,
  checkoutTokens,
  exposeOpenApi = true,
  enableMockCheckout = true,
} = {}) {
  // Fail-closed: không bao giờ mở route thanh toán khi thiếu cấu hình xác thực.
  if (paymentService && !(serviceAuth && checkoutTokens)) {
    throw new TypeError('createApp cần serviceAuth và checkoutTokens khi có paymentService');
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger({ logger }));
  // Dịch vụ nội bộ chỉ trả JSON nên CSP chặn mọi tài nguyên (trang `/checkout` có CSP riêng). Không bật CORS: trình duyệt không gọi trực tiếp.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"], frameAncestors: ["'none'"] },
      },
      frameguard: { action: 'deny' },
    }),
  );
  app.use(express.json({ limit: '16kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: SERVICE_NAME });
  });

  if (exposeOpenApi) {
    app.get('/openapi.json', (_req, res) => {
      res.json(openApiDocument);
    });
  }

  if (paymentService) {
    app.use('/api/v1/payments', createPaymentsRouter({ paymentService, serviceAuth, checkoutTokens }));
    if (enableMockCheckout) {
      app.use('/checkout', createMockCheckoutRouter({ paymentService, checkoutTokens }));
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
