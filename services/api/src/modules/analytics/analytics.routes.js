import { Router } from 'express';
import {
  analyticsCinemasQuerySchema,
  analyticsMoviesQuerySchema,
  analyticsOverviewQuerySchema,
  analyticsRevenueQuerySchema,
} from '@cinema/shared-schemas/analytics';
import { HttpError } from '../../http/errors.js';
import { validateQuery } from '../../http/validate.js';

/**
 * Guard mặc định fail-closed khi chưa tiêm middleware RBAC (`analyticsGuard`).
 */
export function defaultFailClosedAnalyticsGuard(req, res, next) {
  if (!req.auth) {
    res.set('WWW-Authenticate', 'Bearer');
    return next(new HttpError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập để tiếp tục'));
  }
  return next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
}

function normalizeGuard(guard) {
  if (typeof guard === 'function') return [guard];
  if (Array.isArray(guard) && guard.length > 0 && guard.every((fn) => typeof fn === 'function')) {
    return guard;
  }
  return [defaultFailClosedAnalyticsGuard];
}

/**
 * Router `/api/v1/analytics` cung cấp số liệu thống kê doanh thu, số vé bán và tỉ lệ lấp đầy ghế.
 * Chỉ cho phép `admin` (toàn chuỗi) và `manager` (giới hạn theo cụm rạp qua `scopeToCinema`).
 *
 * @param {object} deps
 * @param {ReturnType<import('./analytics.service.js').createAnalyticsService>} deps.analyticsService
 * @param {import('express').RequestHandler | import('express').RequestHandler[]} [deps.guard]
 */
export function createAnalyticsRouter({ analyticsService, guard }) {
  const router = Router();
  const guards = normalizeGuard(guard);

  router.use(...guards);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/overview', validateQuery(analyticsOverviewQuerySchema), async (req, res) => {
    const result = await analyticsService.getOverview(req.validatedQuery, {
      scopedCinemaId: req.scopedCinemaId,
    });
    res.json(result);
  });

  router.get('/revenue', validateQuery(analyticsRevenueQuerySchema), async (req, res) => {
    const result = await analyticsService.getRevenueSeries(req.validatedQuery, {
      scopedCinemaId: req.scopedCinemaId,
    });
    res.json(result);
  });

  router.get('/movies', validateQuery(analyticsMoviesQuerySchema), async (req, res) => {
    const result = await analyticsService.getByMovie(req.validatedQuery, {
      scopedCinemaId: req.scopedCinemaId,
    });
    res.json(result);
  });

  router.get('/cinemas', validateQuery(analyticsCinemasQuerySchema), async (req, res) => {
    const result = await analyticsService.getByCinema(req.validatedQuery, {
      scopedCinemaId: req.scopedCinemaId,
    });
    res.json(result);
  });

  return router;
}
