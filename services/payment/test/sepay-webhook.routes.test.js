import { generateKeyPairSync } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { S2S_AUDIENCES, createServiceAuthenticator } from '@cinema/shared-schemas/s2s';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { HttpError } from '../src/http/errors.js';
import { createCheckoutTokens } from '../src/modules/payments/checkout-token.js';
import { createSepayGateway } from '../src/modules/payments/sepay-gateway.js';

const API_KEY = 'internal_api_key_for_sepay_routes_test_32bytes';
const CHECKOUT_SECRET = 'checkout_token_secret_for_sepay_routes_test_32b';
const SEPAY_API_KEY = 'sepay_webhook_api_key_for_routes_test_32bytes';
const { publicKey } = generateKeyPairSync('ed25519');
const PUBLIC_KEY_B64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

const BASE_PAYMENT = {
  id: '11111111-2222-4333-8444-555555555555',
  bookingCode: 'CVN-2026-0001',
  amountVnd: 190000,
  status: 'pending',
  providerRef: null,
  checkoutUrl: '/checkout/11111111-2222-4333-8444-555555555555',
  paidAt: null,
  refundedAt: null,
  createdAt: '2026-12-27T02:00:00.000Z',
  updatedAt: '2026-12-27T02:00:00.000Z',
};

function createTestContext({ paymentProvider = 'sepay', initialStatus = 'pending' } = {}) {
  let stored = { ...BASE_PAYMENT, status: initialStatus };
  const webhookCalls = [];

  const paymentService = {
    getById: vi.fn(async (id) => {
      if (id !== stored.id) throw new HttpError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch thanh toán');
      return { ...stored };
    }),
    handleProviderIpn: vi.fn(async ({ invoiceNumber, outcome, amountVnd, currency = 'VND', providerRef }) => {
      if (invoiceNumber !== stored.bookingCode) {
        throw new HttpError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch thanh toán');
      }
      if (currency !== 'VND') {
        throw new HttpError(422, 'PAYMENT_CURRENCY_MISMATCH', 'Đơn vị tiền tệ không hỗ trợ');
      }
      if (outcome === 'succeeded' && amountVnd !== stored.amountVnd) {
        throw new HttpError(422, 'PAYMENT_AMOUNT_MISMATCH', 'Số tiền Webhook không khớp số tiền giao dịch');
      }
      if (stored.status === outcome || stored.status === 'succeeded' || stored.status === 'refunded') {
        return { transaction: { ...stored }, idempotent: true };
      }
      stored = {
        ...stored,
        status: outcome,
        providerRef,
        paidAt: outcome === 'succeeded' ? '2026-12-27T02:05:00.000Z' : null,
      };
      webhookCalls.push({ bookingCode: stored.bookingCode, status: stored.status, providerRef });
      return { transaction: { ...stored }, idempotent: false };
    }),
  };

  const serviceAuth = createServiceAuthenticator({
    apiKey: API_KEY,
    publicKey: PUBLIC_KEY_B64,
    audience: S2S_AUDIENCES.PAYMENT,
  });
  const checkoutTokens = createCheckoutTokens({ secret: CHECKOUT_SECRET });
  const sepayGateway = createSepayGateway({
    bankCode: 'VCB',
    accountNumber: '0123499999',
    accountName: 'CINEMAVN DEMO',
    apiKey: SEPAY_API_KEY,
  });

  const app = createApp({
    paymentService,
    serviceAuth,
    checkoutTokens,
    paymentProvider,
    sepayGateway: paymentProvider === 'sepay' ? sepayGateway : undefined,
    webAppUrl: 'https://cinemavn.example.com',
  });

  return { app, checkoutTokens, paymentService, webhookCalls, getStored: () => stored };
}

