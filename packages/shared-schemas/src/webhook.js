import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from './openapi.js';
import { PAYMENT_MAX_AMOUNT_VND, bookingCodeSchema } from './payment.js';

export const WEBHOOK_HEADERS = Object.freeze({
  EVENT_ID: 'x-webhook-event-id',
  TIMESTAMP: 'x-webhook-timestamp',
  SIGNATURE: 'x-webhook-signature',
});

export const WEBHOOK_EVENT_TYPES = Object.freeze(['payment.succeeded', 'payment.failed', 'payment.refunded']);
export const WEBHOOK_SIGNATURE_PREFIX = 'sha256=';
export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;
export const WEBHOOK_EVENT_ID_REGEX = /^[A-Za-z0-9_.:-]{1,128}$/;
export const WEBHOOK_SIGNATURE_REGEX = /^sha256=[a-f0-9]{64}$/;
export const WEBHOOK_TIMESTAMP_REGEX = /^\d{1,12}$/;

export const webhookEventIdSchema = z
  .string({ error: 'Mã sự kiện webhook phải là chuỗi ký tự' })
  .trim()
  .regex(WEBHOOK_EVENT_ID_REGEX, 'Mã sự kiện webhook dài 1-128 ký tự (chữ, số, _, ., :, -)')
  .openapi({
    example: 'evt_pay_550e8400-e29b-41d4-a716-446655440000',
    description: 'Định danh duy nhất cho mỗi sự kiện webhook để chống phát lại (idempotency)',
  });

export const PaymentWebhookPayloadSchema = z
  .object({
    eventId: webhookEventIdSchema,
    eventType: z
      .enum(WEBHOOK_EVENT_TYPES, {
        error: `Loại sự kiện webhook chỉ nhận: ${WEBHOOK_EVENT_TYPES.join(', ')}`,
      })
      .openapi({ example: 'payment.succeeded' }),
    transactionId: z.uuid('Mã giao dịch thanh toán không đúng định dạng UUID').openapi({
      example: '66666666-6666-4666-8666-666666666601',
    }),
    bookingCode: bookingCodeSchema,
    amountVnd: z
      .number({ error: 'Số tiền phải là số nguyên VND' })
      .int('Số tiền phải là số nguyên VND')
      .min(0, 'Số tiền không được âm')
      .max(PAYMENT_MAX_AMOUNT_VND, 'Số tiền vượt giới hạn cho phép')
      .openapi({ example: 190000 }),
    providerRef: z.string().trim().min(1).max(100).nullable().openapi({ example: 'MOCK-A1B2C3D4E5F6' }),
    occurredAt: z.iso.datetime({ offset: true, error: 'Thời điểm phát sinh phải là ISO-8601 có múi giờ' }).openapi({
      example: '2026-12-23T10:00:00.000Z',
    }),
  })
  .openapi('PaymentWebhookPayload');

export const PaymentWebhookAckResponseSchema = z
  .object({
    data: z.object({
      received: z.literal(true).openapi({ example: true }),
      duplicate: z.boolean().openapi({ example: false }),
      eventId: webhookEventIdSchema,
      bookingStatus: z.string().nullable().openapi({ example: 'confirmed' }),
    }),
  })
  .openapi('PaymentWebhookAckResponse');

/**
 * Ghép chuỗi ký chuẩn `${timestamp}.${eventId}.${rawBody}` trên raw bytes để chống sửa đổi payload
 * hoặc hoán đổi timestamp/eventId.
 */
export function buildWebhookSigningBuffer({ timestamp, eventId, rawBody }) {
  const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const prefixBuffer = Buffer.from(`${timestamp}.${eventId}.`, 'utf8');
  return Buffer.concat([prefixBuffer, bodyBuffer]);
}

/**
 * Ký payload webhook bằng HMAC-SHA256, trả về chuỗi dạng `sha256=<64 hex lowercase>`.
 */
export function signWebhookPayload({ secret, timestamp, eventId, rawBody }) {
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new TypeError('PAYMENT_WEBHOOK_HMAC_SECRET không được rỗng');
  }
  const signingBuffer = buildWebhookSigningBuffer({ timestamp: String(timestamp), eventId, rawBody });
  const digest = createHmac('sha256', secret).update(signingBuffer).digest('hex');
  return `${WEBHOOK_SIGNATURE_PREFIX}${digest}`;
}

/**
 * Xác thực chữ ký HMAC-SHA256 trên raw bytes kèm kiểm tra cửa sổ thời gian chống phát lại (mặc định 5 phút)
 * và so sánh hằng thời gian `crypto.timingSafeEqual` (kiểm tra độ dài buffer trước khi so sánh).
 *
 * @returns {{ ok: true, timestamp: number, eventId: string } | { ok: false, reason: 'HEADERS_INVALID' | 'TIMESTAMP_EXPIRED' | 'SIGNATURE_INVALID' }}
 */
export function verifyWebhookSignature({
  secret,
  timestamp,
  eventId,
  rawBody,
  signature,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
}) {
  if (typeof secret !== 'string' || secret.length === 0) {
    return { ok: false, reason: 'SIGNATURE_INVALID' };
  }

  const normalizedEventId = typeof eventId === 'string' ? eventId.trim() : '';
  const normalizedTimestamp = typeof timestamp === 'number' ? String(timestamp) : String(timestamp ?? '').trim();
  const normalizedSignature = typeof signature === 'string' ? signature.trim() : '';

  if (
    !WEBHOOK_EVENT_ID_REGEX.test(normalizedEventId) ||
    !WEBHOOK_TIMESTAMP_REGEX.test(normalizedTimestamp) ||
    !normalizedSignature
  ) {
    return { ok: false, reason: 'HEADERS_INVALID' };
  }

  const parsedTs = Number.parseInt(normalizedTimestamp, 10);
  if (!Number.isSafeInteger(parsedTs) || Math.abs(nowSeconds - parsedTs) > toleranceSeconds) {
    return { ok: false, reason: 'TIMESTAMP_EXPIRED' };
  }

  if (!WEBHOOK_SIGNATURE_REGEX.test(normalizedSignature)) {
    return { ok: false, reason: 'SIGNATURE_INVALID' };
  }

  const expected = signWebhookPayload({
    secret,
    timestamp: normalizedTimestamp,
    eventId: normalizedEventId,
    rawBody,
  });

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(normalizedSignature, 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return { ok: false, reason: 'SIGNATURE_INVALID' };
  }

  const matched = timingSafeEqual(expectedBuf, actualBuf);
  if (!matched) {
    return { ok: false, reason: 'SIGNATURE_INVALID' };
  }

  return { ok: true, timestamp: parsedTs, eventId: normalizedEventId };
}
