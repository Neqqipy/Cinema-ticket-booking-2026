import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
  PaymentWebhookAckResponseSchema,
  PaymentWebhookPayloadSchema,
  signWebhookPayload,
  verifyWebhookSignature,
} from '../src/webhook.js';

const SECRET = 'change_me_hmac_sha256_webhook_secret_key_32_chars';
const EVENT_ID = 'evt_pay_550e8400-e29b-41d4-a716-446655440000';
const NOW_SEC = 1_766_500_000;

const VALID_PAYLOAD = {
  eventId: EVENT_ID,
  eventType: 'payment.succeeded',
  transactionId: '66666666-6666-4666-8666-666666666601',
  bookingCode: 'CVN-2026-0001',
  amountVnd: 190000,
  providerRef: 'MOCK-A1B2C3D4E5F6',
  occurredAt: '2026-12-23T10:00:00.000Z',
};

describe('webhook HMAC-SHA256 & schemas (Task #30)', () => {
  it('ký và xác thực hợp lệ trên raw Buffer nguyên bản', () => {
    const rawBody = Buffer.from(JSON.stringify(VALID_PAYLOAD), 'utf8');
    const signature = signWebhookPayload({ secret: SECRET, timestamp: NOW_SEC, eventId: EVENT_ID, rawBody });

    expect(signature).toMatch(/^sha256=[a-f0-9]{64}$/);
    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: String(NOW_SEC),
        eventId: EVENT_ID,
        rawBody,
        signature,
        nowSeconds: NOW_SEC + 10,
      }),
    ).toEqual({ ok: true, timestamp: NOW_SEC, eventId: EVENT_ID });
  });

  it('từ chối khi payload bị sửa đổi dù chỉ 1 byte (kể cả khoảng trắng JSON)', () => {
    const rawBody = Buffer.from('{"a": 1}', 'utf8');
    const reStringified = Buffer.from('{"a":1}', 'utf8');
    const signature = signWebhookPayload({ secret: SECRET, timestamp: NOW_SEC, eventId: EVENT_ID, rawBody });

    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: String(NOW_SEC),
        eventId: EVENT_ID,
        rawBody: reStringified,
        signature,
        nowSeconds: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'SIGNATURE_INVALID' });
  });

  it('từ chối khi timestamp lệch quá 5 phút về quá khứ hoặc tương lai', () => {
    const rawBody = Buffer.from('{}', 'utf8');
    const oldTs = NOW_SEC - DEFAULT_WEBHOOK_TOLERANCE_SECONDS - 1;
    const futureTs = NOW_SEC + DEFAULT_WEBHOOK_TOLERANCE_SECONDS + 1;

    const oldSig = signWebhookPayload({ secret: SECRET, timestamp: oldTs, eventId: EVENT_ID, rawBody });
    const futureSig = signWebhookPayload({ secret: SECRET, timestamp: futureTs, eventId: EVENT_ID, rawBody });

    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: String(oldTs),
        eventId: EVENT_ID,
        rawBody,
        signature: oldSig,
        nowSeconds: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'TIMESTAMP_EXPIRED' });

    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: String(futureTs),
        eventId: EVENT_ID,
        rawBody,
        signature: futureSig,
        nowSeconds: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'TIMESTAMP_EXPIRED' });
  });

  it('chấp nhận timestamp nằm đúng biên 5 phút (300 giây)', () => {
    const rawBody = Buffer.from('{}', 'utf8');
    const edgeTs = NOW_SEC - DEFAULT_WEBHOOK_TOLERANCE_SECONDS;
    const sig = signWebhookPayload({ secret: SECRET, timestamp: edgeTs, eventId: EVENT_ID, rawBody });

    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: String(edgeTs),
        eventId: EVENT_ID,
        rawBody,
        signature: sig,
        nowSeconds: NOW_SEC,
      }),
    ).toEqual({ ok: true, timestamp: edgeTs, eventId: EVENT_ID });
  });

  it('từ chối an toàn chữ ký sai độ dài hoặc sai tiền tố mà không văng RangeError từ timingSafeEqual', () => {
    const rawBody = Buffer.from('{}', 'utf8');

    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: String(NOW_SEC),
        eventId: EVENT_ID,
        rawBody,
        signature: 'sha256=abc',
        nowSeconds: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'SIGNATURE_INVALID' });

    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: String(NOW_SEC),
        eventId: EVENT_ID,
        rawBody,
        signature: 'md5=' + 'a'.repeat(64),
        nowSeconds: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'SIGNATURE_INVALID' });
  });

  it('từ chối khi thiếu header hoặc sai định dạng eventId/timestamp', () => {
    const rawBody = Buffer.from('{}', 'utf8');
    const sig = signWebhookPayload({ secret: SECRET, timestamp: NOW_SEC, eventId: EVENT_ID, rawBody });

    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: 'khong-phai-so',
        eventId: EVENT_ID,
        rawBody,
        signature: sig,
        nowSeconds: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'HEADERS_INVALID' });

    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: String(NOW_SEC),
        eventId: '   ',
        rawBody,
        signature: sig,
        nowSeconds: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'HEADERS_INVALID' });
  });

  it('từ chối khi hoán đổi eventId giữa 2 request dù rawBody giữ nguyên', () => {
    const rawBody = Buffer.from(JSON.stringify(VALID_PAYLOAD), 'utf8');
    const sig = signWebhookPayload({ secret: SECRET, timestamp: NOW_SEC, eventId: EVENT_ID, rawBody });

    expect(
      verifyWebhookSignature({
        secret: SECRET,
        timestamp: String(NOW_SEC),
        eventId: 'evt_pay_other',
        rawBody,
        signature: sig,
        nowSeconds: NOW_SEC,
      }),
    ).toEqual({ ok: false, reason: 'SIGNATURE_INVALID' });
  });

  it('kiểm chứng PaymentWebhookPayloadSchema và PaymentWebhookAckResponseSchema', () => {
    expect(PaymentWebhookPayloadSchema.parse(VALID_PAYLOAD)).toEqual(VALID_PAYLOAD);
    expect(PaymentWebhookPayloadSchema.safeParse({ ...VALID_PAYLOAD, eventType: 'payment.unknown' }).success).toBe(
      false,
    );
    expect(
      PaymentWebhookAckResponseSchema.parse({
        data: { received: true, duplicate: false, eventId: EVENT_ID, bookingStatus: 'confirmed' },
      }).data.received,
    ).toBe(true);
  });
});
