import { getLogger } from '@cinema/observability';
import {
  DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
  PaymentWebhookPayloadSchema,
  WEBHOOK_HEADERS,
  verifyWebhookSignature,
} from '@cinema/shared-schemas/webhook';
import { HttpError } from '../../http/errors.js';
import { signQrTicket } from '../check-in/qr-signature.js';

/**
 * Nghiệp vụ tiếp nhận Webhook thanh toán ký HMAC-SHA256 chống phát lại (Task #30):
 * 1. Xác thực chữ ký HMAC-SHA256 trên `rawBody` nguyên bản (dùng `timingSafeEqual`, cửa sổ 5 phút).
 * 2. Kiểm chứng payload bằng Zod 4 và đối chiếu `payload.eventId === x-webhook-event-id`.
 * 3. Trong 1 giao dịch CSDL nguyên tử: chèn `event_id` vào `processed_webhook_events`
 *    (`ON CONFLICT DO NOTHING`) để bảo đảm idempotency tuyệt đối, đồng thời cập nhật trạng thái `bookings`.
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {string} deps.secret
 * @param {number} [deps.toleranceSeconds=300]
 * @param {import('pino').Logger} [deps.logger]
 * @param {() => Date} [deps.now]
 * @param {(booking: object) => Promise<void> | void} [deps.onBookingConfirmed]
 * @param {(info: object) => Promise<void> | void} [deps.onLatePaymentRefunded]
 * @param {ReturnType<import('../../clients/payment-client.js').createPaymentClient>} [deps.paymentClient]
 * @param {string} [deps.qrHmacSecret]
 * @param {(event: { showtimeId: string, reason: string, seatIds?: string[] }) => void} [deps.onSeatsChanged]
 */
