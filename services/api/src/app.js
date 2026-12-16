import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { SERVICE_NAME } from './config/env.js';
import { errorHandler, notFoundHandler } from './middlewares/error-handler.js';
import { generateOpenApiDocument } from './openapi/document.js';

/** Tạo Express app (tách khỏi server.js để Supertest gọi trực tiếp không cần mở cổng). */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: SERVICE_NAME });
  });

  const openApiDocument = generateOpenApiDocument();
  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: 'Cinema Core API — Swagger UI',
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
