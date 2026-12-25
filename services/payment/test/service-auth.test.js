import { S2S_AUDIENCES, S2S_SCOPES } from '@cinema/shared-schemas/s2s';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { CHECKOUT_TOKEN_TTL_SECONDS, createCheckoutTokens } from '../src/modules/payments/checkout-token.js';
import { checkoutTokens, credentials, internalClient, serviceAuth } from './helpers.js';

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const payment = { id: ID, bookingCode: 'CVN-2026-0001', amountVnd: 190000, status: 'pending' };
const dto = (overrides) => ({ ...payment, checkoutUrl: `/checkout/${ID}`, ...overrides });

let paymentService;
let app;

beforeEach(() => {
  paymentService = {
    createSession: vi.fn(async () => dto()),
    getById: vi.fn(async (id) => dto({ id })),
    list: vi.fn(async () => ({ data: [], meta: {} })),
    confirm: vi.fn(async (_id, { outcome }) => dto({ status: outcome, providerRef: 'MOCK-1' })),
    refund: vi.fn(async () => dto({ status: 'refunded' })),
  };
  app = createApp({ paymentService, serviceAuth, checkoutTokens });
});

const expectNoServiceCall = () => {
  for (const fn of Object.values(paymentService)) expect(fn).not.toHaveBeenCalled();
};

const ENDPOINTS = [
  ['get', '/api/v1/payments', S2S_SCOPES.PAYMENT_READ],
  ['get', `/api/v1/payments/${ID}`, S2S_SCOPES.PAYMENT_READ],
  ['post', '/api/v1/payments/sessions', S2S_SCOPES.PAYMENT_WRITE, { bookingCode: 'CVN-2026-0001', amountVnd: 1 }],
  ['post', `/api/v1/payments/${ID}/confirm`, S2S_SCOPES.PAYMENT_WRITE, { outcome: 'succeeded' }],
  ['post', `/api/v1/payments/${ID}/refund`, S2S_SCOPES.PAYMENT_REFUND, {}],
];

describe('Xác thực S2S trên /api/v1/payments', () => {
  it.each(ENDPOINTS)('%s %s: chỉ nhận đúng API key, aud và scope %s', async (method, path, scope, body) => {
    const call = (client) => client[method](path).send(body);
    const headers = await credentials.headers({ audience: S2S_AUDIENCES.PAYMENT, scope });
    const otherScope = Object.values(S2S_SCOPES).find((s) => s !== scope);

    const rejected = [
      [await call(request(app)), 'API_KEY_INVALID'],
      [await call(request(app)).set({ ...headers, 'x-api-key': 'sai-khoa' }), 'API_KEY_INVALID'],
      [await call(request(app)).set('x-api-key', headers['x-api-key']), 'SERVICE_TOKEN_MISSING'],
      [await call(await internalClient(app, { scope, audience: 'cinema-notification' })), 'SERVICE_TOKEN_INVALID'],
      [await call(await internalClient(app, { scope: otherScope })), 'SERVICE_TOKEN_SCOPE_INVALID'],
    ];
    for (const [res, code] of rejected) {
      expect([res.status, res.body.error.code]).toEqual([401, code]);
      expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
    }
    expectNoServiceCall();

    const accepted = await call(request(app)).set(headers);
    expect(accepted.ok).toBe(true);
  });

  it('createApp từ chối khởi động khi có paymentService mà thiếu cấu hình xác thực', () => {
    expect(() => createApp({ paymentService })).toThrow(/serviceAuth/);
    expect(() => createApp({ paymentService, serviceAuth })).toThrow(/checkoutTokens/);
  });
});

describe('Checkout token cho /checkout/:id', () => {
  const page = (token, id = ID) => `/checkout/${id}?token=${token}`;

  it('checkoutUrl trả cho Core API mở được trang; khách xác nhận được mà không cần khóa nội bộ', async () => {
    const api = await internalClient(app);
    const created = await api.post('/api/v1/payments/sessions').send({ bookingCode: 'CVN-2026-0001', amountVnd: 1 });
    const { checkoutUrl } = created.body.data;

    const html = await request(app).get(checkoutUrl);
    expect(html.status).toBe(200);
    expect(html.headers).toMatchObject({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
    expect(html.text).toContain(`'/checkout/${ID}/confirm' + location.search`);

    const res = await request(app)
      .post(checkoutUrl.replace('?', '/confirm?'))
      .send({ outcome: 'succeeded', providerRef: 'TU-DAT' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: 'succeeded' } });
    expect(paymentService.confirm).toHaveBeenCalledWith(ID, { outcome: 'succeeded' });
  });

  it('không gắn token vào phiên đã kết thúc', async () => {
    paymentService.getById.mockResolvedValue(dto({ status: 'succeeded' }));
    const res = await (await internalClient(app)).get(`/api/v1/payments/${ID}`);
    expect(res.body.data.checkoutUrl).toBe(`/checkout/${ID}`);
  });

  it('trả 401 khi thiếu token, token của giao dịch khác, sai khóa hoặc hết hạn', async () => {
    const issuedLongAgo = () => new Date(Date.now() - (CHECKOUT_TOKEN_TTL_SECONDS + 1) * 1000);
    const secret = 'test-checkout-token-secret-at-least-32-bytes';
    const badUrls = [
      `/checkout/${ID}`,
      page('rac'),
      `${page('a')}&token=b`,
      page(await checkoutTokens.sign(payment), OTHER_ID),
      page(await createCheckoutTokens({ secret: 'x'.repeat(32) }).sign(payment)),
      page(await createCheckoutTokens({ secret, now: issuedLongAgo }).sign(payment)),
    ];
    for (const url of badUrls) {
      const get = await request(app).get(url);
      const confirm = await request(app)
        .post(url.replace(/(\/checkout\/[^?]+)/, '$1/confirm'))
        .send({ outcome: 'succeeded' });
      for (const res of [get, confirm]) {
        expect([res.status, res.body.error.code]).toEqual([401, 'CHECKOUT_TOKEN_INVALID']);
      }
    }
    expectNoServiceCall();
  });

  it('trả 401 khi bookingCode trong token không khớp giao dịch', async () => {
    const token = await checkoutTokens.sign({ ...payment, bookingCode: 'CVN-2026-9999' });
    expect((await request(app).get(page(token))).status).toBe(401);
  });

  it('từ chối khóa ký ngắn hơn 32 byte', () => {
    expect(() => createCheckoutTokens({ secret: 'ngan' })).toThrow(/32 byte/);
  });
});