export function createPaymentWebhookService({
  db,
  secret,
  toleranceSeconds = DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
  logger,
  now = () => new Date(),
  onBookingConfirmed,
  onLatePaymentRefunded,
  onSeatsChanged,
  paymentClient,
  qrHmacSecret,
}) {
  return {
    async handlePaymentWebhook({ rawBody, headers, parsedBody }) {
      const eventIdHeader = headers?.[WEBHOOK_HEADERS.EVENT_ID];
      const timestampHeader = headers?.[WEBHOOK_HEADERS.TIMESTAMP];
      const signatureHeader = headers?.[WEBHOOK_HEADERS.SIGNATURE];

      const currentTime = now();
      if (!Buffer.isBuffer(rawBody)) {
        throw new HttpError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Thiếu nội dung raw body để xác thực chữ ký webhook');
      }

      const verification = verifyWebhookSignature({
        secret,
        timestamp: timestampHeader,
        eventId: eventIdHeader,
        rawBody,
        signature: signatureHeader,
        nowSeconds: Math.floor(currentTime.getTime() / 1000),
        toleranceSeconds,
      });

      if (!verification.ok) {
        if (verification.reason === 'TIMESTAMP_EXPIRED') {
          throw new HttpError(
            401,
            'WEBHOOK_TIMESTAMP_EXPIRED',
            'Timestamp của webhook vượt quá cửa sổ thời gian cho phép',
          );
        }
        if (verification.reason === 'HEADERS_INVALID') {
          throw new HttpError(401, 'WEBHOOK_HEADERS_INVALID', 'Thiếu hoặc sai định dạng header xác thực webhook');
        }
        throw new HttpError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Chữ ký HMAC-SHA256 của webhook không hợp lệ');
      }

      const parsed = PaymentWebhookPayloadSchema.safeParse(parsedBody);
      if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => ({
          field: issue.path.length > 0 ? issue.path.join('.') : 'body',
          message: issue.message,
        }));
        throw new HttpError(422, 'VALIDATION_ERROR', 'Dữ liệu webhook không hợp lệ', details);
      }

      const payload = parsed.data;
      if (payload.eventId !== verification.eventId) {
        throw new HttpError(422, 'WEBHOOK_EVENT_ID_MISMATCH', 'eventId trong payload không khớp header webhook', [
          { field: 'eventId', message: 'eventId phải khớp header x-webhook-event-id' },
        ]);
      }

      let confirmedBooking = null;
      let latePaymentContext = null;
      let seatChangeEvent = null;

      const result = await db.transaction(async (trx) => {
        const insertedEvents = await trx('processed_webhook_events')
          .insert({
            event_id: payload.eventId,
            received_at: currentTime,
          })
          .onConflict('event_id')
          .ignore()
          .returning(['event_id']);

        // Idempotent: sự kiện đã được xử lý trước đó -> trả 200 OK ngay, không cập nhật lại hay gửi email trùng
        if (insertedEvents.length === 0) {
          getLogger(logger)?.info(
            { eventId: payload.eventId, bookingCode: payload.bookingCode },
            'Bỏ qua sự kiện webhook trùng lặp (idempotent)',
          );
          return {
            received: true,
            duplicate: true,
            eventId: payload.eventId,
            bookingStatus: null,
          };
        }

        const booking = await trx('bookings')
          .where({ booking_code: payload.bookingCode })
          .forUpdate()
          .first(
            'id',
            'booking_code',
            'showtime_id',
            'status',
            'total_amount_vnd',
            'customer_email',
            'customer_name',
            'checked_in_at',
          );

        if (!booking) {
          if (payload.eventType === 'payment.succeeded') {
            latePaymentContext = {
              bookingCode: payload.bookingCode,
              transactionId: payload.transactionId,
              amountVnd: payload.amountVnd,
              previousStatus: null,
              customerEmail: null,
              customerName: null,
              eventId: payload.eventId,
              reason: 'LATE_PAYMENT_BOOKING_NOT_FOUND',
            };
            getLogger(logger)?.warn(
              {
                eventId: payload.eventId,
                eventType: payload.eventType,
                bookingCode: payload.bookingCode,
                transactionId: payload.transactionId,
                amountVnd: payload.amountVnd,
              },
              'Thanh toán thành công nhưng không tìm thấy đơn đặt vé tương ứng, cần hoàn tiền',
            );
          } else {
            getLogger(logger)?.warn(
              {
                eventId: payload.eventId,
                eventType: payload.eventType,
                bookingCode: payload.bookingCode,
                transactionId: payload.transactionId,
              },
              'Nhận webhook hợp lệ nhưng không tìm thấy đơn đặt vé tương ứng',
            );
          }
          return {
            received: true,
            duplicate: false,
            eventId: payload.eventId,
            bookingStatus: null,
          };
        }

        let nextStatus = booking.status;
        let warningLog = null;

        if (payload.eventType === 'payment.succeeded') {
          if (booking.status === 'pending_payment') {
            if (payload.amountVnd !== Number(booking.total_amount_vnd)) {
              throw new HttpError(
                422,
                'WEBHOOK_AMOUNT_MISMATCH',
                'Số tiền thanh toán trong webhook không khớp tổng tiền đơn đặt vé',
                [{ field: 'amountVnd', message: 'amountVnd không khớp total_amount_vnd của đơn đặt vé' }],
              );
            }
            await trx('bookings').where({ id: booking.id }).update({ status: 'confirmed' });
            const bookedSeatIds = await trx('booking_seats')
              .where({ booking_id: booking.id, is_active: true })
              .pluck('seat_id');
            if (bookedSeatIds.length > 0) {
              await trx('seat_holds')
                .where({ showtime_id: booking.showtime_id })
                .whereIn('seat_id', bookedSeatIds)
                .del();
            }
            nextStatus = 'confirmed';
            const qrPayload = qrHmacSecret
              ? signQrTicket({
                  bookingCode: booking.booking_code,
                  showtimeId: booking.showtime_id,
                  secret: qrHmacSecret,
                }).qrPayload
              : null;
            confirmedBooking = {
              id: booking.id,
              bookingCode: booking.booking_code,
              showtimeId: booking.showtime_id,
              totalAmountVnd: Number(booking.total_amount_vnd),
              customerEmail: booking.customer_email,
              customerName: booking.customer_name,
              qrPayload,
              eventId: payload.eventId,
            };
            seatChangeEvent = {
              showtimeId: booking.showtime_id,
              reason: 'booking_confirmed',
              seatIds: bookedSeatIds,
            };
          } else if (booking.status === 'confirmed') {
            warningLog = {
              meta: {
                eventId: payload.eventId,
                eventType: payload.eventType,
                bookingCode: payload.bookingCode,
                transactionId: payload.transactionId,
                amountVnd: payload.amountVnd,
                expectedAmountVnd: Number(booking.total_amount_vnd),
                previousStatus: booking.status,
                nextStatus,
              },
              message:
                payload.amountVnd !== Number(booking.total_amount_vnd)
                  ? 'Nhận webhook payment.succeeded trùng khi đơn đã xác nhận và lệch số tiền'
                  : 'Nhận webhook payment.succeeded trùng cho đơn đã xác nhận trước đó',
            };
          } else {
            latePaymentContext = {
              bookingCode: booking.booking_code,
              transactionId: payload.transactionId,
              amountVnd: payload.amountVnd,
              previousStatus: booking.status,
              customerEmail: booking.customer_email,
              customerName: booking.customer_name,
              eventId: payload.eventId,
              reason:
                booking.status === 'cancelled' ? 'LATE_PAYMENT_BOOKING_CANCELLED' : 'LATE_PAYMENT_BOOKING_EXPIRED',
            };
            warningLog = {
              meta: {
                eventId: payload.eventId,
                eventType: payload.eventType,
                bookingCode: payload.bookingCode,
                transactionId: payload.transactionId,
                amountVnd: payload.amountVnd,
                previousStatus: booking.status,
                nextStatus,
              },
              message: 'Thanh toán thành công nhưng đơn không ở trạng thái chờ thanh toán, cần hoàn tiền',
            };
          }
        } else if (payload.eventType === 'payment.failed' && booking.status === 'pending_payment') {
          await trx('bookings').where({ id: booking.id }).update({ status: 'expired' });
          await trx('booking_seats').where({ booking_id: booking.id, is_active: true }).update({ is_active: false });
          nextStatus = 'expired';
          seatChangeEvent = { showtimeId: booking.showtime_id, reason: 'booking_released' };
        } else if (payload.eventType === 'payment.refunded') {
          if (booking.status === 'confirmed' && !booking.checked_in_at) {
            await trx('bookings').where({ id: booking.id }).update({ status: 'cancelled' });
            await trx('booking_seats').where({ booking_id: booking.id, is_active: true }).update({ is_active: false });
            nextStatus = 'cancelled';
            seatChangeEvent = { showtimeId: booking.showtime_id, reason: 'booking_released' };
          } else if (booking.status === 'confirmed' && booking.checked_in_at) {
            warningLog = {
              meta: {
                eventId: payload.eventId,
                eventType: payload.eventType,
                bookingCode: payload.bookingCode,
                transactionId: payload.transactionId,
                checkedInAt: booking.checked_in_at,
                previousStatus: booking.status,
                nextStatus,
              },
              message: 'Nhận webhook hoàn tiền cho đơn đã soát vé tại rạp, cần đối soát thủ công',
            };
          } else {
            warningLog = {
              meta: {
                eventId: payload.eventId,
                eventType: payload.eventType,
                bookingCode: payload.bookingCode,
                transactionId: payload.transactionId,
                previousStatus: booking.status,
                nextStatus,
              },
              message: 'Nhận webhook hoàn tiền nhưng đơn không ở trạng thái đã xác nhận',
            };
          }
        }

        if (warningLog) {
          getLogger(logger)?.warn(warningLog.meta, warningLog.message);
        } else {
          getLogger(logger)?.info(
            {
              eventId: payload.eventId,
              eventType: payload.eventType,
              bookingCode: payload.bookingCode,
              transactionId: payload.transactionId,
              previousStatus: booking.status,
              nextStatus,
            },
            'Đã xử lý webhook thanh toán thành công',
          );
        }

        return {
          received: true,
          duplicate: false,
          eventId: payload.eventId,
          bookingStatus: nextStatus,
        };
      });

      if (seatChangeEvent && typeof onSeatsChanged === 'function') {
        try {
          onSeatsChanged(seatChangeEvent);
        } catch (err) {
          getLogger(logger)?.warn(
            { eventId: payload.eventId, showtimeId: seatChangeEvent.showtimeId, err: err?.message },
            'Lỗi phát sự kiện realtime cập nhật ghế sau webhook thanh toán',
          );
        }
      }

      if (confirmedBooking && typeof onBookingConfirmed === 'function') {
        try {
          await onBookingConfirmed(confirmedBooking);
        } catch (err) {
          getLogger(logger)?.error(
            { eventId: payload.eventId, bookingCode: payload.bookingCode, err: err?.message },
            'Lỗi hậu xử lý sau khi xác nhận đơn từ webhook thanh toán',
          );
        }
      }

      if (latePaymentContext) {
        let refunded = false;
        if (paymentClient && typeof paymentClient.refund === 'function') {
          try {
            await paymentClient.refund(latePaymentContext.transactionId, {
              reason: latePaymentContext.reason,
              idempotencyKey: `late-refund:${latePaymentContext.eventId}`,
            });
            refunded = true;
            getLogger(logger)?.info(
              {
                eventId: latePaymentContext.eventId,
                bookingCode: latePaymentContext.bookingCode,
                transactionId: latePaymentContext.transactionId,
                reason: latePaymentContext.reason,
              },
              'Đã kích hoạt hoàn tiền tự động cho giao dịch thanh toán về muộn (Late Payment)',
            );
          } catch (err) {
            if (err?.code === 'PAYMENT_ALREADY_REFUNDED') {
              refunded = true;
            } else {
              getLogger(logger)?.error(
                {
                  eventId: latePaymentContext.eventId,
                  bookingCode: latePaymentContext.bookingCode,
                  transactionId: latePaymentContext.transactionId,
                  err: err?.message,
                },
                'Lỗi gọi hoàn tiền tự động cho giao dịch thanh toán về muộn (Late Payment)',
              );
            }
          }
        }

        if (typeof onLatePaymentRefunded === 'function') {
          try {
            await onLatePaymentRefunded({
              ...latePaymentContext,
              refunded,
              reconciliationRequired: !refunded,
            });
          } catch (err) {
            getLogger(logger)?.error(
              {
                eventId: latePaymentContext.eventId,
                bookingCode: latePaymentContext.bookingCode,
                err: err?.message,
              },
              'Lỗi gửi thông báo hoàn tiền cho khách hàng (Late Payment)',
            );
          }
        }
      }

      return result;
    },
  };
}
