import { TICKET_QR_CID } from '../mail/qr-image.js';
import { renderRows, renderTextRows, ticketRows } from './booking-details.js';
import { formatVnd } from './format.js';
import { layout, markup } from './html.js';

/**
 * Dựng email vé điện tử. Ảnh QR tham chiếu `cid:ticket-qr`, bên gọi phải đính kèm `createQrAttachment`.
 *
 * @param {{ customerName: string, bookingCode: string, totalAmountVnd: number, ticket?: object }} data
 * @returns {{ subject: string, html: string, text: string }}
 */
export function renderBookingConfirmation({ customerName, bookingCode, totalAmountVnd, ticket }) {
  const subject = `Vé điện tử CinemaVN - Mã đặt chỗ ${bookingCode}`;
  const rows = [['Mã đặt chỗ', bookingCode], ...ticketRows(ticket), ['Tổng tiền', formatVnd(totalAmountVnd)]];
  const guide = 'Đưa mã QR hoặc đọc mã đặt chỗ cho nhân viên soát vé khi vào rạp. Không chia sẻ mã này cho người khác.';

  const body = markup`<p style="margin:0 0 16px;">Xin chào <strong>${customerName}</strong>,</p>
<p style="margin:0 0 16px;">Bạn đã đặt vé và thanh toán thành công. Thông tin vé của bạn:</p>
${renderRows(rows)}
<p style="margin:24px 0 8px;text-align:center;">
<img src="cid:${TICKET_QR_CID}" width="240" height="240" alt="Mã QR soát vé của đơn ${bookingCode}" style="display:inline-block;width:240px;height:240px;border:0;">
</p>
<p style="margin:0;text-align:center;color:#71717a;">${guide}</p>`;

  const text = [
    `Xin chào ${customerName},`,
    '',
    'Bạn đã đặt vé và thanh toán thành công. Thông tin vé của bạn:',
    ...renderTextRows(rows),
    '',
    'Mã QR soát vé nằm trong ảnh đính kèm.',
    guide,
  ].join('\n');

  return { subject, html: layout({ title: subject, preheader: `Mã đặt chỗ ${bookingCode}`, body }), text };
}
