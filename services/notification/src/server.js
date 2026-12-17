import { createLogger } from '@cinema/observability';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { createApp } from './app.js';
import { SERVICE_NAME, loadEnv } from './config/env.js';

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

createApp({ logger }).listen(env.NOTIFICATION_PORT, (err) => {
  if (err) throw err;
  logger.info(
    { port: env.NOTIFICATION_PORT, nodeEnv: env.NODE_ENV },
    `đang chạy tại http://localhost:${env.NOTIFICATION_PORT}`,
  );
});
