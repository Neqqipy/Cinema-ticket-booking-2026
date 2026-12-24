const vietnamDateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function toIsoUtc(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return new Date(value).toISOString();
}

function toNullableIsoUtc(value) {
  if (value === null || value === undefined) {
    return null;
  }
  return toIsoUtc(value);
}

/**
 * Định dạng thời điểm UTC sang chuỗi giờ Việt Nam (`Asia/Ho_Chi_Minh`) phục vụ thông báo lỗi soát vé.
 *
 * @param {Date | string} value
 */
export function formatVietnamDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  return vietnamDateTimeFormatter.format(date);
}

/**
 * Chuyển bản ghi vé vừa soát sang DTO chuẩn `camelCase` (lược bỏ email/SĐT thô để giảm lộ PII).
 *
 * @param {Record<string, any>} row
 * @param {string[]} [seats]
 * @param {Array<{ name: string, quantity: number }>} [concessions]
 */
export function toCheckInTicketDto(row, seats = [], concessions = []) {
  return {
    bookingId: row.id,
    bookingCode: row.booking_code,
    showtimeId: row.showtime_id,
    cinemaId: row.cinema_id,
    cinemaName: row.cinema_name,
    auditoriumId: row.auditorium_id,
    auditoriumName: row.auditorium_name,
    movieId: row.movie_id,
    movieTitle: row.movie_title,
    showtimeStartsAt: toIsoUtc(row.showtime_starts_at),
    showtimeEndsAt: toIsoUtc(row.showtime_ends_at),
    showtimeStatus: row.showtime_status,
    customerName: row.customer_name,
    totalAmountVnd: Number(row.total_amount_vnd),
    status: row.status,
    seatCount: seats.length,
    seats,
    concessions: concessions.map((item) => ({
      name: item.name,
      quantity: Number(item.quantity),
    })),
    checkedInAt: toIsoUtc(row.checked_in_at),
    checkedInBy: row.checked_in_by,
    checkedInByName: row.checked_in_by_name ?? null,
  };
}

/**
 * Chuyển bản ghi khán giả trong danh sách suất chiếu sang DTO cho Staff/Manager/Admin.
 * Không xuất email/SĐT thô vì quầy soát vé chỉ cần mã đặt chỗ, tên, ghế và trạng thái vào rạp.
 *
 * @param {Record<string, any>} row
 * @param {string[]} [seats]
 */
export function toAttendeeItemDto(row, seats = []) {
  return {
    bookingId: row.id,
    bookingCode: row.booking_code,
    showtimeId: row.showtime_id,
    customerName: row.customer_name,
    totalAmountVnd: Number(row.total_amount_vnd),
    status: row.status,
    seatCount: seats.length,
    seats,
    checkedInAt: toNullableIsoUtc(row.checked_in_at),
    checkedInBy: row.checked_in_by ?? null,
    checkedInByName: row.checked_in_by_name ?? null,
    createdAt: toIsoUtc(row.created_at),
  };
}

/**
 * Chuyển hàng thống kê gộp sang object `summary` số nguyên không âm.
 *
 * @param {Record<string, any> | undefined} row
 */
export function toAttendeeSummaryDto(row) {
  return {
    totalBookings: Number(row?.total_bookings ?? 0),
    totalConfirmed: Number(row?.total_confirmed ?? 0),
    checkedInCount: Number(row?.checked_in_count ?? 0),
    pendingCheckInCount: Number(row?.pending_check_in_count ?? 0),
    totalSeatsConfirmed: Number(row?.total_seats_confirmed ?? 0),
    checkedInSeatsCount: Number(row?.checked_in_seats_count ?? 0),
  };
}
