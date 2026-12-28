import compression from 'compression';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { createLogger, requestLogger } from '@cinema/observability';
import { SERVICE_NAME } from './config/env.js';
import { errorHandler, notFoundHandler } from './http/errors.js';
import { createOriginMatcher } from './http/origins.js';
import { createRateLimiter } from './http/rate-limit.js';
import { corsForSpa, requireTrustedOrigin, securityHeaders, sharePageCsp, swaggerCsp } from './http/security.js';
import { createAdminUsersRouter } from './modules/admin-users/admin-users.routes.js';
import { createAnalyticsRouter } from './modules/analytics/analytics.routes.js';
import { createAssistantRouter } from './modules/assistant/assistant.routes.js';
import { createAuditoriumsRouter } from './modules/auditoriums/auditoriums.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createBookingsRouter } from './modules/bookings/bookings.routes.js';
import { createGenresRouter, createMoviesRouter } from './modules/catalog/catalog.routes.js';
import { createStaffCheckInRouter } from './modules/check-in/check-in.routes.js';
import { createCinemasRouter } from './modules/cinemas/cinemas.routes.js';
import { createConcessionsRouter, createPricingRulesRouter } from './modules/pricing/pricing.routes.js';
import { createHoldsRouter, createShowtimeSeatsRouter } from './modules/seat-holds/seat-holds.routes.js';
import { createShareRouter } from './modules/share/share.routes.js';
import { createShowtimesRouter } from './modules/showtimes/showtimes.routes.js';
import { createPaymentWebhookRouter } from './modules/webhooks/payment-webhook.routes.js';
import { generateOpenApiDocument } from './openapi/document.js';

/**
 * Tạo Express app (tách khỏi server.js để Supertest gọi trực tiếp không cần mở cổng).
 * `logger` mặc định ghi JSON ra stdout (im lặng khi chạy Vitest, NODE_ENV=test).
 * Nhóm route nghiệp vụ chỉ được gắn khi truyền service tương ứng (server.js dựng từ CSDL thật).
 *
 * @param {object} [options]
 * @param {import('pino').Logger} [options.logger]
 * @param {ReturnType<import('./modules/auth/auth.service.js').createAuthService>} [options.authService]
 * @param {boolean} [options.refreshCookieSecure] Cờ `Secure` của cookie refresh token (mặc định true)
 * @param {ReturnType<import('./modules/auditoriums/auditoriums.service.js').createAuditoriumsService>} [options.auditoriumsService]
 * @param {ReturnType<import('./modules/cinemas/cinemas.service.js').createCinemasService>} [options.cinemasService]
 * @param {ReturnType<import('./modules/admin-users/admin-users.service.js').createAdminUsersService>} [options.adminUsersService]
 * @param {ReturnType<import('./modules/catalog/genres.service.js').createGenresService>} [options.genresService]
 * @param {ReturnType<import('./modules/catalog/movies.service.js').createMoviesService>} [options.moviesService]
 * @param {ReturnType<import('./modules/pricing/pricing-rules.service.js').createPricingRulesService>} [options.pricingRulesService]
 * @param {ReturnType<import('./modules/pricing/concessions.service.js').createConcessionsService>} [options.concessionsService]
 * @param {import('express').RequestHandler | import('express').RequestHandler[]} [options.requireAdmin]
 * @param {ReturnType<import('./modules/showtimes/showtime.service.js').createShowtimeService>} [options.showtimeService]
 * @param {import('express').RequestHandler | import('express').RequestHandler[]} [options.showtimeWriteGuard]
 *   Middleware xác thực/phân quyền tiêm vào các write routes của `/api/v1/showtimes` (bỏ trống sẽ fail-closed 401/403).
 * @param {ReturnType<import('./modules/seat-holds/seat-holds.service.js').createSeatHoldsService>} [options.seatHoldsService]
 * @param {{ verify: (token: string) => Promise<{ userId: string, role: string, cinemaId: string | null }> }} [options.accessTokens]
 * @param {number} [options.seatHoldRateLimitMax]
 * @param {number} [options.seatHoldRateLimitWindowMs]
 * @param {number} [options.seatHoldNewSessionRateLimitMax]
 * @param {ReturnType<import('./modules/check-in/check-in.service.js').createCheckInService>} [options.checkInService]
 * @param {import('express').RequestHandler | import('express').RequestHandler[]} [options.staffCheckInGuard]
 *   Middleware xác thực/phân quyền tiêm vào `/api/v1/staff/*` (bỏ trống sẽ fail-closed 401/403).
 * @param {number} [options.checkInRateLimitMax]
 * @param {number} [options.checkInRateLimitWindowMs]
 * @param {ReturnType<import('./modules/analytics/analytics.service.js').createAnalyticsService>} [options.analyticsService]
 * @param {import('express').RequestHandler | import('express').RequestHandler[]} [options.analyticsGuard]
 *   Middleware xác thực/phân quyền tiêm vào `/api/v1/analytics/*` (bỏ trống sẽ fail-closed 401/403).
 * @param {ReturnType<import('./modules/assistant/assistant.service.js').createAssistantService>} [options.assistantService]
 * @param {number} [options.assistantRateLimitMax]
 * @param {ReturnType<import('./modules/share/share.service.js').createShareService>} [options.shareService]
 * @param {string} [options.webAppUrl]
 * @param {boolean | number} [options.trustProxy=false]
 * @param {string[]} [options.corsOrigins] Whitelist origin của SPA (từ `parseOriginList`); mặc định không cho origin nào
 * @param {number} [options.rateLimitMax=600] Số request tối đa mỗi phút của một IP trên toàn API
 * @param {Parameters<typeof createAuthRouter>[0]['rateLimits']} [options.authRateLimits]
 */
