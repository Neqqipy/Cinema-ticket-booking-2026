import { randomUUID } from 'node:crypto';
import { getLogger } from '@cinema/observability';
import { WEBHOOK_HEADERS, signWebhookPayload } from '@cinema/shared-schemas/webhook';

function sleep(ms) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultEventId() {
  return `evt_pay_${randomUUID()}`;
}

/**
 * Bộ gửi Webhook thanh toán ký HMAC-SHA256 từ `services/payment` sang `services/api`:
 * - Lưu nhật ký giao hàng vào bảng `webhook_deliveries` (`cinema_payment`).
 * - Ký raw UTF-8 JSON bytes với `x-webhook-event-id`, `x-webhook-timestamp`, `x-webhook-signature`.
 * - Tự động retry ngắn khi gặp lỗi mạng hoặc HTTP 5xx (tối đa `maxAttempts` lần).
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {string} deps.targetUrl
 * @param {string} deps.secret
 * @param {number} [deps.timeoutMs=5000]
 * @param {number} [deps.maxAttempts=3]
 * @param {number} [deps.retryDelayMs=250]
 * @param {import('pino').Logger} [deps.logger]
 * @param {typeof fetch} [deps.fetchImpl=fetch]
 * @param {() => Date} [deps.now]
 * @param {() => string} [deps.generateEventId]
 */
export function createWebhookDispatcher({
  db,
  targetUrl,
  secret,
  timeoutMs = 5000,
  maxAttempts = 3,
  retryDelayMs = 250,
  logger,
  fetchImpl = fetch,
  now = () => new Date(),
  generateEventId = defaultEventId,
}) {
  async function loadExistingDelivery(transactionId, eventType) {
    const lookupQuery = db('webhook_deliveries').where({ transaction_id: transactionId, event_type: eventType });
    return typeof lookupQuery?.orderBy === 'function'
      ? lookupQuery.orderBy('created_at', 'desc').first(['id', 'event_id', 'attempts', 'http_status', 'delivered_at'])
      : null;
  }

  async function dispatch({ transaction, eventType }) {
    const existingDelivery = await loadExistingDelivery(transaction.id, eventType);

    if (existingDelivery?.delivered_at) {
      return {
        deliveryId: existingDelivery.id,
        eventId: existingDelivery.event_id,
        eventType,
        delivered: true,
        attempts: Number(existingDelivery.attempts) || 0,
        httpStatus: existingDelivery.http_status ?? 200,
      };
    }

    const generatedEventId = existingDelivery?.event_id ?? generateEventId();
    let delivery = existingDelivery;
    let priorAttempts = Number(existingDelivery?.attempts) || 0;

    if (!delivery) {
      try {
        const [inserted] = await db('webhook_deliveries')
          .insert({
            event_id: generatedEventId,
            transaction_id: transaction.id,
            event_type: eventType,
            attempts: 0,
          })
          .returning(['id', 'event_id']);
        delivery = inserted;
      } catch (err) {
        if (err?.code === '23505') {
          const raced = await loadExistingDelivery(transaction.id, eventType);
          if (raced?.delivered_at) {
            return {
              deliveryId: raced.id,
              eventId: raced.event_id,
              eventType,
              delivered: true,
              attempts: Number(raced.attempts) || 0,
              httpStatus: raced.http_status ?? 200,
            };
          }
          if (raced) {
            delivery = raced;
            priorAttempts = Number(raced.attempts) || 0;
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }
    }

    const eventId = delivery?.event_id ?? generatedEventId;
    const occurredAt = now();

    const payload = {
      eventId,
      eventType,
      transactionId: transaction.id,
      bookingCode: transaction.bookingCode,
      amountVnd: transaction.amountVnd,
      providerRef: transaction.providerRef ?? null,
      occurredAt: occurredAt.toISOString(),
    };
    const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');

    const atomicIncrementAttempts = () => (typeof db.raw === 'function' ? db.raw('attempts + 1') : undefined);

    let lastHttpStatus = null;
    let delivered = false;
    let attempts = priorAttempts;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      attempts = priorAttempts + attempt;
      const attemptTime = now();
      const timestamp = String(Math.floor(attemptTime.getTime() / 1000));
      const signature = signWebhookPayload({ secret, timestamp, rawBody });

      try {
        const response = await fetchImpl(targetUrl, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [WEBHOOK_HEADERS.EVENT_ID]: eventId,
            [WEBHOOK_HEADERS.TIMESTAMP]: timestamp,
            [WEBHOOK_HEADERS.SIGNATURE]: signature,
          },
          body: rawBody,
          signal: AbortSignal.timeout(timeoutMs),
        });

        await response.body?.cancel?.().catch(() => {});

        lastHttpStatus = response.status;
        const isSuccess = response.status >= 200 && response.status < 300;

        await db('webhook_deliveries')
          .where({ id: delivery.id })
          .update({
            attempts: atomicIncrementAttempts() ?? attempts,
            http_status: response.status,
            last_attempt_at: attemptTime,
            ...(isSuccess ? { delivered_at: attemptTime } : {}),
          });

        if (isSuccess) {
          delivered = true;
          getLogger(logger)?.info(
            { eventId, eventType, transactionId: transaction.id, httpStatus: response.status, attempts },
            'Đã gửi webhook thanh toán thành công',
          );
          break;
        }

        // Không retry các lỗi 4xx (client/signature/validation error)
        if (response.status < 500) {
          getLogger(logger)?.warn(
            { eventId, eventType, transactionId: transaction.id, httpStatus: response.status, attempts },
            'Core API từ chối webhook thanh toán (4xx)',
          );
          break;
        }
      } catch (err) {
        lastHttpStatus = null;
        await db('webhook_deliveries')
          .where({ id: delivery.id })
          .update({
            attempts: atomicIncrementAttempts() ?? attempts,
            http_status: null,
            last_attempt_at: attemptTime,
          });
        getLogger(logger)?.warn(
          { eventId, eventType, transactionId: transaction.id, attempts, err: err?.message },
          'Lỗi mạng khi gửi webhook thanh toán',
        );
      }

      if (attempt < maxAttempts) {
        await sleep(retryDelayMs * attempt);
      }
    }

    return {
      deliveryId: delivery.id,
      eventId,
      eventType,
      delivered,
      attempts,
      httpStatus: lastHttpStatus,
    };
  }

  async function retryFailedDeliveries({ limit = 5, maxTotalAttempts = 10 } = {}) {
    const query = db('webhook_deliveries as d');
    if (typeof query?.join !== 'function') return 0;
    const rows = await query
      .join('payment_transactions as t', 't.id', 'd.transaction_id')
      .whereNull('d.delivered_at')
      .andWhere('d.attempts', '<', maxTotalAttempts)
      .andWhere((qb) => qb.whereNull('d.http_status').orWhere('d.http_status', '>=', 500))
      .orderByRaw('d.last_attempt_at ASC NULLS FIRST, d.created_at ASC')
      .limit(limit)
      .select('d.event_type', 't.id', 't.booking_code', 't.amount_vnd', 't.provider_ref');

    let retried = 0;
    for (const row of rows) {
      await dispatch({
        transaction: {
          id: row.id,
          bookingCode: row.booking_code,
          amountVnd: Number(row.amount_vnd),
          providerRef: row.provider_ref ?? null,
        },
        eventType: row.event_type,
      });
      retried += 1;
    }
    return retried;
  }

  return {
    dispatch,
    retryFailedDeliveries,
  };
}
