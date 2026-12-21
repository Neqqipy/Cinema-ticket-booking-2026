import { createLogger } from '@cinema/observability';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { createApp } from './app.js';
import { createNotificationClient } from './clients/notification-client.js';
import { SERVICE_NAME, loadEnv } from './config/env.js';
import { createDb } from './db/knex.js';
import { authenticate } from './http/authenticate.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createAccessTokenService } from './modules/auth/tokens.js';
import { createShowtimeService } from './modules/showtimes/showtime.service.js';
import { defaultFailClosedWriteGuard } from './modules/showtimes/showtimes.routes.js';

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
const db = createDb(env.CORE_DATABASE_URL);

const accessTokens = createAccessTokenService({
  secret: env.JWT_ACCESS_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

const authService = createAuthService({
  db,
  notificationClient: createNotificationClient({ baseUrl: env.NOTIFICATION_SERVICE_URL }),
  webAppUrl: env.WEB_APP_URL,
  accessTokens,
  bcryptRounds: env.BCRYPT_ROUNDS,
  logger,
});

const showtimeService = createShowtimeService({
  db,
  cleaningMinutes: env.SHOWTIME_CLEANING_MINUTES,
});

// Chờ middleware `authorize` và `scopeToCinema` từ Issue #25: giữ fail-closed sau xác thực JWT.
const showtimeWriteGuard = [authenticate(accessTokens), defaultFailClosedWriteGuard];

const server = createApp({
  logger,
  authService,
  refreshCookieSecure: env.REFRESH_COOKIE_SECURE,
  showtimeService,
  showtimeWriteGuard,
}).listen(env.API_PORT, (err) => {
  if (err) throw err;
  logger.info({ port: env.API_PORT, nodeEnv: env.NODE_ENV }, `đang chạy tại http://localhost:${env.API_PORT}`);
});

/** Dừng nhận request mới rồi đóng pool CSDL khi `docker compose stop` gửi SIGTERM. */
function shutdown(signal) {
  logger.info({ signal }, 'đang dừng dịch vụ');
  server.close(() => db.destroy().finally(() => process.exit(0)));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
