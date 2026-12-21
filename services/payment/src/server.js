import { createLogger } from '@cinema/observability';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { createApp } from './app.js';
import { SERVICE_NAME, loadEnv } from './config/env.js';
import { createDb } from './db/knex.js';
import { createPaymentService } from './modules/payments/payment.service.js';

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
const db = createDb(env.PAYMENT_DATABASE_URL);
const paymentService = createPaymentService({ db, logger });

const server = createApp({ logger, paymentService }).listen(env.PAYMENT_PORT, (err) => {
  if (err) throw err;
  logger.info({ port: env.PAYMENT_PORT, nodeEnv: env.NODE_ENV }, `đang chạy tại http://localhost:${env.PAYMENT_PORT}`);
});

/** Dừng nhận request mới rồi đóng pool CSDL khi `docker compose stop` gửi SIGTERM. */
function shutdown(signal) {
  logger.info({ signal }, 'đang dừng dịch vụ');
  server.close(() => db.destroy().finally(() => process.exit(0)));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
