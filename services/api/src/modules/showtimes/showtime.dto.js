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
 * DTO suất chiếu trả về client theo danh sách cột được phép (whitelist) và chuẩn `camelCase`.
 */
export function toShowtimeDto(row) {
  return {
    id: row.id,
    movieId: row.movie_id,
    auditoriumId: row.auditorium_id,
    cinemaId: row.cinema_id,
    startsAt: toIsoUtc(row.starts_at),
    endsAt: toIsoUtc(row.ends_at),
    format: row.format,
    status: row.status,
    createdAt: toIsoUtc(row.created_at),
    updatedAt: toIsoUtc(row.updated_at),
  };
}

/**
 * DTO đơn đặt chỗ thuộc suất chiếu / cụm rạp dành cho Manager và Admin.
 *
 * @param {Record<string, any>} row
 * @param {string[]} [seats]
 */
export function toShowtimeBookingDto(row, seats = []) {
  return {
    id: row.id,
    bookingCode: row.booking_code,
    showtimeId: row.showtime_id,
    cinemaId: row.cinema_id,
    auditoriumId: row.auditorium_id,
    auditoriumName: row.auditorium_name,
    movieId: row.movie_id,
    movieTitle: row.movie_title,
    showtimeStartsAt: toIsoUtc(row.showtime_starts_at),
    showtimeStatus: row.showtime_status,
    userId: row.user_id ?? null,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone ?? null,
    totalAmountVnd: Number(row.total_amount_vnd),
    status: row.status,
    seatCount: seats.length,
    seats,
    checkedInAt: toNullableIsoUtc(row.checked_in_at),
    createdAt: toIsoUtc(row.created_at),
    updatedAt: toIsoUtc(row.updated_at),
  };
}
