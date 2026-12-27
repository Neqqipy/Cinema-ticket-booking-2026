import express from 'express';
import helmet from 'helmet';
import { createLogger, getLogger, requestLogger } from '@cinema/observability';
import { SERVICE_NAME } from './config/env.js';
import { HttpError, errorHandler, notFoundHandler } from './http/errors.js';
import { createMockCheckoutRouter } from './modules/payments/mock-checkout.routes.js';
import { createPaymentsRouter } from './modules/payments/payments.routes.js';
import { createSepayCheckoutRouter } from './modules/payments/sepay-checkout.routes.js';
import { createSepayWebhookRouter } from './modules/payments/sepay-webhook.routes.js';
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
 * @param {() => Promise<unknown>} [options.checkDatabase] Truy vấn nhẹ tới CSDL cho `/health/db`; thiếu thì không gắn route
 * @param {boolean} [options.exposeOpenApi=true] Công khai `/openapi.json`; server.js tắt khi NODE_ENV=production
 * @param {boolean} [options.enableMockCheckout=true] Gắn trang thanh toán `/checkout/:id`
 * @param {'mock' | 'sepay'} [options.paymentProvider='mock'] Chế độ cổng thanh toán (`mock` mặc định giữ nguyên CI)
 * @param {ReturnType<import('./modules/payments/sepay-gateway.js').createSepayGateway>} [options.sepayGateway] Bắt buộc khi `paymentProvider='sepay'`
 * @param {string} [options.webAppUrl='http://localhost:5173'] URL công khai của SPA
 */
export function createApp({
  logger = createLogger({ service: SERVICE_NAME }),
  paymentService,
  serviceAuth,
  checkoutTokens,
  checkDatabase,
  exposeOpenApi = true,
  enableMockCheckout = true,
  paymentProvider = 'mock',
  sepayGateway,
  webAppUrl = 'http://localhost:5173',
} = {}) {
  // Fail-closed: không bao giờ mở route thanh toán khi thiếu cấu hình xác thực.
  if (paymentService && !(serviceAuth && checkoutTokens)) {
    throw new TypeError('createApp cần serviceAuth và checkoutTokens khi có paymentService');
  }
  if (paymentService && paymentProvider === 'sepay' && !sepayGateway) {
    throw new TypeError('createApp cần sepayGateway khi paymentProvider là sepay');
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
  app.use(
    express.json({
      limit: '16kb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    }),
  );

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: SERVICE_NAME });
  });

  // Tách khỏi `/health` để Render không khởi động lại dịch vụ khi chỉ CSDL gặp sự cố. Workflow keep-alive gọi route này
  // để Supabase không tạm dừng CSDL do lâu không có truy vấn.
  if (checkDatabase) {
    app.get('/health/db', async (req, res) => {
      try {
        await checkDatabase();
      } catch (err) {
        getLogger(req.log)?.error({ err }, 'Không truy vấn được CSDL cinema_payment');
        throw new HttpError(503, 'DATABASE_UNAVAILABLE', 'Không kết nối được cơ sở dữ liệu');
      }
      res.json({ status: 'ok', service: SERVICE_NAME });
    });
  }

  if (exposeOpenApi) {
    app.get('/openapi.json', (_req, res) => {
      res.json(openApiDocument);
    });
  }

  if (paymentService) {
    app.use('/api/v1/payments', createPaymentsRouter({ paymentService, serviceAuth, checkoutTokens }));
    if (paymentProvider === 'sepay' && sepayGateway) {
      app.use('/api/v1/webhooks/sepay', createSepayWebhookRouter({ paymentService, sepayGateway, logger }));
      if (enableMockCheckout) {
        app.use(
          '/checkout',
          createSepayCheckoutRouter({
            paymentService,
            checkoutTokens,
            sepayGateway,
            webAppUrl,
          }),
        );
      }
    } else if (enableMockCheckout) {
      app.use('/checkout', createMockCheckoutRouter({ paymentService, checkoutTokens }));
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
