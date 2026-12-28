import { generateKeyPairSync } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { S2S_AUDIENCES, createServiceAuthenticator } from '@cinema/shared-schemas/s2s';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createCheckoutTokens } from '../src/modules/payments/checkout-token.js';
import { createPaymentService } from '../src/modules/payments/payment.service.js';
import { createSepayGateway } from '../src/modules/payments/sepay-gateway.js';
import { createWebhookDispatcher } from '../src/modules/webhooks/webhook-dispatcher.js';

const DB_URL = process.env.TEST_PAYMENT_DATABASE_URL;
const API_KEY = 'internal_api_key_for_sepay_pg_integration_32b';
const CHECKOUT_SECRET = 'checkout_token_secret_for_sepay_pg_test_32bytes';
const WEBHOOK_SECRET = 'payment_webhook_hmac_secret_for_sepay_pg_32byte';
const SEPAY_API_KEY = 'sepay_api_key_for_pg_integration_test_32bytes';
const { publicKey } = generateKeyPairSync('ed25519');
const PUBLIC_KEY_B64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

describe.skipIf(!DB_URL)('SePay Webhook Retry & Reconciliation (PostgreSQL 17 - #121)', () => {
  let db;

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { max: 6 } });
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
  });

  beforeEach(async () => {
    await db('webhook_deliveries').del();
    await db('payment_transactions').del();
  });

  afterAll(async () => {
    await db?.destroy();
  });

  function buildPaymentApp({ fetchImpl, logger }) {
    const webhookDispatcher = createWebhookDispatcher({
      db,
      targetUrl: 'http://core.test/api/v1/webhooks/payment',
      secret: WEBHOOK_SECRET,
      maxAttempts: 1,
      retryDelayMs: 0,
      fetchImpl,
      logger,
    });
    const paymentService = createPaymentService({ db, logger, webhookDispatcher });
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
      logger,
      paymentService,
      serviceAuth,
      checkoutTokens,
      paymentProvider: 'sepay',
      sepayGateway,
      webAppUrl: 'https://cinemavn.example.com',
    });

    return { app, paymentService };
  }

  it('trả 503 khi Core API lỗi tạm thời, và khi SePay gửi lại cùng id thì gửi tiếp với đúng event_id cũ', async () => {
    const receivedEventIds = [];
    let coreAvailable = false;
    const fetchImpl = vi.fn(async (_url, init) => {
      receivedEventIds.push(init.headers['x-webhook-event-id']);
      if (!coreAvailable) {
        return new Response('Service Unavailable', { status: 503 });
      }
      return new Response(JSON.stringify({ data: { processed: true } }), { status: 200 });
    });

    const { app, paymentService } = buildPaymentApp({ fetchImpl });
    await paymentService.createSession({ bookingCode: 'CVN-2345ABCD', amountVnd: 95000 });

    const webhookBody = {
      id: 777001,
      gateway: 'Vietcombank',
      transferType: 'in',
      transferAmount: 95000,
      content: 'CVN2345ABCD',
      referenceCode: 'MBVCB.777001',
    };

    // Lần 1: Core API đang 503 -> Payment trả 503 để SePay retry
    const first = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('authorization', `Apikey ${SEPAY_API_KEY}`)
      .send(webhookBody);
    expect(first.status).toBe(503);
    expect(first.body.error.code).toBe('CORE_WEBHOOK_DELIVERY_FAILED');

    const deliveryAfterFail = await db('webhook_deliveries').first();
    expect(deliveryAfterFail.delivered_at).toBeNull();

    // Lần 2: Core API hoạt động lại -> SePay retry cùng id -> gửi tiếp với ĐÚNG event_id cũ và trả 200
    coreAvailable = true;
    const retry = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('authorization', `Apikey ${SEPAY_API_KEY}`)
      .send(webhookBody);
    expect(retry.status).toBe(200);
    expect(retry.body).toEqual({ success: true, idempotent: true });

    expect(receivedEventIds).toHaveLength(2);
    expect(receivedEventIds[0]).toBe(receivedEventIds[1]);

    const deliveryAfterRetry = await db('webhook_deliveries').first();
    expect(deliveryAfterRetry.delivered_at).not.toBeNull();
  });

  it('phân biệt gửi lặp cùng id với chuyển tiền lần 2 khác id và cho phép 2 đơn khác nhau trùng referenceCode', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ data: { processed: true } }), { status: 200 }));
    const { app, paymentService } = buildPaymentApp({ fetchImpl });

    await paymentService.createSession({ bookingCode: 'CVN-EFGH2345', amountVnd: 95000 });
    await paymentService.createSession({ bookingCode: 'CVN-EFGJ2345', amountVnd: 95000 });

    // Đơn 1 thành công với id 888001
    const res1 = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('authorization', `Apikey ${SEPAY_API_KEY}`)
      .send({
        id: 888001,
        transferType: 'in',
        transferAmount: 95000,
        content: 'CVN-EFGH2345-CHUYEN TIEN',
        referenceCode: 'MBVCB.SAME',
      });
    expect(res1.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // Khách chuyển thêm lần 2 cho đơn 1 (khác id: 888002) -> trả 200 (không phát thêm webhook sang Core)
    const dupTransfer = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('authorization', `Apikey ${SEPAY_API_KEY}`)
      .send({
        id: 888002,
        transferType: 'in',
        transferAmount: 95000,
        content: 'CVN-EFGH2345',
        referenceCode: 'MBVCB.SECOND',
      });
    expect(dupTransfer.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // Đơn 2 có cùng referenceCode 'MBVCB.SAME' nhưng khác id SePay (888003) -> vẫn thành công 200 (không bị 409)
    const res2 = await request(app)
      .post('/api/v1/webhooks/sepay')
      .set('authorization', `Apikey ${SEPAY_API_KEY}`)
      .send({
        id: 888003,
        transferType: 'in',
        transferAmount: 95000,
        content: 'CVN EFGJ2345',
        referenceCode: 'MBVCB.SAME',
      });
    expect(res2.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
