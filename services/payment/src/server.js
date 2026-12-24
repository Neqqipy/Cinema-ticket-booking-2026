import { createLogger } from '@cinema/observability';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { createApp } from './app.js';
import { SERVICE_NAME, loadEnv } from './config/env.js';
import { createDb } from './db/knex.js';
import { createPaymentService } from './modules/payments/payment.service.js';
import { createWebhookDispatcher } from './modules/webhooks/webhook-dispatcher.js';

let env;
try {
  env = loadEnv();
} catch (err) {
  if (err instanceof EnvValidationError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}

const logger = createLogger({ service: SERVICE_NAME, level: env.LOG_LEVEL });
const db = createDb(env.PAYMENT_DATABASE_URL, { ssl: env.DB_SSL });
const webhookDispatcher = createWebhookDispatcher({
  db,
  targetUrl: env.CORE_WEBHOOK_URL,
  secret: env.PAYMENT_WEBHOOK_HMAC_SECRET,
  timeoutMs: env.WEBHOOK_TIMEOUT_MS,
  logger,
});
const paymentService = createPaymentService({ db, logger, webhookDispatcher });

// Production (Cloud) không công khai /openapi.json của dịch vụ nội bộ.
const server = createApp({ logger, paymentService, exposeOpenApi: env.NODE_ENV !== 'production' }).listen(
  env.PAYMENT_PORT,
  (err) => {
    if (err) throw err;
    logger.info(
      { port: env.PAYMENT_PORT, nodeEnv: env.NODE_ENV },
      `đang chạy tại http://localhost:${env.PAYMENT_PORT}`,
    );
  },
);

/** Dừng nhận request mới rồi đóng pool CSDL khi `docker compose stop` gửi SIGTERM. */
function shutdown(signal) {
  logger.info({ signal }, 'đang dừng dịch vụ');
  server.close(() => db.destroy().finally(() => process.exit(0)));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
