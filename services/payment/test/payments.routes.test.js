import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError, errorHandler } from '../src/http/errors.js';
import { escapeHtml, renderMockCheckoutHtml } from '../src/modules/payments/mock-checkout.routes.js';
import { openApiDocument } from '../src/openapi.js';
import { checkoutTokens, internalClient, serviceAuth } from './helpers.js';

const SAMPLE_ID = '11111111-1111-4111-8111-111111111111';

const samplePayment = (overrides = {}) => ({
  id: SAMPLE_ID,
  bookingCode: 'CVN-2026-0001',
  amountVnd: 190000,
  status: 'pending',
  providerRef: null,
  checkoutUrl: `/checkout/${SAMPLE_ID}`,
  paidAt: null,
  refundedAt: null,
  createdAt: '2026-12-21T10:00:00.000Z',
  updatedAt: '2026-12-21T10:00:00.000Z',
  ...overrides,
});

async function buildApp(overrides = {}) {
  const paymentService = {
    createSession: vi.fn(async (input) => samplePayment(input)),
    getById: vi.fn(async () => samplePayment()),
    list: vi.fn(async () => ({
      data: [samplePayment()],
      meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    })),
    confirm: vi.fn(async (_id, input) =>
      samplePayment({ status: input.outcome, providerRef: input.providerRef ?? 'MOCK-123456' }),
    ),
    refund: vi.fn(async () => samplePayment({ status: 'refunded', refundedAt: '2026-12-21T11:00:00.000Z' })),
    ...overrides,
  };
  const app = createApp({ paymentService, serviceAuth, checkoutTokens });
  return { app, api: await internalClient(app), paymentService };
}

describe('Payment OpenAPI 3.1 & Mock Checkout HTML', () => {
  it('openApiDocument khai báo đúng OpenAPI 3.1.0 và đủ 6 endpoint', () => {
    expect(openApiDocument.openapi).toBe('3.1.0');
    expect(Object.keys(openApiDocument.paths)).toEqual(
      expect.arrayContaining([
        '/health',
        '/api/v1/payments/sessions',
        '/api/v1/payments',
        '/api/v1/payments/{id}',
        '/api/v1/payments/{id}/confirm',
        '/api/v1/payments/{id}/refund',
      ]),
    );
  });

  it('renderMockCheckoutHtml escape ký tự HTML chống XSS và hiển thị tiền VND', () => {
    expect(escapeHtml('<script>alert("x")</script>')).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    const html = renderMockCheckoutHtml(
      samplePayment({ bookingCode: '<img src=x onerror=alert(1)>', providerRef: '<b>ref</b>' }),
    );
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;b&gt;ref&lt;/b&gt;');
    expect(html).toContain('190.000 ₫');
  });

  it('errorHandler giao lỗi cho Express khi response đã gửi header', () => {
    const err = new HttpError(409, 'PAYMENT_INVALID_STATE', 'Lỗi trạng thái');
    const res = { headersSent: true, status: vi.fn(), json: vi.fn() };
    const next = vi.fn();

    errorHandler(err, {}, res, next);
    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe('Payment routes (tầng HTTP)', () => {
  it('POST /api/v1/payments/sessions chuẩn hóa body, bỏ trường lạ, trả 201 và Cache-Control: no-store', async () => {
    const { api, paymentService } = await buildApp();
    const res = await api
      .post('/api/v1/payments/sessions')
      .send({ bookingCode: '  cvn-2026-0001 ', amountVnd: 190000, status: 'succeeded' });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(paymentService.createSession).toHaveBeenCalledWith({
      bookingCode: 'CVN-2026-0001',
      amountVnd: 190000,
    });
  });

  it('trả 422 VALIDATION_ERROR kèm requestId khi body hoặc UUID sai, không gọi service', async () => {
    const { api, paymentService } = await buildApp();

    const badBody = await api
      .post('/api/v1/payments/sessions')
      .set('x-request-id', 'trace-pay-422')
      .send({ bookingCode: 'a', amountVnd: -50 });
    expect(badBody.status).toBe(422);
    expect(badBody.body.error).toMatchObject({ code: 'VALIDATION_ERROR', requestId: 'trace-pay-422' });
    expect(paymentService.createSession).not.toHaveBeenCalled();

    const badParam = await api.get('/api/v1/payments/not-a-uuid');
    expect(badParam.status).toBe(422);
    expect(badParam.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('trả 400 INVALID_JSON khi body sai cú pháp JSON và 500 không lộ lỗi thô DB', async () => {
    const { api } = await buildApp({
      createSession: vi.fn().mockRejectedValue(new Error('relation "payment_transactions" does not exist')),
    });

    const invalidJson = await api
      .post('/api/v1/payments/sessions')
      .set('content-type', 'application/json')
      .send('{"bookingCode":');
    expect(invalidJson.status).toBe(400);
    expect(invalidJson.body.error.code).toBe('INVALID_JSON');

    const internalErr = await api
      .post('/api/v1/payments/sessions')
      .send({ bookingCode: 'CVN-2026-0001', amountVnd: 100000 });
    expect(internalErr.status).toBe(500);
    expect(internalErr.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(internalErr.body)).not.toMatch(/relation|payment_transactions|at\s/);
  });

  it('trang checkout chỉ chạy script/style đúng nonce, mỗi lần tải một nonce khác; API chặn mọi tài nguyên', async () => {
    const { app } = await buildApp();
    const url = `/checkout/${SAMPLE_ID}?token=${await checkoutTokens.sign(samplePayment())}`;
    const nonces = [];
    for (let i = 0; i < 2; i += 1) {
      const res = await request(app).get(url);
      const csp = res.headers['content-security-policy'];
      const nonce = /script-src 'nonce-([^']+)'/.exec(csp)[1];
      expect(res.text).toContain(`<script nonce="${nonce}">`);
      expect(res.text).toContain(`<style nonce="${nonce}">`);
      expect(csp).toContain("frame-ancestors 'none'");
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      nonces.push(nonce);
    }
    expect(nonces[0]).not.toBe(nonces[1]);
    const health = await request(app).get('/health');
    expect(health.headers['content-security-policy']).toContain("default-src 'none'");
    expect(health.headers['x-content-type-options']).toBe('nosniff');
  });

  it('tắt enableMockCheckout thì ẩn /checkout/:id nhưng vẫn giữ API thanh toán', async () => {
    const { paymentService } = await buildApp();
    const app = createApp({ paymentService, serviceAuth, checkoutTokens, enableMockCheckout: false });
    const api = await internalClient(app);
    expect((await request(app).get(`/checkout/${SAMPLE_ID}`)).status).toBe(404);
    expect((await api.get(`/api/v1/payments/${SAMPLE_ID}`)).status).toBe(200);
  });

  it('GET /openapi.json và GET /checkout/:id hoạt động đúng', async () => {
    const { app } = await buildApp();

    const spec = await request(app).get('/openapi.json');
    expect(spec.status).toBe(200);
    expect(spec.body.openapi).toBe('3.1.0');

    const checkout = await request(app).get(
      `/checkout/${SAMPLE_ID}?token=${await checkoutTokens.sign(samplePayment())}`,
    );
    expect(checkout.status).toBe(200);
    expect(checkout.headers['content-type']).toMatch(/text\/html/);
    expect(checkout.headers['cache-control']).toBe('no-store');
    expect(checkout.text).toContain('CVN-2026-0001');
  });
});