describe('env validation cho PAYMENT_PROVIDER', () => {
  const baseEnv = {
    PAYMENT_PORT: '3001',
    PAYMENT_DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/cinema_payment',
    PAYMENT_WEBHOOK_HMAC_SECRET: 'a'.repeat(32),
    INTERNAL_API_KEY: 'b'.repeat(32),
    SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64: PUBLIC_KEY_B64,
    CHECKOUT_TOKEN_SECRET: 'c'.repeat(32),
    CORE_WEBHOOK_URL: 'http://localhost:3000/api/v1/webhooks/payment',
  };

  it('cho phép chạy mặc định PAYMENT_PROVIDER=mock mà không cần khóa SePay', () => {
    const env = loadEnv(baseEnv);
    expect(env.PAYMENT_PROVIDER).toBe('mock');
    expect(env.SEPAY_BANK_CODE).toBe('VCB');
  });

  it('báo lỗi khi bật PAYMENT_PROVIDER=sepay nhưng thiếu WEB_APP_URL, SEPAY_ACCOUNT_NUMBER hoặc SEPAY_API_KEY', () => {
    expect(() => loadEnv({ ...baseEnv, PAYMENT_PROVIDER: 'sepay' })).toThrow(/WEB_APP_URL/);
    expect(() =>
      loadEnv({ ...baseEnv, PAYMENT_PROVIDER: 'sepay', WEB_APP_URL: 'https://cinemavn.example.com' }),
    ).toThrow(/SEPAY_ACCOUNT_NUMBER/);
  });

  it('chấp nhận PAYMENT_PROVIDER=sepay khi đủ WEB_APP_URL, SEPAY_ACCOUNT_NUMBER và SEPAY_API_KEY', () => {
    const env = loadEnv({
      ...baseEnv,
      PAYMENT_PROVIDER: 'sepay',
      WEB_APP_URL: 'https://cinemavn.example.com',
      SEPAY_ACCOUNT_NUMBER: '0123499999',
      SEPAY_API_KEY: SEPAY_API_KEY,
    });
    expect(env.PAYMENT_PROVIDER).toBe('sepay');
    expect(env.WEB_APP_URL).toBe('https://cinemavn.example.com');
    expect(env.SEPAY_ACCOUNT_NUMBER).toBe('0123499999');
  });
});