export function createApp({
  logger = createLogger({ service: SERVICE_NAME }),
  authService,
  refreshCookieSecure = true,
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
  accessTokens,
  seatHoldRateLimitMax,
  seatHoldRateLimitWindowMs,
  seatHoldNewSessionRateLimitMax,
  bookingsService,
  bookingRateLimitMax,
  bookingRateLimitWindowMs,
  bookingLookupRateLimitMax,
  bookingLookupRateLimitWindowMs,
  bookingCancelRateLimitMax,
  bookingCancelRateLimitWindowMs,
  checkInService,
  staffCheckInGuard,
  checkInRateLimitMax,
  checkInRateLimitWindowMs,
  analyticsService,
  analyticsGuard,
  assistantService,
  assistantRateLimitMax,
  shareService,
  webAppUrl = '',
  trustProxy = false,
  corsOrigins = [],
  rateLimitMax = 600,
  authRateLimits,
  paymentWebhookService,
} = {}) {
  const app = express();
  const openApiDocument = generateOpenApiDocument();
  const isAllowedOrigin = createOriginMatcher(corsOrigins);

  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.use(requestLogger({ logger }));
  app.use(securityHeaders());
  app.use(corsForSpa(isAllowedOrigin));

  // Đặt trước rate limit để health check của Render/Docker không bao giờ bị 429.
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: SERVICE_NAME });
  });

  const isWebhookPath = (pathname) => /^\/api\/v1\/webhooks(?:\/|$)/i.test(String(pathname ?? '').split('?')[0]);

  app.use(
    createRateLimiter({
      max: rateLimitMax,
      // Webhook đã xác thực bằng HMAC và đến từ một IP duy nhất (payment): chặn nhầm sẽ làm trễ xác nhận thanh toán.
      skip: (req) => isWebhookPath(req.path),
    }),
  );
  app.use(compression({ threshold: 1024 }));
  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buf) => {
        if (isWebhookPath(req.originalUrl)) {
          req.rawBody = buf;
        }
      },
    }),
  );

  app.use(
    '/api-docs',
    swaggerCsp(),
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: 'Cinema Core API — Swagger UI',
    }),
  );

  if (authService) {
    app.use(
      '/api/v1/auth',
      createAuthRouter({
        authService,
        refreshCookieSecure,
        trustedOrigin: requireTrustedOrigin(isAllowedOrigin),
        rateLimits: authRateLimits,
      }),
    );
  }
  if (auditoriumsService) {
    app.use('/api/v1/auditoriums', createAuditoriumsRouter({ auditoriumsService, requireAdmin }));
  }
  if (cinemasService) {
    app.use('/api/v1/cinemas', createCinemasRouter({ cinemasService, requireAdmin }));
  }
  if (adminUsersService) {
    app.use('/api/v1/admin/users', createAdminUsersRouter({ adminUsersService, requireAdmin }));
  }
  if (genresService) {
    app.use('/api/v1/genres', createGenresRouter({ genresService, requireAdmin }));
  }
  if (moviesService) {
    app.use('/api/v1/movies', createMoviesRouter({ moviesService, requireAdmin }));
  }
  if (pricingRulesService) {
    app.use('/api/v1/pricing-rules', createPricingRulesRouter({ pricingRulesService, requireAdmin }));
  }
  if (concessionsService) {
    app.use('/api/v1/concessions', createConcessionsRouter({ concessionsService, requireAdmin }));
  }
  if (seatHoldsService) {
    app.use('/api/v1/showtimes', createShowtimeSeatsRouter({ seatHoldsService }));
    app.use(
      '/api/v1/holds',
      createHoldsRouter({
        seatHoldsService,
        accessTokens,
        rateLimitMax: seatHoldRateLimitMax,
        rateLimitWindowMs: seatHoldRateLimitWindowMs,
        newSessionRateLimitMax: seatHoldNewSessionRateLimitMax,
      }),
    );
  }
  if (bookingsService) {
    app.use(
      '/api/v1/bookings',
      createBookingsRouter({
        bookingsService,
        accessTokens,
        rateLimitMax: bookingRateLimitMax,
        rateLimitWindowMs: bookingRateLimitWindowMs,
        lookupRateLimitMax: bookingLookupRateLimitMax,
        lookupRateLimitWindowMs: bookingLookupRateLimitWindowMs,
        cancelRateLimitMax: bookingCancelRateLimitMax,
        cancelRateLimitWindowMs: bookingCancelRateLimitWindowMs,
      }),
    );
  }
  if (showtimeService) {
    app.use(
      '/api/v1/showtimes',
      createShowtimesRouter({ showtimeService, writeGuard: showtimeWriteGuard, accessTokens }),
    );
  }
  if (checkInService) {
    app.use(
      '/api/v1/staff',
      createStaffCheckInRouter({
        checkInService,
        guard: staffCheckInGuard,
        rateLimitMax: checkInRateLimitMax,
        rateLimitWindowMs: checkInRateLimitWindowMs,
      }),
    );
  }
  if (analyticsService) {
    app.use('/api/v1/analytics', createAnalyticsRouter({ analyticsService, guard: analyticsGuard }));
  }
  if (assistantService) {
    app.use('/api/v1/assistant', createAssistantRouter({ assistantService, rateLimitMax: assistantRateLimitMax }));
  }
  if (paymentWebhookService) {
    app.use('/api/v1/webhooks', createPaymentWebhookRouter({ paymentWebhookService }));
  }
  if (shareService) {
    app.use('/share', sharePageCsp(), createShareRouter({ shareService, webAppUrl }));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
