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

createApp().listen(env.NOTIFICATION_PORT, (err) => {
  if (err) throw err;
  console.log(`[${SERVICE_NAME}] đang chạy tại http://localhost:${env.NOTIFICATION_PORT} (${env.NODE_ENV})`);
});
