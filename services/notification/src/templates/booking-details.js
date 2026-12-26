import { formatShowtime } from './format.js';
import { markup, safe } from './html.js';

/**
 * Các dòng thông tin vé dùng chung cho email vé điện tử và email hủy vé.
 * Trả về cặp `[nhãn, giá trị]` thô (chưa escape); `renderRows` mới là nơi escape.
 *
 * @param {import('zod').infer<typeof import('@cinema/shared-schemas/notification').ticketDetailsSchema>} [ticket]
 * @returns {Array<[string, string]>}
 */
export function ticketRows(ticket) {
  if (!ticket) return [];
  const rows = [
    ['Phim', ticket.movieTitle],
    ['Rạp', ticket.cinemaAddress ? `${ticket.cinemaName} - ${ticket.cinemaAddress}` : ticket.cinemaName],
    ['Phòng chiếu', ticket.auditoriumName],
    ['Giờ chiếu', formatShowtime(ticket.startsAt)],
    ['Ghế', ticket.seats.join(', ')],
  ];
  if (ticket.concessions?.length > 0) {
    rows.push(['Combo', ticket.concessions.map(({ name, quantity }) => `${quantity} x ${name}`).join(', ')]);
  }
  return rows;
}

/** Bảng nhãn - giá trị trong HTML email. */
export function renderRows(rows) {
  const cells = rows.map(
    ([label, value]) => markup`<tr>
<td style="padding:8px 12px 8px 0;color:#71717a;vertical-align:top;white-space:nowrap;">${label}</td>
<td style="padding:8px 0;font-weight:bold;">${value}</td>
</tr>`,
  );
  return safe(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-top:1px solid #e4e4e7;border-bottom:1px solid #e4e4e7;">\n${cells.join('\n')}\n</table>`,
  );
}

/** Cùng nội dung với `renderRows` cho bản text thuần. */
export function renderTextRows(rows) {
  return rows.map(([label, value]) => `${label}: ${value}`);
}
