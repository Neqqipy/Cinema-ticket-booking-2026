import { getLogger } from '@cinema/observability';
import { loadBookingTicketDetails } from './booking-ticket-details.js';

/**
 * Gửi email vé điện tử sau khi đơn được xác nhận (`onBookingConfirmed` của webhook thanh toán).
 * Không nạp được chi tiết vé thì vẫn gửi email có mã đặt chỗ, tổng tiền và mã QR, vì khách cần QR để vào rạp.
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {ReturnType<import('../../clients/notification-client.js').createNotificationClient>} deps.notificationClient
 * @param {import('pino').Logger} [deps.logger]
 */
export function createTicketEmailSender({ db, notificationClient, logger }) {
  return async function sendTicketEmail(confirmed) {
    let ticket;
    try {
      ticket = (await loadBookingTicketDetails(db, confirmed.id)) ?? undefined;
    } catch (err) {
      getLogger(logger)?.error({ err, bookingCode: confirmed.bookingCode }, 'Không nạp được chi tiết vé cho email');
    }
    await notificationClient.sendBookingConfirmation({
      to: confirmed.customerEmail,
      customerName: confirmed.customerName,
      bookingCode: confirmed.bookingCode,
      totalAmountVnd: confirmed.totalAmountVnd,
      qrPayload: confirmed.qrPayload,
      ticket,
    });
  };
}
