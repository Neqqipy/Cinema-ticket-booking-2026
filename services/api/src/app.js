import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { createLogger, requestLogger } from '@cinema/observability';
import { SERVICE_NAME } from './config/env.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createShowtimesRouter } from './modules/showtimes/showtimes.routes.js';
import { generateOpenApiDocument } from './openapi/document.js';

/**
 * Tạo Express app (tách khỏi server.js để Supertest gọi trực tiếp không cần mở cổng).
 * `logger` mặc định ghi JSON ra stdout (im lặng khi chạy Vitest, NODE_ENV=test).
 * Nhóm route nghiệp vụ chỉ được gắn khi truyền service tương ứng (server.js dựng từ CSDL thật).
 *
 * @param {object} [options]
 * @param {import('pino').Logger} [options.logger]
 * @param {ReturnType<import('./modules/auth/auth.service.js').createAuthService>} [options.authService]
 * @param {ReturnType<import('./modules/showtimes/showtime.service.js').createShowtimeService>} [options.showtimeService]
 */
export function createApp({ logger = createLogger({ service: SERVICE_NAME }), authService, showtimeService } = {}) {
  const app = express();
  const openApiDocument = generateOpenApiDocument();

  app.disable('x-powered-by');
  app.use(requestLogger({ logger }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: SERVICE_NAME });
  });

  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: 'Cinema Core API — Swagger UI',
    }),
  );

  if (authService) {
    app.use('/api/v1/auth', createAuthRouter({ authService }));
  }

  if (showtimeService) {
    app.use('/api/v1/showtimes', createShowtimesRouter({ showtimeService }));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
