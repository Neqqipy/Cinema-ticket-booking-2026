import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '@cinema/observability';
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

function createFakeWebhookDb(booking = null) {
  const seenEvents = new Set();
  const updateSpy = vi.fn(async () => 1);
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
            forUpdate: () => ({ first: async () => booking }),
            update: updateSpy,
          };
        },
      };
    }
    throw new Error(`Unexpected table ${table}`);
  };

  return {
    transaction: async (fn) => fn(trx),
    updateSpy,
  };
}

function createLogCapture() {
  const entries = [];
  const logger = createLogger({
    service: 'api-webhook-test',
    level: 'info',
    destination: {
      write(chunk) {
        entries.push(JSON.parse(chunk));
      },
    },
  });
  return { logger, entries };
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

  it('ghi log cảnh báo cần hoàn tiền kèm transactionId và vẫn trả 200 khi payment.succeeded tới lúc đơn đã expired', async () => {
    const expiredBooking = {
      id: 'booking-expired-01',
      booking_code: SAMPLE_PAYLOAD.bookingCode,
      showtime_id: 'showtime-01',
      status: 'expired',
      total_amount_vnd: SAMPLE_PAYLOAD.amountVnd,
      customer_email: 'late@example.com',
      customer_name: 'Khách Trễ',
    };
    const db = createFakeWebhookDb(expiredBooking);
    const { logger, entries } = createLogCapture();
    const onBookingConfirmed = vi.fn();
    const paymentWebhookService = createPaymentWebhookService({
      db,
      secret: SECRET,
      toleranceSeconds: 300,
      now: () => FIXED_NOW,
      onBookingConfirmed,
      logger,
    });
    const app = createApp({ paymentWebhookService, logger });

    const rawJson = JSON.stringify(SAMPLE_PAYLOAD);
    const sig = signWebhookPayload({
      secret: SECRET,
      timestamp: FIXED_TS,
      rawBody: Buffer.from(rawJson, 'utf8'),
    });

    const res = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, SAMPLE_PAYLOAD.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(FIXED_TS))
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(res.status).toBe(200);
    expect(PaymentWebhookAckResponseSchema.parse(res.body).data).toMatchObject({
      received: true,
      duplicate: false,
      bookingStatus: 'expired',
    });
    expect(db.updateSpy).not.toHaveBeenCalled();
    expect(onBookingConfirmed).not.toHaveBeenCalled();
    expect(entries).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        eventId: SAMPLE_PAYLOAD.eventId,
        transactionId: SAMPLE_PAYLOAD.transactionId,
        bookingCode: SAMPLE_PAYLOAD.bookingCode,
        previousStatus: 'expired',
        nextStatus: 'expired',
        msg: expect.stringContaining('cần hoàn tiền'),
      }),
    );
    expect(entries.some((entry) => entry.msg === 'Đã xử lý webhook thanh toán thành công')).toBe(false);
  });

  it('không đổi trạng thái và ghi log cảnh báo khi payment.refunded tới lúc đơn không ở trạng thái confirmed', async () => {
    const expiredBooking = {
      id: 'booking-expired-02',
      booking_code: SAMPLE_PAYLOAD.bookingCode,
      showtime_id: 'showtime-01',
      status: 'expired',
      total_amount_vnd: SAMPLE_PAYLOAD.amountVnd,
      customer_email: 'refund@example.com',
      customer_name: 'Khách Hoàn Tiền',
    };
    const db = createFakeWebhookDb(expiredBooking);
    const { logger, entries } = createLogCapture();
    const paymentWebhookService = createPaymentWebhookService({
      db,
      secret: SECRET,
      toleranceSeconds: 300,
      now: () => FIXED_NOW,
      logger,
    });
    const app = createApp({ paymentWebhookService, logger });

    const refundPayload = {
      ...SAMPLE_PAYLOAD,
      eventId: 'evt_pay_refund_expired_001',
      eventType: 'payment.refunded',
    };
    const rawJson = JSON.stringify(refundPayload);
    const sig = signWebhookPayload({
      secret: SECRET,
      timestamp: FIXED_TS,
      rawBody: Buffer.from(rawJson, 'utf8'),
    });

    const res = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, refundPayload.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(FIXED_TS))
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(res.status).toBe(200);
    expect(PaymentWebhookAckResponseSchema.parse(res.body).data).toMatchObject({
      received: true,
      duplicate: false,
      bookingStatus: 'expired',
    });
    expect(db.updateSpy).not.toHaveBeenCalled();
    expect(entries).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        eventId: refundPayload.eventId,
        transactionId: refundPayload.transactionId,
        previousStatus: 'expired',
        nextStatus: 'expired',
        msg: expect.stringContaining('không ở trạng thái đã xác nhận'),
      }),
    );
  });

  it('tự động gọi paymentClient.refund() và onLatePaymentRefunded khi payment.succeeded về muộn (Late Payment)', async () => {
    const expiredBooking = {
      id: 'booking-late-01',
      booking_code: SAMPLE_PAYLOAD.bookingCode,
      showtime_id: 'showtime-01',
      status: 'expired',
      total_amount_vnd: SAMPLE_PAYLOAD.amountVnd,
      customer_email: 'late@example.com',
      customer_name: 'Khách Trễ',
    };
    const db = createFakeWebhookDb(expiredBooking);
    const paymentClient = { refund: vi.fn(async () => ({ id: SAMPLE_PAYLOAD.transactionId, status: 'refunded' })) };
    const onLatePaymentRefunded = vi.fn();
    const paymentWebhookService = createPaymentWebhookService({
      db,
      secret: SECRET,
      toleranceSeconds: 300,
      now: () => FIXED_NOW,
      paymentClient,
      onLatePaymentRefunded,
    });
    const app = createApp({ paymentWebhookService });

    const rawJson = JSON.stringify(SAMPLE_PAYLOAD);
    const sig = signWebhookPayload({
      secret: SECRET,
      timestamp: FIXED_TS,
      rawBody: Buffer.from(rawJson, 'utf8'),
    });

    const res = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('content-type', 'application/json')
      .set(WEBHOOK_HEADERS.EVENT_ID, SAMPLE_PAYLOAD.eventId)
      .set(WEBHOOK_HEADERS.TIMESTAMP, String(FIXED_TS))
      .set(WEBHOOK_HEADERS.SIGNATURE, sig)
      .send(rawJson);

    expect(res.status).toBe(200);
    expect(paymentClient.refund).toHaveBeenCalledWith(SAMPLE_PAYLOAD.transactionId, {
      reason: 'LATE_PAYMENT_BOOKING_EXPIRED',
      idempotencyKey: `late-refund:${SAMPLE_PAYLOAD.eventId}`,
    });
    expect(onLatePaymentRefunded).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingCode: SAMPLE_PAYLOAD.bookingCode,
        transactionId: SAMPLE_PAYLOAD.transactionId,
        refunded: true,
        reconciliationRequired: false,
      }),
    );
  });
});