describe('SePay VietQR checkout, return URL và Webhook routes', () => {
  it('GET /checkout/:id ở chế độ sepay hiển thị ảnh VietQR, box-sizing, xử lý 401/5xx và không lộ từ kỹ thuật', async () => {
    const { app, checkoutTokens } = createTestContext({ paymentProvider: 'sepay' });
    const token = await checkoutTokens.sign({ id: BASE_PAYMENT.id, bookingCode: BASE_PAYMENT.bookingCode });

    const res = await request(app).get(`/checkout/${BASE_PAYMENT.id}`).query({ token });

    expect(res.status).toBe(200);
    expect(res.headers['content-security-policy']).toContain('img-src https://qr.sepay.vn');
    expect(res.text).toContain('box-sizing: border-box');
    expect(res.text).toContain('https://qr.sepay.vn/img?acc=0123499999');
    expect(res.text).toContain('CVN-2026-0001');
    expect(res.text).toContain('Đã hết thời gian thanh toán');
    expect(res.text).toContain('liên hệ rạp kèm mã đặt chỗ');
    expect(res.text).not.toContain('SePay Test Mode');
    expect(res.text).not.toContain('Mã phiên');
  });

  it('GET /checkout/:id ở chế độ mock vẫn giữ nguyên giao diện thanh toán giả lập cũ', async () => {
    const { app, checkoutTokens } = createTestContext({ paymentProvider: 'mock' });
    const token = await checkoutTokens.sign({ id: BASE_PAYMENT.id, bookingCode: BASE_PAYMENT.bookingCode });

    const res = await request(app).get(`/checkout/${BASE_PAYMENT.id}`).query({ token });

    expect(res.status).toBe(200);
    expect(res.text).toContain('Cổng thanh toán giả lập CinemaVN');
    expect(res.text).not.toContain('qr.sepay.vn');
  });

  it('GET /checkout/:id/return hiển thị rõ trạng thái pending/cancel/error và KHÔNG tự đổi DB từ query', async () => {
    const { app, checkoutTokens, getStored } = createTestContext({ paymentProvider: 'sepay' });
    const token = await checkoutTokens.sign({ id: BASE_PAYMENT.id, bookingCode: BASE_PAYMENT.bookingCode });

    const pendingRes = await request(app)
      .get(`/checkout/${BASE_PAYMENT.id}/return`)
      .query({ status: 'success', token });
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.text).toContain('box-sizing: border-box');
    expect(pendingRes.text).toContain('Đang chờ xác nhận thanh toán');
    expect(getStored().status).toBe('pending');

    const cancelRes = await request(app).get(`/checkout/${BASE_PAYMENT.id}/return`).query({ status: 'cancel', token });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.text).toContain('Bạn đã hủy thanh toán');
    expect(cancelRes.text).toContain('Quay lại thanh toán');

    const errorRes = await request(app).get(`/checkout/${BASE_PAYMENT.id}/return`).query({ status: 'error', token });
    expect(errorRes.status).toBe(200);
    expect(errorRes.text).toContain('Thanh toán không thành công');
  });

  it('POST /api/v1/webhooks/sepay từ chối 401 đúng ErrorResponseSchema khi sai hoặc thiếu Authorization Apikey', async () => {
    const { app, getStored } = createTestContext({ paymentProvider: 'sepay' });
    const res = await request(app).post('/api/v1/webhooks/sepay').set('authorization', 'Apikey wrong-key').send({
      id: 1001,
      transferType: 'in',
      transferAmount: 190000,
      content: 'CVN-2026-0001',
    });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('SEPAY_SIGNATURE_INVALID');
    expect(getStored().status).toBe('pending');
  });

  it('POST /api/v1/webhooks/sepay xử lý giao dịch tiền vào, cập nhật /status và đảm bảo idempotency khi trùng lặp', async () => {
    const { app, checkoutTokens, webhookCalls, getStored } = createTestContext({ paymentProvider: 'sepay' });
    const token = await checkoutTokens.sign({ id: BASE_PAYMENT.id, bookingCode: BASE_PAYMENT.bookingCode });
    const payload = {
      id: 551122,
      gateway: 'Vietcombank',
      transferType: 'in',
      transferAmount: 190000,
      content: 'Thanh toan ve CVN-2026-0001',
      referenceCode: 'MBVCB.551122',
    };

    const first = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('authorization', `Apikey ${SEPAY_API_KEY}`)
      .send(payload);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ success: true, idempotent: false });
    expect(getStored().status).toBe('succeeded');
    expect(getStored().providerRef).toBe('SEPAY-TX-551122');
    expect(webhookCalls).toHaveLength(1);

    // Gửi lặp lại cùng Webhook lần 2 -> trả 200 idempotent, KHÔNG phát trùng webhook sang Core API
    const duplicate = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('authorization', `Apikey ${SEPAY_API_KEY}`)
      .send(payload);
    expect(duplicate.status).toBe(200);
    expect(duplicate.body).toEqual({ success: true, idempotent: true });
    expect(webhookCalls).toHaveLength(1);

    const statusRes = await request(app).get(`/checkout/${BASE_PAYMENT.id}/status`).query({ token });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body).toEqual({ data: { status: 'succeeded', providerRef: 'SEPAY-TX-551122' } });
  });

  it('POST /api/v1/webhooks/sepay từ chối 422 khi lệch số tiền và bỏ qua 200 khi transferType là out', async () => {
    const { app, getStored } = createTestContext({ paymentProvider: 'sepay' });

    const mismatch = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('authorization', `Apikey ${SEPAY_API_KEY}`)
      .send({
        id: 551123,
        transferType: 'in',
        transferAmount: 50000,
        content: 'CVN-2026-0001',
      });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.code).toBe('PAYMENT_AMOUNT_MISMATCH');
    expect(getStored().status).toBe('pending');

    const ignored = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('authorization', `Apikey ${SEPAY_API_KEY}`)
      .send({
        id: 551124,
        transferType: 'out',
        transferAmount: 190000,
        content: 'Rut tien',
      });
    expect(ignored.status).toBe(200);
    expect(ignored.body).toEqual({ success: true, ignored: true });
    expect(getStored().status).toBe('pending');
  });
});
