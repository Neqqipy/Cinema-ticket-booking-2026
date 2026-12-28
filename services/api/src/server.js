import { createLogger } from '@cinema/observability';
import { EnvValidationError } from '@cinema/shared-schemas/env';
import { createServiceCredentials } from '@cinema/shared-schemas/s2s';
import { createApp } from './app.js';
import { createGeminiClient } from './clients/gemini-client.js';
import { createNotificationClient } from './clients/notification-client.js';
import { createPaymentClient } from './clients/payment-client.js';
import { SERVICE_NAME, loadEnv } from './config/env.js';
import { createDb } from './db/knex.js';
import { createOriginMatcher } from './http/origins.js';
import { createAccessGuards } from './http/rbac.js';
import { createAdminUsersService } from './modules/admin-users/admin-users.service.js';
import { createAnalyticsService } from './modules/analytics/analytics.service.js';
import { createAssistantContextLoader } from './modules/assistant/assistant.context.js';
import { createAssistantService } from './modules/assistant/assistant.service.js';
import { createAuditoriumsService } from './modules/auditoriums/auditoriums.service.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createGoogleOAuthVerifier } from './modules/auth/google-oauth.js';
import { createAccessTokenService } from './modules/auth/tokens.js';
import { createBookingsService } from './modules/bookings/bookings.service.js';
import { createTicketEmailSender } from './modules/bookings/ticket-email.js';
import { createGenresService } from './modules/catalog/genres.service.js';
import { createMoviesService } from './modules/catalog/movies.service.js';
import { createCheckInService } from './modules/check-in/check-in.service.js';
import { createCinemasService } from './modules/cinemas/cinemas.service.js';
import { createConcessionsService } from './modules/pricing/concessions.service.js';
import { createPricingRulesService } from './modules/pricing/pricing-rules.service.js';
import { createSeatHoldsService } from './modules/seat-holds/seat-holds.service.js';
import { createSeatRealtimeHub } from './modules/seat-holds/seat-realtime.hub.js';
import { createShareService } from './modules/share/share.service.js';
import { createShowtimeService } from './modules/showtimes/showtime.service.js';
import { createPaymentWebhookService } from './modules/webhooks/payment-webhook.service.js';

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
const db = createDb(env.CORE_DATABASE_URL, {
  pool: { min: env.DB_POOL_MIN, max: env.DB_POOL_MAX },
  statementTimeoutMs: env.DB_STATEMENT_TIMEOUT_MS,
  ssl: env.DB_SSL,
});

