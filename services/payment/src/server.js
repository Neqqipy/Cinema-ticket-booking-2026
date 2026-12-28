import { createLogger } from '@cinema/observability';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { S2S_AUDIENCES, createServiceAuthenticator } from '@cinema/shared-schemas/s2s';
import { createApp } from './app.js';
import { SERVICE_NAME, loadEnv } from './config/env.js';
import { createDb } from './db/knex.js';
import { createCheckoutTokens } from './modules/payments/checkout-token.js';
import { createPaymentService } from './modules/payments/payment.service.js';
import { createSepayGateway } from './modules/payments/sepay-gateway.js';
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
const serviceAuth = createServiceAuthenticator({
  apiKey: env.INTERNAL_API_KEY,
  publicKey: env.SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64,
  audience: S2S_AUDIENCES.PAYMENT,
});
const checkoutTokens = createCheckoutTokens({ secret: env.CHECKOUT_TOKEN_SECRET });
const sepayGateway =
  env.PAYMENT_PROVIDER === 'sepay'
    ? createSepayGateway({
        bankCode: env.SEPAY_BANK_CODE,
        accountNumber: env.SEPAY_ACCOUNT_NUMBER,
        accountName: env.SEPAY_ACCOUNT_NAME,
        apiKey: env.SEPAY_API_KEY,
      })
    : undefined;

// Production (Cloud) không công khai /openapi.json và mặc định tắt mock-checkout trừ khi bật rõ ENABLE_MOCK_CHECKOUT=true.
const enableMockCheckout = env.ENABLE_MOCK_CHECKOUT ?? env.NODE_ENV !== 'production';
const server = createApp({
  logger,
  paymentService,
  serviceAuth,
  checkoutTokens,
  checkDatabase: () => db.raw('SELECT 1'),
  exposeOpenApi: env.NODE_ENV !== 'production',
  enableMockCheckout,
  paymentProvider: env.PAYMENT_PROVIDER,
  sepayGateway,
  webAppUrl: env.WEB_APP_URL || 'http://localhost:5173',
}).listen(env.PAYMENT_PORT, (err) => {
  if (err) throw err;
  logger.info(
    { port: env.PAYMENT_PORT, nodeEnv: env.NODE_ENV, paymentProvider: env.PAYMENT_PROVIDER, enableMockCheckout },
    `đang chạy tại http://localhost:${env.PAYMENT_PORT}`,
  );
});

const outboxRetryTimer = setInterval(() => {
  webhookDispatcher.retryFailedDeliveries?.().catch((err) => {
    logger.warn({ err: err?.message }, 'Lỗi chu kỳ quét gửi lại webhook thanh toán');
  });
}, 30_000);
outboxRetryTimer.unref();

/** Dừng nhận request mới rồi đóng pool CSDL khi `docker compose stop` gửi SIGTERM. */
function shutdown(signal) {
  logger.info({ signal }, 'đang dừng dịch vụ');
  clearInterval(outboxRetryTimer);
  server.close(() => db.destroy().finally(() => process.exit(0)));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
