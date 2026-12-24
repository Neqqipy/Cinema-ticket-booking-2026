import { describe, expect, it, vi } from 'vitest';
import { WEBHOOK_HEADERS, verifyWebhookSignature } from '@cinema/shared-schemas/webhook';
import { createWebhookDispatcher } from '../src/modules/webhooks/webhook-dispatcher.js';

const SECRET = 'change_me_hmac_sha256_webhook_secret_key_32_chars';
const TARGET_URL = 'http://api:3000/api/v1/webhooks/payment';

function createFakeDb() {
  const deliveries = [];
  const db = vi.fn((table) => {
    if (table !== 'webhook_deliveries') {
      throw new Error(`Unexpected table ${table}`);
    }
    return {
      insert(row) {
        const record = { id: `del-${deliveries.length + 1}`, ...row };
        deliveries.push(record);
        return {
          returning: async () => [{ id: record.id, event_id: record.event_id }],
        };
      },
      where({ id }) {
        return {
          update: async (patch) => {
            const target = deliveries.find((d) => d.id === id);
            if (target) Object.assign(target, patch);
            return 1;
          },
        };
      },
    };
  });
  return { db, deliveries };
}

const SAMPLE_TX = {
  id: '66666666-6666-4666-8666-666666666601',
  bookingCode: 'CVN-2026-0001',
  amountVnd: 190000,
  providerRef: 'MOCK-A1B2C3D4E5F6',
};

describe('createWebhookDispatcher (services/payment)', () => {
  it('ký raw bytes bằng HMAC-SHA256 hợp lệ, gửi đủ 3 header và lưu nhật ký webhook_deliveries', async () => {
    const { db, deliveries } = createFakeDb();
    const fixedNow = new Date('2026-12-23T10:00:00.000Z');
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: { received: true } }), { status: 200 }));

    const dispatcher = createWebhookDispatcher({
      db,
      targetUrl: TARGET_URL,
      secret: SECRET,
      retryDelayMs: 0,
      fetchImpl: fetchMock,
      now: () => fixedNow,
      generateEventId: () => 'evt_pay_test_001',
    });

    const result = await dispatcher.dispatch({ transaction: SAMPLE_TX, eventType: 'payment.succeeded' });

    expect(result).toMatchObject({
      eventId: 'evt_pay_test_001',
      eventType: 'payment.succeeded',
      delivered: true,
      attempts: 1,
      httpStatus: 200,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(TARGET_URL);
    expect(Buffer.isBuffer(init.body)).toBe(true);

    const verified = verifyWebhookSignature({
      secret: SECRET,
      timestamp: init.headers[WEBHOOK_HEADERS.TIMESTAMP],
      eventId: init.headers[WEBHOOK_HEADERS.EVENT_ID],
      rawBody: init.body,
      signature: init.headers[WEBHOOK_HEADERS.SIGNATURE],
      nowSeconds: Math.floor(fixedNow.getTime() / 1000),
    });
    expect(verified.ok).toBe(true);
    expect(deliveries[0]).toMatchObject({ attempts: 1, http_status: 200, delivered_at: fixedNow });
  });

  it('retry khi gặp 503 rồi thành công 200, và không retry khi gặp 401', async () => {
    const { db } = createFakeDb();
    const fetchRetry = vi
      .fn()
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));

    const dispatcherRetry = createWebhookDispatcher({
      db,
      targetUrl: TARGET_URL,
      secret: SECRET,
      maxAttempts: 3,
      retryDelayMs: 0,
      fetchImpl: fetchRetry,
      generateEventId: () => 'evt_pay_retry_001',
    });

    const retryResult = await dispatcherRetry.dispatch({ transaction: SAMPLE_TX, eventType: 'payment.succeeded' });
    expect(retryResult).toMatchObject({ delivered: true, attempts: 2, httpStatus: 200 });
    expect(fetchRetry).toHaveBeenCalledTimes(2);

    const fetch401 = vi.fn(async () => new Response('{}', { status: 401 }));
    const dispatcher401 = createWebhookDispatcher({
      db,
      targetUrl: TARGET_URL,
      secret: SECRET,
      maxAttempts: 3,
      retryDelayMs: 0,
      fetchImpl: fetch401,
      generateEventId: () => 'evt_pay_401_001',
    });

    const failResult = await dispatcher401.dispatch({ transaction: SAMPLE_TX, eventType: 'payment.failed' });
    expect(failResult).toMatchObject({ delivered: false, attempts: 1, httpStatus: 401 });
    expect(fetch401).toHaveBeenCalledTimes(1);
  });
});
