import express from 'express';
import helmet from 'helmet';
import { createLogger, requestLogger } from '@cinema/observability';
import { SERVICE_NAME } from './config/env.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { openApiDocument } from './openapi.js';
import { createNotificationsRouter } from './routes/notifications.routes.js';

/**
 * Tạo Express app (tách khỏi server.js để Supertest gọi trực tiếp không cần mở cổng).
 * `logger` mặc định ghi JSON ra stdout (im lặng khi chạy Vitest, NODE_ENV=test).
 * Route gửi email chỉ được gắn khi truyền `mailer` (server.js dựng từ cấu hình SMTP thật).
 *
 * @param {object} [options]
 * @param {import('pino').Logger} [options.logger]
 * @param {ReturnType<import('./mail/mailer.js').createMailer>} [options.mailer]
 * @param {ReturnType<import('@cinema/shared-schemas/s2s').createServiceAuthenticator>} [options.serviceAuth] Bắt buộc khi có `mailer`
 * @param {boolean} [options.exposeOpenApi=true] Công khai `/openapi.json`; server.js tắt khi NODE_ENV=production
 */
export function createApp({
  logger = createLogger({ service: SERVICE_NAME }),
  mailer,
  serviceAuth,
  exposeOpenApi = true,
} = {}) {
  // Fail-closed: không bao giờ mở route gửi mail khi thiếu cấu hình xác thực.
  if (mailer && !serviceAuth) throw new TypeError('createApp cần serviceAuth khi có mailer');

  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger({ logger }));
  // Dịch vụ nội bộ chỉ trả JSON nên CSP chặn mọi tài nguyên. Không bật CORS: trình duyệt không gọi trực tiếp.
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

  if (mailer) {
    app.use('/api/v1/notifications', createNotificationsRouter({ mailer, serviceAuth }));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