const accessTokens = createAccessTokenService({
  secret: env.JWT_ACCESS_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

// Header xác thực S2S (#26) cho mọi lời gọi từ Core API sang dịch vụ nội bộ.
const serviceCredentials = createServiceCredentials({
  apiKey: env.INTERNAL_API_KEY,
  privateKey: env.SERVICE_TOKEN_ED25519_PRIVATE_KEY_BASE64,
});

const notificationClient = createNotificationClient({
  baseUrl: env.NOTIFICATION_SERVICE_URL,
  timeoutMs: env.NOTIFICATION_TIMEOUT_MS,
  credentials: serviceCredentials,
});
const paymentClient = createPaymentClient({
  baseUrl: env.PAYMENT_SERVICE_URL,
  credentials: serviceCredentials,
  timeoutMs: env.PAYMENT_TIMEOUT_MS,
});

const googleOAuthVerifier =
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? createGoogleOAuthVerifier({ clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, logger })
    : undefined;

const authService = createAuthService({
  db,
  notificationClient,
  webAppUrl: env.WEB_APP_URL,
  accessTokens,
  googleOAuthVerifier,
  bcryptRounds: env.BCRYPT_ROUNDS,
  logger,
});
const auditoriumsService = createAuditoriumsService({ db });
const cinemasService = createCinemasService({ db });
const adminUsersService = createAdminUsersService({ db });
const genresService = createGenresService({ db });
const moviesService = createMoviesService({ db });
const pricingRulesService = createPricingRulesService({ db });
const concessionsService = createConcessionsService({ db });
const showtimeService = createShowtimeService({
  db,
  cleaningMinutes: env.SHOWTIME_CLEANING_MINUTES,
});
const seatRealtimeHub = createSeatRealtimeHub({ logger });
const seatHoldsService = createSeatHoldsService({
  db,
  ttlSeconds: env.SEAT_HOLD_TTL_SECONDS,
  maxSeatsPerSession: env.SEAT_HOLD_MAX_SEATS,
  onSeatsChanged: seatRealtimeHub.handleSeatsChanged,
});
const bookingsService = createBookingsService({
  db,
  paymentClient,
  notificationClient,
  logger,
  maxSeatsPerSession: env.SEAT_HOLD_MAX_SEATS,
  qrHmacSecret: env.QR_TICKET_HMAC_SECRET,
  cancelMinMinutesBeforeShowtime: env.BOOKING_CANCEL_MIN_MINUTES_BEFORE_SHOWTIME,
  onSeatsChanged: seatRealtimeHub.handleSeatsChanged,
});
const checkInService = createCheckInService({
  db,
  qrHmacSecret: env.QR_TICKET_HMAC_SECRET,
});
const analyticsService = createAnalyticsService({ db });
const paymentWebhookService = createPaymentWebhookService({
  db,
  secret: env.PAYMENT_WEBHOOK_HMAC_SECRET,
  toleranceSeconds: env.WEBHOOK_TOLERANCE_SECONDS,
  logger,
  paymentClient,
  qrHmacSecret: env.QR_TICKET_HMAC_SECRET,
  onSeatsChanged: seatRealtimeHub.handleSeatsChanged,
  onBookingConfirmed: createTicketEmailSender({ db, notificationClient, logger }),
  onLatePaymentRefunded: async (info) => {
    if (!info.customerEmail) return;
    await notificationClient.sendLatePaymentRefundNotice({
      to: info.customerEmail,
      customerName: info.customerName,
      bookingCode: info.bookingCode,
      amountVnd: info.amountVnd,
      reason: info.reason,
      refunded: info.refunded,
    });
  },
});
const assistantService = createAssistantService({
  loadContext: createAssistantContextLoader({ db }),
  llmClient: env.GEMINI_API_KEY
    ? createGeminiClient({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, timeoutMs: env.GEMINI_TIMEOUT_MS })
    : null,
  policy: {
    seatHoldMinutes: Math.floor(env.SEAT_HOLD_TTL_SECONDS / 60),
    maxSeats: env.SEAT_HOLD_MAX_SEATS,
    cancelMinMinutes: env.BOOKING_CANCEL_MIN_MINUTES_BEFORE_SHOWTIME,
  },
  logger,
});
const shareService = createShareService({ db, moviesService });
// RBAC (#25): Admin toàn chuỗi; Manager giới hạn theo cụm rạp; Staff/Manager soát vé theo cụm rạp.
const { requireAdmin, showtimeWriteGuard, staffCheckInGuard, analyticsGuard } = createAccessGuards(accessTokens);

const server = createApp({
  logger,
  authService,
  refreshCookieSecure: env.REFRESH_COOKIE_SECURE,
  auditoriumsService,
  cinemasService,
  adminUsersService,
  genresService,
  moviesService,
  pricingRulesService,
  concessionsService,
  requireAdmin,
  showtimeService,
  showtimeWriteGuard,
  seatHoldsService,
  bookingsService,
  bookingLookupRateLimitMax: env.BOOKING_LOOKUP_RATE_LIMIT_MAX,
  bookingLookupRateLimitWindowMs: env.BOOKING_LOOKUP_RATE_LIMIT_WINDOW_MS,
  accessTokens,
  seatHoldRateLimitMax: env.SEAT_HOLD_RATE_LIMIT_MAX,
  seatHoldRateLimitWindowMs: env.SEAT_HOLD_RATE_LIMIT_WINDOW_MS,
  checkInService,
  staffCheckInGuard,
  checkInRateLimitMax: env.CHECK_IN_RATE_LIMIT_MAX,
  checkInRateLimitWindowMs: env.CHECK_IN_RATE_LIMIT_WINDOW_MS,
  analyticsService,
  analyticsGuard,
  assistantService,
  assistantRateLimitMax: env.ASSISTANT_RATE_LIMIT_MAX,
  shareService,
  webAppUrl: env.WEB_APP_URL,
  trustProxy: env.TRUST_PROXY,
  corsOrigins: env.CORS_ORIGIN,
  rateLimitMax: env.RATE_LIMIT_MAX,
  authRateLimits: {
    login: { max: env.LOGIN_RATE_LIMIT_MAX },
    register: { max: env.REGISTER_RATE_LIMIT_MAX },
  },
  paymentWebhookService,
}).listen(env.API_PORT, (err) => {
  if (err) throw err;
  logger.info({ port: env.API_PORT, nodeEnv: env.NODE_ENV }, `đang chạy tại http://localhost:${env.API_PORT}`);
});

seatRealtimeHub.attachToServer(server, {
  isAllowedOrigin: createOriginMatcher(env.CORS_ORIGIN),
});

/** Trả ghế của các đơn quá hạn thanh toán: chạy ngay khi khởi động (Render Free có thể đã ngủ) rồi lặp lại mỗi phút. */
async function expireUnpaidBookings() {
  try {
    const count = await bookingsService.expireUnpaidBookings();
    if (count > 0) logger.info({ count }, 'Đã trả ghế của các đơn quá hạn thanh toán');
  } catch (err) {
    logger.warn({ err: err?.message }, 'Lỗi chu kỳ quét đơn quá hạn thanh toán');
  }
}
void expireUnpaidBookings();
const unpaidBookingTimer = setInterval(expireUnpaidBookings, 60_000);
unpaidBookingTimer.unref();

/** Dừng nhận request mới rồi đóng pool CSDL khi `docker compose stop` gửi SIGTERM. */
function shutdown(signal) {
  logger.info({ signal }, 'đang dừng dịch vụ');
  clearInterval(unpaidBookingTimer);
  seatRealtimeHub.close();
  server.close(() => db.destroy().finally(() => process.exit(0)));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
