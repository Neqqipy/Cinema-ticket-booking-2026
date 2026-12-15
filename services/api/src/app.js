import express from 'express';
import { SERVICE_NAME } from './config/env.js';

/** Tạo Express app (tách khỏi server.js để Supertest gọi trực tiếp không cần mở cổng). */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: SERVICE_NAME });
  });

  return app;
}
