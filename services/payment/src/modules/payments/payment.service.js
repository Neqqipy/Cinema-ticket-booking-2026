import { randomUUID } from 'node:crypto';
import { getLogger } from '@cinema/observability';
import { HttpError } from '../../http/errors.js';
import { toPaymentDto } from './payment.dto.js';
import { parseInvoiceNumber } from './sepay-gateway.js';

const PG_UNIQUE_VIOLATION = '23505';

const PAYMENT_COLUMNS = [
  'id',
  'booking_code',
  'amount_vnd',
  'status',
  'provider_ref',
  'refund_idempotency_key',
  'paid_at',
  'refunded_at',
  'created_at',
  'updated_at',
];

const paymentNotFound = () => new HttpError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch thanh toán');
const alreadySucceeded = () =>
  new HttpError(409, 'PAYMENT_ALREADY_SUCCEEDED', 'Đơn đặt chỗ này đã được thanh toán thành công trước đó');
const providerRefConflict = () =>
  new HttpError(409, 'PAYMENT_PROVIDER_REF_CONFLICT', 'Mã tham chiếu giao dịch (providerRef) đã tồn tại');

function defaultProviderRef() {
  return `MOCK-${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;
}

/**
 * Nghiệp vụ Thanh toán giả lập và Hoàn tiền trên CSDL riêng `cinema_payment` (ràng buộc SOA).
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {import('pino').Logger} [deps.logger]
 * @param {() => Date} [deps.now] Đồng hồ (thay thế trong test)
 * @param {() => string} [deps.generateProviderRef] Sinh mã tham chiếu giả lập
 * @param {{ dispatch: (args: { transaction: object, eventType: string }) => Promise<object> }} [deps.webhookDispatcher]
 */
export function createPaymentService({
  db,
  logger,
  now = () => new Date(),
  generateProviderRef = defaultProviderRef,
  webhookDispatcher,
}) {
  async function notifyWebhookSafely(transactionDto, eventType) {
    if (!webhookDispatcher) return;
    try {
      await webhookDispatcher.dispatch({ transaction: transactionDto, eventType });
    } catch (err) {
      getLogger(logger)?.error(
        { transactionId: transactionDto.id, eventType, err: err?.message },
        'Không thể ghi nhận hoặc gửi webhook thanh toán',
      );
    }
  }
  return {
    /** Tạo phiên thanh toán giả lập ở trạng thái `pending`. */
    async createSession({ bookingCode, amountVnd }) {
      const existingSucceeded = await db('payment_transactions')
        .where({ booking_code: bookingCode, status: 'succeeded' })
        .first('id');
      if (existingSucceeded) {
        throw alreadySucceeded();
      }

      const [created] = await db('payment_transactions')
        .insert({
          booking_code: bookingCode,
          amount_vnd: amountVnd,
          status: 'pending',
        })
        .returning(PAYMENT_COLUMNS);

      getLogger(logger)?.info({ transactionId: created.id, bookingCode, amountVnd }, 'Đã tạo phiên thanh toán');
      return toPaymentDto(created);
    },

    /** Lấy chi tiết một phiên thanh toán theo UUID. */
    async getById(id) {
      const row = await db('payment_transactions').where({ id }).first(PAYMENT_COLUMNS);
      if (!row) {
        throw paymentNotFound();
      }
      return toPaymentDto(row);
    },

    /** Danh sách giao dịch thanh toán có phân trang (`pageSize <= 100`) và lọc theo `bookingCode`, `status`. */
    async list({ bookingCode, status, page = 1, pageSize = 20 } = {}) {
      const baseQuery = db('payment_transactions');
      if (bookingCode) baseQuery.where('booking_code', bookingCode);
      if (status) baseQuery.where('status', status);

      const [{ count }] = await baseQuery.clone().count({ count: '*' });
      const total = Number(count) || 0;
      const rows = await baseQuery
        .clone()
        .select(PAYMENT_COLUMNS)
        .orderBy('created_at', 'desc')
        .orderBy('id', 'asc')
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      return {
        data: rows.map(toPaymentDto),
        meta: {
          page,
          pageSize,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
        },
      };
    },

    /**
     * Xác nhận phiên thanh toán giả lập: chuyển từ `pending` -> `succeeded` hoặc `failed`.
     * Dùng khóa dòng `FOR UPDATE` và tận dụng Partial Unique Index `uq_payment_transactions_succeeded_booking`.
     */
    async confirm(id, { outcome, providerRef }) {
      try {
        const updated = await db.transaction(async (trx) => {
          const existing = await trx('payment_transactions').where({ id }).forUpdate().first(PAYMENT_COLUMNS);
          if (!existing) {
            throw paymentNotFound();
          }
          if (existing.status !== 'pending') {
            throw new HttpError(
              409,
              'PAYMENT_INVALID_STATE',
              `Không thể xác nhận giao dịch đang ở trạng thái "${existing.status}"`,
            );
          }

          const current = now();
          const finalProviderRef = providerRef ?? generateProviderRef();
          const updates = {
            status: outcome,
            provider_ref: finalProviderRef,
            paid_at: outcome === 'succeeded' ? current : null,
          };

          const [row] = await trx('payment_transactions').where({ id }).update(updates).returning(PAYMENT_COLUMNS);
          return row;
        });

        getLogger(logger)?.info(
          { transactionId: updated.id, bookingCode: updated.booking_code, status: updated.status },
          'Đã xác nhận phiên thanh toán',
        );
        const dto = toPaymentDto(updated);
        const eventType = outcome === 'succeeded' ? 'payment.succeeded' : 'payment.failed';
        await notifyWebhookSafely(dto, eventType);
        return dto;
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (err?.code === PG_UNIQUE_VIOLATION) {
          if (err.constraint === 'uq_payment_transactions_succeeded_booking') throw alreadySucceeded();
          if (err.constraint === 'uq_payment_transactions_provider_ref') throw providerRefConflict();
        }
        throw err;
      }
    },

    /**
     * Xử lý hoàn tiền cho giao dịch đã thanh toán thành công (`succeeded` -> `refunded`).
     * Lưu ý: `reason` chỉ được ghi vào log JSON (`pino`) để truy vết, không lưu thành cột trong `payment_transactions`.
     */
    async refund(id, { reason, idempotencyKey } = {}) {
      const normalizedKey = typeof idempotencyKey === 'string' ? idempotencyKey.trim() : '';
      const updated = await db.transaction(async (trx) => {
        const existing = await trx('payment_transactions').where({ id }).forUpdate().first(PAYMENT_COLUMNS);
        if (!existing) {
          throw paymentNotFound();
        }
        if (existing.status === 'refunded') {
          if (normalizedKey && existing.refund_idempotency_key === normalizedKey) {
            return existing;
          }
          throw new HttpError(409, 'PAYMENT_ALREADY_REFUNDED', 'Giao dịch này đã được hoàn tiền trước đó');
        }
        if (existing.status !== 'succeeded') {
          throw new HttpError(
            409,
            'PAYMENT_INVALID_STATE',
            `Chỉ có thể hoàn tiền giao dịch đã thành công (trạng thái hiện tại: "${existing.status}")`,
          );
        }

        const [row] = await trx('payment_transactions')
          .where({ id })
          .update({
            status: 'refunded',
            refunded_at: now(),
            ...(normalizedKey ? { refund_idempotency_key: normalizedKey } : {}),
          })
          .returning(PAYMENT_COLUMNS);
        return row;
      });

      getLogger(logger)?.info(
        {
          transactionId: updated.id,
          bookingCode: updated.booking_code,
          reason: reason ?? null,
          idempotencyKey: idempotencyKey ?? null,
        },
        'Đã hoàn tiền giao dịch thanh toán',
      );
      const dto = toPaymentDto(updated);
      await notifyWebhookSafely(dto, 'payment.refunded');
      return dto;
    },

    /**
     * Xử lý Webhook từ cổng thanh toán ngoài (SePay) theo cơ chế idempotent + đối soát:
     * - Khóa dòng `FOR UPDATE`, kiểm tra khớp đơn vị tiền tệ và số tiền VND (lệch tiền -> log `warn` đầy đủ để đối soát).
     * - Phân biệt rõ gửi lặp cùng `id` (idempotent) với khách chuyển thêm lần 2 khác `id` (log `warn` cần hoàn tiền thủ công).
     * - Nếu Core API lỗi tạm thời (`5xx`/timeout) khiến `webhook_deliveries.delivered_at` vẫn null, trả `503` để SePay
     *   retry; khi retry về, gửi tiếp sang Core API với cùng `event_id` để đảm bảo khách không bị mất vé.
     */
    async handleProviderIpn({ invoiceNumber, outcome, amountVnd, currency = 'VND', providerRef, sepayId = null }) {
      const { bookingCode, idPrefix } = parseInvoiceNumber(invoiceNumber);

      if (currency !== 'VND') {
        throw new HttpError(422, 'PAYMENT_CURRENCY_MISMATCH', `Đơn vị tiền tệ không hỗ trợ: ${currency}`);
      }

      async function ensureCoreWebhookDelivered(dto, eventType) {
        if (!webhookDispatcher) return;
        const delivery = await webhookDispatcher.dispatch({ transaction: dto, eventType });
        if (!delivery?.delivered) {
          getLogger(logger)?.warn(
            {
              transactionId: dto.id,
              bookingCode: dto.bookingCode,
              eventType,
              eventId: delivery?.eventId ?? null,
              httpStatus: delivery?.httpStatus ?? null,
            },
            'Chưa gửi được webhook thanh toán sang Core API, trả 503 để SePay thử lại',
          );
          throw new HttpError(
            503,
            'CORE_WEBHOOK_DELIVERY_FAILED',
            'Chưa thể đồng bộ kết quả thanh toán sang Core API, vui lòng thử lại sau',
          );
        }
      }

      try {
        const result = await db.transaction(async (trx) => {
          const rows = await trx('payment_transactions')
            .where({ booking_code: bookingCode })
            .orderBy('created_at', 'desc')
            .orderBy('id', 'asc')
            .forUpdate()
            .select(PAYMENT_COLUMNS);

          const existing = idPrefix
            ? rows.find((row) => row.id.replace(/-/g, '').toLowerCase().startsWith(idPrefix))
            : rows[0];

          if (!existing) {
            throw paymentNotFound();
          }

          if (outcome === 'succeeded' && Number(existing.amount_vnd) !== amountVnd) {
            getLogger(logger)?.warn(
              {
                sepayId,
                transactionId: existing.id,
                bookingCode: existing.booking_code,
                providerRef,
                expectedAmountVnd: Number(existing.amount_vnd),
                receivedAmountVnd: amountVnd,
              },
              'Nhận chuyển khoản SePay lệch số tiền so với đơn đặt chỗ, cần đối soát thủ công',
            );
            throw new HttpError(
              422,
              'PAYMENT_AMOUNT_MISMATCH',
              `Số tiền Webhook (${amountVnd} VND) không khớp số tiền giao dịch (${existing.amount_vnd} VND)`,
            );
          }

          if (existing.status === outcome || existing.status === 'succeeded' || existing.status === 'refunded') {
            const isDifferentTransfer = Boolean(
              providerRef && existing.provider_ref && existing.provider_ref !== providerRef,
            );
            return { row: existing, idempotent: true, isDifferentTransfer };
          }

          if (existing.status !== 'pending') {
            throw new HttpError(
              409,
              'PAYMENT_INVALID_STATE',
              `Không thể cập nhật giao dịch đang ở trạng thái "${existing.status}" sang "${outcome}"`,
            );
          }

          const current = now();
          const finalProviderRef = providerRef || generateProviderRef();
          const [row] = await trx('payment_transactions')
            .where({ id: existing.id })
            .update({
              status: outcome,
              provider_ref: finalProviderRef,
              paid_at: outcome === 'succeeded' ? current : null,
            })
            .returning(PAYMENT_COLUMNS);

          return { row, idempotent: false, isDifferentTransfer: false };
        });

        const dto = toPaymentDto(result.row);
        const eventType =
          dto.status === 'succeeded'
            ? 'payment.succeeded'
            : dto.status === 'refunded'
              ? 'payment.refunded'
              : 'payment.failed';

        if (!result.idempotent) {
          getLogger(logger)?.info(
            {
              sepayId,
              transactionId: dto.id,
              bookingCode: dto.bookingCode,
              status: dto.status,
              providerRef: dto.providerRef,
            },
            'Đã cập nhật giao dịch từ Webhook SePay',
          );
          await ensureCoreWebhookDelivered(dto, eventType);
          return { transaction: dto, idempotent: false };
        }

        if (result.isDifferentTransfer) {
          getLogger(logger)?.warn(
            {
              sepayId,
              transactionId: dto.id,
              bookingCode: dto.bookingCode,
              status: dto.status,
              existingProviderRef: dto.providerRef,
              duplicateProviderRef: providerRef,
              receivedAmountVnd: amountVnd,
            },
            'Khách chuyển khoản thêm lần nữa cho đơn đã thanh toán, cần đối soát hoàn tiền thủ công',
          );
          return { transaction: dto, idempotent: true, duplicatePayment: true };
        }

        // Cùng `id` gửi lặp lại: nếu lần trước Core API lỗi chưa giao được (`delivered_at` null), gửi tiếp ngay.
        await ensureCoreWebhookDelivered(dto, eventType);
        getLogger(logger)?.info(
          { sepayId, transactionId: dto.id, bookingCode: dto.bookingCode, status: dto.status, providerRef },
          'Bỏ qua Webhook SePay trùng lặp (idempotent)',
        );
        return { transaction: dto, idempotent: true };
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (
          err?.code === PG_UNIQUE_VIOLATION &&
          (err.constraint === 'uq_payment_transactions_succeeded_booking' ||
            err.constraint === 'uq_payment_transactions_provider_ref')
        ) {
          if (err.constraint === 'uq_payment_transactions_provider_ref' && providerRef) {
            const byRef = await db('payment_transactions').where({ provider_ref: providerRef }).first(PAYMENT_COLUMNS);
            if (!byRef || byRef.booking_code !== bookingCode) {
              throw providerRefConflict();
            }
          }
          const existing = await db('payment_transactions')
            .where({ booking_code: bookingCode, status: 'succeeded' })
            .first(PAYMENT_COLUMNS);
          if (existing) {
            const dto = toPaymentDto(existing);
            if (providerRef && existing.provider_ref && existing.provider_ref !== providerRef) {
              getLogger(logger)?.warn(
                {
                  sepayId,
                  transactionId: dto.id,
                  bookingCode: dto.bookingCode,
                  existingProviderRef: dto.providerRef,
                  duplicateProviderRef: providerRef,
                  receivedAmountVnd: amountVnd,
                },
                'Khách chuyển khoản thêm lần nữa cho đơn đã thanh toán, cần đối soát hoàn tiền thủ công',
              );
              return { transaction: dto, idempotent: true, duplicatePayment: true };
            }
            const eventType =
              dto.status === 'succeeded'
                ? 'payment.succeeded'
                : dto.status === 'refunded'
                  ? 'payment.refunded'
                  : 'payment.failed';
            await ensureCoreWebhookDelivered(dto, eventType);
            return { transaction: dto, idempotent: true };
          }
          if (err.constraint === 'uq_payment_transactions_provider_ref') throw providerRefConflict();
          throw alreadySucceeded();
        }
        throw err;
      }
    },
  };
}
