import { createLogger } from '@cinema/observability';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { S2S_AUDIENCES, createServiceAuthenticator } from '@cinema/shared-schemas/s2s';
import { createApp } from './app.js';
import { SERVICE_NAME, loadEnv } from './config/env.js';
import { createGmailTransport } from './mail/gmail-transport.js';
import { createMailer } from './mail/mailer.js';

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
const mailer = createMailer(
  env.MAIL_TRANSPORT === 'gmail-api'
    ? {
        from: env.MAIL_FROM,
        transport: createGmailTransport({
          clientId: env.GMAIL_CLIENT_ID,
          clientSecret: env.GMAIL_CLIENT_SECRET,
          refreshToken: env.GMAIL_REFRESH_TOKEN,
        }),
      }
    : {
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        from: env.MAIL_FROM,
      },
);
const serviceAuth = createServiceAuthenticator({
  apiKey: env.INTERNAL_API_KEY,
  publicKey: env.SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64,
  audience: S2S_AUDIENCES.NOTIFICATION,
});

// Production (Cloud) không công khai /openapi.json của dịch vụ nội bộ.
const server = createApp({ logger, mailer, serviceAuth, exposeOpenApi: env.NODE_ENV !== 'production' }).listen(
  env.NOTIFICATION_PORT,
  (err) => {
    if (err) throw err;
    logger.info(
      { port: env.NOTIFICATION_PORT, nodeEnv: env.NODE_ENV, mailTransport: env.MAIL_TRANSPORT },
      `đang chạy tại http://localhost:${env.NOTIFICATION_PORT}`,
    );
  },
);

function shutdown(signal) {
  logger.info({ signal }, 'đang dừng dịch vụ');
  server.close(() => process.exit(0));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
