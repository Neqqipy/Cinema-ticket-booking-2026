import express from 'express';
import { createLogger, requestLogger } from '@cinema/observability';
import { SERVICE_NAME } from './config/env.js';

/**
 * Tạo Express app (tách khỏi server.js để Supertest gọi trực tiếp không cần mở cổng).
 * `logger` mặc định ghi JSON ra stdout (im lặng khi chạy Vitest, NODE_ENV=test).
 */
export function createApp({ logger = createLogger({ service: SERVICE_NAME }) } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLogger({ logger }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: SERVICE_NAME });
  });

  return app;
}
