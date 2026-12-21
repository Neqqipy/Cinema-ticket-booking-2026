import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  ConcessionListResponseSchema,
  ConcessionSingleResponseSchema,
  ErrorResponseSchema,
  PricingRuleListResponseSchema,
  PricingRuleSingleResponseSchema,
} from '@cinema/shared-schemas';
import { createApp } from '../src/app.js';
import { authenticate } from '../src/http/authenticate.js';
import { HttpError } from '../src/http/errors.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { createAdminGuard } from '../src/modules/pricing/pricing.http.js';

const RULE_ID = '66666666-6666-4666-8666-666666666601';
const CONCESSION_ID = '77777777-7777-4777-8777-777777777701';

const sampleRule = {
  id: RULE_ID,
  name: '2D · STANDARD · Ngày thường · Tối',
  format: '2D',
  seatType: 'standard',
  dayType: 'weekday',
  timeSlot: 'evening',
  startTime: '17:00:00',
  endTime: '22:00:00',
  priceVnd: 100000,
  priority: 0,
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const sampleConcession = {
  id: CONCESSION_ID,
  code: 'COMBO_SOLO',
  name: 'Combo Solo (1 Bắp Lớn + 1 Nước Lớn)',
  description: '1 hộp bắp rang bơ cỡ lớn và 1 ly nước ngọt 22oz.',
  priceVnd: 89000,
  imageUrl: '/images/concessions/combo-solo.jpg',
  isAvailable: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

function makeAdminPassMiddleware() {
  return (req, _res, next) => {
    req.auth = { userId: 'admin-1', role: 'admin', cinemaId: null };
    next();
  };
}

function makeStubServices() {
  return {
    pricingRulesService: {
      list: vi.fn(async () => ({
        data: [sampleRule],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })),
      getById: vi.fn(async () => sampleRule),
      create: vi.fn(async (payload) => ({ ...sampleRule, ...payload })),
      update: vi.fn(async (_id, payload) => ({ ...sampleRule, ...payload })),
      remove: vi.fn(async () => undefined),
    },
    concessionsService: {
      list: vi.fn(async () => ({
        data: [sampleConcession],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      })),
      getById: vi.fn(async () => sampleConcession),
      create: vi.fn(async (payload) => ({ ...sampleConcession, ...payload })),
      update: vi.fn(async (_id, payload) => ({ ...sampleConcession, ...payload })),
      remove: vi.fn(async () => undefined),
    },
  };
}

describe('HTTP /api/v1/pricing-rules & /api/v1/concessions (Supertest)', () => {
  it('chặn fail-closed 401/403 trên route ghi khi chưa tiêm middleware hoặc không có quyền admin', async () => {
    const services = makeStubServices();
    const appNoGuard = createApp(services);

    const resPostRule = await request(appNoGuard).post('/api/v1/pricing-rules').send({
      name: '2D Tối',
      format: '2D',
      seatType: 'standard',
      dayType: 'weekday',
      timeSlot: 'evening',
      startTime: '17:00',
      endTime: '22:00',
      priceVnd: 100000,
    });
    expect(resPostRule.status).toBe(401);
    expect(ErrorResponseSchema.safeParse(resPostRule.body).success).toBe(true);

    const resPostConcession = await request(appNoGuard).post('/api/v1/concessions').send({
      code: 'COMBO_TEST',
      name: 'Combo Test',
      priceVnd: 99000,
    });
    expect(resPostConcession.status).toBe(401);

    const appCustomer = createApp({
      ...services,
      requireAdmin: (_req, _res, next) => next(new HttpError(403, 'FORBIDDEN', 'Chỉ quản trị viên mới có quyền')),
    });
    const resForbidden = await request(appCustomer).delete(`/api/v1/concessions/${CONCESSION_ID}`);
    expect(resForbidden.status).toBe(403);
    expect(resForbidden.body.error.code).toBe('FORBIDDEN');
  });

  it('GET /api/v1/pricing-rules và GET /api/v1/concessions công khai, trả về đúng schema OpenAPI', async () => {
    const services = makeStubServices();
    const app = createApp(services);

    const resRules = await request(app).get(
      '/api/v1/pricing-rules?format=2D&seatType=standard&dayType=weekday&isActive=true&sort=-priceVnd',
    );
    expect(resRules.status).toBe(200);
    expect(PricingRuleListResponseSchema.safeParse(resRules.body).success).toBe(true);
    expect(services.pricingRulesService.list).toHaveBeenCalledWith(
      expect.objectContaining({
        format: '2D',
        seatType: 'standard',
        dayType: 'weekday',
        isActive: true,
        sort: '-priceVnd',
      }),
    );

    const resRuleById = await request(app).get(`/api/v1/pricing-rules/${RULE_ID}`);
    expect(resRuleById.status).toBe(200);
    expect(PricingRuleSingleResponseSchema.safeParse(resRuleById.body).success).toBe(true);

    const resConcessions = await request(app).get('/api/v1/concessions?q=Solo&isAvailable=true&sort=priceVnd');
    expect(resConcessions.status).toBe(200);
    expect(ConcessionListResponseSchema.safeParse(resConcessions.body).success).toBe(true);
    expect(services.concessionsService.list).toHaveBeenCalledWith(
      expect.objectContaining({
        q: 'Solo',
        isAvailable: true,
        sort: 'priceVnd',
      }),
    );

    const resConcessionById = await request(app).get(`/api/v1/concessions/${CONCESSION_ID}`);
    expect(resConcessionById.status).toBe(200);
    expect(ConcessionSingleResponseSchema.safeParse(resConcessionById.body).success).toBe(true);
  });

  it('từ chối pageSize > 100, sort ngoài whitelist và UUID không hợp lệ với 422', async () => {
    const services = makeStubServices();
    const app = createApp(services);

    const resPageSize = await request(app).get('/api/v1/pricing-rules?pageSize=101');
    expect(resPageSize.status).toBe(422);
    expect(resPageSize.body.error.code).toBe('VALIDATION_ERROR');

    const resSort = await request(app).get('/api/v1/concessions?sort=password_hash');
    expect(resSort.status).toBe(422);

    const resBadId = await request(app).get('/api/v1/pricing-rules/not-a-uuid');
    expect(resBadId.status).toBe(422);
  });

  it('POST /api/v1/pricing-rules chấp nhận endTime = 24:00:00 (provisional FB-006/FB-009) và từ chối startTime >= endTime', async () => {
    const services = makeStubServices();
    const app = createApp({ ...services, requireAdmin: makeAdminPassMiddleware() });

    const resLate = await request(app).post('/api/v1/pricing-rules').send({
      name: '2D · STANDARD · Đêm muộn',
      format: '2D',
      seatType: 'standard',
      dayType: 'weekday',
      timeSlot: 'late_night',
      startTime: '22:00',
      endTime: '24:00:00',
      priceVnd: 85000,
    });
    expect(resLate.status).toBe(201);
    expect(services.pricingRulesService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        startTime: '22:00:00',
        endTime: '24:00:00',
        priority: 0,
        isActive: true,
      }),
    );

    const resInvalidRange = await request(app).post('/api/v1/pricing-rules').send({
      name: 'Khung giờ lỗi',
      format: '2D',
      seatType: 'standard',
      dayType: 'weekday',
      timeSlot: 'invalid_slot',
      startTime: '22:00:00',
      endTime: '22:00:00',
      priceVnd: 85000,
    });
    expect(resInvalidRange.status).toBe(422);
  });

  it('PATCH từ chối body rỗng {} với 422 và không tự chèn default khi sửa 1 trường', async () => {
    const services = makeStubServices();
    const app = createApp({ ...services, requireAdmin: makeAdminPassMiddleware() });

    const resEmptyRule = await request(app).patch(`/api/v1/pricing-rules/${RULE_ID}`).send({});
    expect(resEmptyRule.status).toBe(422);

    const resPatchRule = await request(app).patch(`/api/v1/pricing-rules/${RULE_ID}`).send({ priceVnd: 115000 });
    expect(resPatchRule.status).toBe(200);
    expect(services.pricingRulesService.update).toHaveBeenCalledWith(RULE_ID, { priceVnd: 115000 });

    const resEmptyConcession = await request(app).patch(`/api/v1/concessions/${CONCESSION_ID}`).send({});
    expect(resEmptyConcession.status).toBe(422);

    const resPatchConcession = await request(app)
      .patch(`/api/v1/concessions/${CONCESSION_ID}`)
      .send({ name: 'Combo Solo Mới' });
    expect(resPatchConcession.status).toBe(200);
    expect(services.concessionsService.update).toHaveBeenCalledWith(CONCESSION_ID, { name: 'Combo Solo Mới' });
  });

  it('trả đúng HTTP 409 khi service báo PRICING_RULE_OVERLAP, CONCESSION_CODE_CONFLICT, CONCESSION_IN_USE và 204 khi DELETE', async () => {
    const services = makeStubServices();
    services.pricingRulesService.create.mockRejectedValueOnce(
      new HttpError(409, 'PRICING_RULE_OVERLAP', 'Khung giờ chồng lấp'),
    );
    services.concessionsService.create.mockRejectedValueOnce(
      new HttpError(409, 'CONCESSION_CODE_CONFLICT', 'Mã combo đã tồn tại'),
    );
    services.concessionsService.remove.mockRejectedValueOnce(
      new HttpError(409, 'CONCESSION_IN_USE', 'Combo đang được tham chiếu'),
    );

    const app = createApp({ ...services, requireAdmin: makeAdminPassMiddleware() });

    const resOverlap = await request(app).post('/api/v1/pricing-rules').send({
      name: 'Trùng giờ',
      format: '2D',
      seatType: 'standard',
      dayType: 'weekday',
      timeSlot: 'prime',
      startTime: '18:00:00',
      endTime: '20:00:00',
      priceVnd: 105000,
    });
    expect(resOverlap.status).toBe(409);
    expect(resOverlap.body.error.code).toBe('PRICING_RULE_OVERLAP');

    const resDupCode = await request(app).post('/api/v1/concessions').send({
      code: 'COMBO_SOLO',
      name: 'Trùng mã',
      priceVnd: 89000,
    });
    expect(resDupCode.status).toBe(409);
    expect(resDupCode.body.error.code).toBe('CONCESSION_CODE_CONFLICT');

    const resInUse = await request(app).delete(`/api/v1/concessions/${CONCESSION_ID}`);
    expect(resInUse.status).toBe(409);
    expect(resInUse.body.error.code).toBe('CONCESSION_IN_USE');

    const resDeleteRule = await request(app).delete(`/api/v1/pricing-rules/${RULE_ID}`);
    expect(resDeleteRule.status).toBe(204);
  });

  it('SEC-04: chặn imageUrl độc hại (javascript:/data://) với 422 và chuyển chuỗi rỗng "" thành null', async () => {
    const services = makeStubServices();
    const app = createApp({ ...services, requireAdmin: makeAdminPassMiddleware() });

    for (const badUrl of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', '//evil.com/x.jpg']) {
      const resCreate = await request(app).post('/api/v1/concessions').send({
        code: 'COMBO_XSS',
        name: 'Combo XSS',
        priceVnd: 50000,
        imageUrl: badUrl,
      });
      expect(resCreate.status).toBe(422);

      const resPatch = await request(app).patch(`/api/v1/concessions/${CONCESSION_ID}`).send({
        imageUrl: badUrl,
      });
      expect(resPatch.status).toBe(422);
    }

    const resEmptyImg = await request(app).post('/api/v1/concessions').send({
      code: 'COMBO_EMPTY_IMG',
      name: 'Combo Không Ảnh',
      priceVnd: 50000,
      imageUrl: '   ',
    });
    expect(resEmptyImg.status).toBe(201);
    expect(services.concessionsService.create).toHaveBeenLastCalledWith(expect.objectContaining({ imageUrl: null }));

    const resValidHttp = await request(app).patch(`/api/v1/concessions/${CONCESSION_ID}`).send({
      imageUrl: 'https://cdn.cinemavn.vn/combos/solo.jpg',
    });
    expect(resValidHttp.status).toBe(200);
  });

  it('xác thực JWT thật qua authenticate(accessTokens) + createAdminGuard() cho 6 endpoint Admin (401/403/201/200/204)', async () => {
    const accessTokens = createAccessTokenService({
      secret: 'test-jwt-secret-key-for-pricing-pr76-min-32-bytes',
      issuer: 'cinema-api-test',
      audience: 'cinema-web-test',
    });
    const services = makeStubServices();
    const app = createApp({
      ...services,
      requireAdmin: [authenticate(accessTokens), createAdminGuard()],
    });

    const customerToken = await accessTokens.sign({
      id: '88888888-8888-4888-8888-888888888801',
      role: 'customer',
      cinema_id: null,
    });
    const adminToken = await accessTokens.sign({
      id: '88888888-8888-4888-8888-888888888802',
      role: 'admin',
      cinema_id: null,
    });

    const pubRules = await request(app).get('/api/v1/pricing-rules');
    expect(pubRules.status).toBe(200);

    const noToken = await request(app).post('/api/v1/concessions').send({
      code: 'COMBO_JWT',
      name: 'Combo JWT',
      priceVnd: 60000,
    });
    expect(noToken.status).toBe(401);
    expect(noToken.body.error.code).toBe('AUTH_REQUIRED');
    expect(noToken.headers['www-authenticate']).toContain('Bearer');

    const forbidden = await request(app)
      .post('/api/v1/concessions')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        code: 'COMBO_JWT',
        name: 'Combo JWT',
        priceVnd: 60000,
      });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const okCreate = await request(app).post('/api/v1/concessions').set('Authorization', `Bearer ${adminToken}`).send({
      code: 'COMBO_JWT',
      name: 'Combo JWT',
      priceVnd: 60000,
    });
    expect(okCreate.status).toBe(201);

    const okPatch = await request(app)
      .patch(`/api/v1/pricing-rules/${RULE_ID}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priceVnd: 110000 });
    expect(okPatch.status).toBe(200);

    const okDelete = await request(app)
      .delete(`/api/v1/concessions/${CONCESSION_ID}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(okDelete.status).toBe(204);
  });
});
