import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ErrorResponseSchema, PaymentWebhookAckResponseSchema } from '@cinema/shared-schemas';
import { WEBHOOK_HEADERS, signWebhookPayload } from '@cinema/shared-schemas/webhook';
import { createApp } from '../src/app.js';
import { createPaymentWebhookService } from '../src/modules/webhooks/payment-webhook.service.js';

const SECRET = 'change_me_hmac_sha256_webhook_secret_key_32_chars';
const FIXED_NOW = new Date('2026-12-23T10:00:00.000Z');
const FIXED_TS = Math.floor(FIXED_NOW.getTime() / 1000);

const SAMPLE_PAYLOAD = {
  eventId: 'evt_pay_route_001',
  eventType: 'payment.succeeded',
  transactionId: '66666666-6666-4666-8666-666666666601',
  bookingCode: 'CVN-2026-0001',
  amountVnd: 190000,
  providerRef: 'MOCK-A1B2C3D4E5F6',
  occurredAt: '2026-12-23T10:00:00.000Z',
};

function createFakeWebhookDb() {
  const seenEvents = new Set();
  const trx = (table) => {
    if (table === 'processed_webhook_events') {
      return {
        insert(row) {
          return {
            onConflict() {
              return {
                ignore() {
                  return {
                    returning: async () => {
                      if (seenEvents.has(row.event_id)) return [];
                      seenEvents.add(row.event_id);
                      return [{ event_id: row.event_id }];
                    },
                  };
                },
              };
            },
          };
        },
      };
    }
    if (table === 'bookings') {
      return {
        where() {
          return {
            forUpdate: () => ({ first: async () => null }),
          };
        },
      };
    }
    throw new Error(`Unexpected table ${table}`);
  };

  return {
    transaction: async (fn) => fn(trx),
  };
}

describe('POST /api/v1/webhooks/payment routes & HMAC verification (Task #30)', () => {
  function buildApp() {
    const db = createFakeWebhookDb();
    const paymentWebhookService = createPaymentWebhookService({
      db,
      secret: SECRET,
      toleranceSeconds: 300,
      now: () => FIXED_NOW,
    });
    return createApp({ paymentWebhookService });
  }

  it('xác thực chữ ký trên raw JSON nguyên bản (có khoảng trắng định dạng) và trả 200 idempotent', async () => {
    const app = buildApp();
    // Raw JSON cố tình có indent 2 khoảng trắng khác với JSON.stringify mặc định
    const rawJson = JSON.stringify(SAMPLE_PAYLOAD, null, 2);
    const sig = signWebhookPayload({
      secret: SECRET,
      timestamp: FIXED_TS,
      eventId: SAMPLE_PAYLOAD.eventId,
      rawBody: Buffer.from(rawJson, 'utf8'),
    });

    const res1 = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, SAMPLE_PAYLOAD.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(FIXED_TS))
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(res1.status).toBe(200);
    expect(PaymentWebhookAckResponseSchema.parse(res1.body).data.duplicate).toBe(false);

    // Gửi lại đúng sự kiện đó -> 200 OK kèm duplicate: true
    const res2 = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, SAMPLE_PAYLOAD.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(FIXED_TS))
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(res2.status).toBe(200);
    expect(PaymentWebhookAckResponseSchema.parse(res2.body).data.duplicate).toBe(true);
  });

  it('từ chối 401 khi raw body bị sửa đổi sau khi ký hoặc chữ ký sai độ dài', async () => {
    const app = buildApp();
    const rawJson = JSON.stringify(SAMPLE_PAYLOAD);
    const sig = signWebhookPayload({
      secret: SECRET,
      timestamp: FIXED_TS,
      eventId: SAMPLE_PAYLOAD.eventId,
      rawBody: Buffer.from(rawJson, 'utf8'),
    });

    const tamperedJson = JSON.stringify({ ...SAMPLE_PAYLOAD, amountVnd: 1000 });
    const tamperedRes = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, SAMPLE_PAYLOAD.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(FIXED_TS))
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(tamperedJson);

    expect(tamperedRes.status).toBe(401);
    expect(ErrorResponseSchema.parse(tamperedRes.body).error.code).toBe('WEBHOOK_SIGNATURE_INVALID');

    const badLenRes = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, SAMPLE_PAYLOAD.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(FIXED_TS))
      .set(WEBHOOK_HEADERS.SIGNATURE, 'sha256=short')
      .send(rawJson);

    expect(badLenRes.status).toBe(401);
    expect(ErrorResponseSchema.parse(badLenRes.body).error.code).toBe('WEBHOOK_SIGNATURE_INVALID');
  });

  it('từ chối 401 khi timestamp lệch quá 5 phút hoặc thiếu header xác thực', async () => {
    const app = buildApp();
    const rawJson = JSON.stringify(SAMPLE_PAYLOAD);
    const staleTs = FIXED_TS - 301;
    const staleSig = signWebhookPayload({
      secret: SECRET,
      timestamp: staleTs,
      eventId: SAMPLE_PAYLOAD.eventId,
      rawBody: Buffer.from(rawJson, 'utf8'),
    });

    const expiredRes = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, SAMPLE_PAYLOAD.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(staleTs))
      .set(WEBHOOK_HEADERS.SIGNATURE, staleSig)
      .send(rawJson);

    expect(expiredRes.status).toBe(401);
    expect(ErrorResponseSchema.parse(expiredRes.body).error.code).toBe('WEBHOOK_TIMESTAMP_EXPIRED');

    const missingHeaderRes = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .send(rawJson);

    expect(missingHeaderRes.status).toBe(401);
    expect(ErrorResponseSchema.parse(missingHeaderRes.body).error.code).toBe('WEBHOOK_HEADERS_INVALID');
  });

  it('từ chối 422 khi eventId trong payload không khớp header x-webhook-event-id', async () => {
    const app = buildApp();
    const headerEventId = 'evt_pay_other_999';
    const rawJson = JSON.stringify(SAMPLE_PAYLOAD);
    const sig = signWebhookPayload({
      secret: SECRET,
      timestamp: FIXED_TS,
      eventId: headerEventId,
      rawBody: Buffer.from(rawJson, 'utf8'),
    });

    const res = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, headerEventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(FIXED_TS))
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(res.status).toBe(422);
    expect(ErrorResponseSchema.parse(res.body).error.code).toBe('WEBHOOK_EVENT_ID_MISMATCH');
  });
});
