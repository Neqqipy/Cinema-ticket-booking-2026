import express from 'express';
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
 * @param {boolean} [options.exposeOpenApi=true] Công khai `/openapi.json`; server.js tắt khi NODE_ENV=production
 * @param {boolean} [options.enableMockCheckout=true] Gắn trang thanh toán giả lập `/checkout/:id`
 */
export function createApp({
  logger = createLogger({ service: SERVICE_NAME }),
  paymentService,
  exposeOpenApi = true,
  enableMockCheckout = true,
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger({ logger }));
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
    app.use('/api/v1/payments', createPaymentsRouter({ paymentService }));
    if (enableMockCheckout) {
      app.use('/checkout', createMockCheckoutRouter({ paymentService }));
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
