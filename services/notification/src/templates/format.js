const dateTimeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const vndFormat = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

/** Giờ chiếu theo giờ Việt Nam, ví dụ `19:30, Thứ Bảy, 26/12/2026`. */
export function formatShowtime(isoDateTime) {
  const parts = Object.fromEntries(
    dateTimeFormat.formatToParts(new Date(isoDateTime)).map(({ type, value }) => [type, value]),
  );
  return `${parts.hour}:${parts.minute}, ${parts.weekday}, ${parts.day}/${parts.month}/${parts.year}`;
}

/** Số tiền VND, ví dụ `279.000 ₫`. */
export function formatVnd(amount) {
  return vndFormat.format(amount);
}
