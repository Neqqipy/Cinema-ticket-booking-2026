import { renderRows, renderTextRows, ticketRows } from './booking-details.js';
import { formatVnd } from './format.js';
import { layout, markup } from './html.js';

const LATE_PAYMENT_REASONS = {
  LATE_PAYMENT_BOOKING_EXPIRED:
    'Khoản thanh toán của bạn đến sau khi thời gian giữ ghế đã hết, nên đơn đặt vé không còn hiệu lực.',
  LATE_PAYMENT_BOOKING_CANCELLED: 'Khoản thanh toán của bạn đến sau khi đơn đặt vé đã bị hủy.',
};
const DEFAULT_LATE_PAYMENT_REASON = 'Đơn đặt vé không còn hiệu lực khi hệ thống nhận được khoản thanh toán của bạn.';

function refundStatus(refunded) {
  return refunded
    ? 'Khoản tiền đã được hoàn về phương thức thanh toán ban đầu.'
    : 'Yêu cầu hoàn tiền đang được xử lý. Vui lòng giữ lại mã đặt chỗ để đối chiếu khi cần hỗ trợ.';
}

function renderNotice({ subject, customerName, intro, rows, closing }) {
  const body = markup`<p style="margin:0 0 16px;">Xin chào <strong>${customerName}</strong>,</p>
<p style="margin:0 0 16px;">${intro}</p>
${renderRows(rows)}
<p style="margin:0;">${closing}</p>`;
  const text = [`Xin chào ${customerName},`, '', intro, ...renderTextRows(rows), '', closing].join('\n');
  return { subject, html: layout({ title: subject, preheader: intro, body }), text };
}

/**
 * Email xác nhận khách đã hủy vé.
 *
 * @param {{ customerName: string, bookingCode: string, refundAmountVnd: number, refunded: boolean, ticket?: object }} data
 */
export function renderBookingCancelled({ customerName, bookingCode, refundAmountVnd, refunded, ticket }) {
  return renderNotice({
    subject: `Xác nhận hủy vé CinemaVN - Mã đặt chỗ ${bookingCode}`,
    customerName,
    intro: 'Vé của bạn đã được hủy theo yêu cầu. Mã QR của vé này không còn dùng được để vào rạp.',
    rows: [['Mã đặt chỗ', bookingCode], ...ticketRows(ticket), ['Số tiền hoàn', formatVnd(refundAmountVnd)]],
    closing: refundAmountVnd > 0 ? refundStatus(refunded) : 'Đơn này không có khoản tiền nào cần hoàn lại.',
  });
}

/**
 * Email hoàn tiền khi thanh toán thành công nhưng đơn đã hết hạn hoặc đã hủy (Late Payment).
 *
 * @param {{ customerName: string, bookingCode: string, amountVnd: number, reason: string, refunded: boolean }} data
 */
export function renderBookingRefunded({ customerName, bookingCode, amountVnd, reason, refunded }) {
  return renderNotice({
    subject: `Thông báo hoàn tiền CinemaVN - Mã đặt chỗ ${bookingCode}`,
    customerName,
    intro: `${LATE_PAYMENT_REASONS[reason] ?? DEFAULT_LATE_PAYMENT_REASON} Bạn chưa được xuất vé cho đơn này.`,
    rows: [
      ['Mã đặt chỗ', bookingCode],
      ['Số tiền hoàn', formatVnd(amountVnd)],
    ],
    closing: refundStatus(refunded),
  });
}
