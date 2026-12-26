/**
 * Nạp chi tiết vé cho email vé điện tử và email hủy vé, đúng dạng `ticketDetailsSchema`
 * (`@cinema/shared-schemas/notification`). Đọc cả ghế `is_active = false` vì ghế của đơn đã hủy đã được nhả.
 *
 * @param {import('knex').Knex} db Kết nối hoặc transaction
 * @param {string} bookingId
 * @returns {Promise<object | null>} `null` khi không có đơn
 */
export async function loadBookingTicketDetails(db, bookingId) {
  const booking = await db('bookings as b')
    .join('showtimes as s', 's.id', 'b.showtime_id')
    .join('movies as m', 'm.id', 's.movie_id')
    .join('auditoriums as a', 'a.id', 's.auditorium_id')
    .join('cinemas as c', 'c.id', 's.cinema_id')
    .where('b.id', bookingId)
    .first(
      'm.title as movie_title',
      'c.name as cinema_name',
      'c.address as cinema_address',
      'a.name as auditorium_name',
      's.starts_at',
    );
  if (!booking) return null;

  const seats = await db('booking_seats as bs')
    .join('seats as st', 'st.id', 'bs.seat_id')
    .where('bs.booking_id', bookingId)
    // Hàng AA đứng sau Z: so độ dài trước rồi mới so chữ.
    .orderByRaw('length(st.row_label), st.row_label, st.seat_number')
    .select('st.row_label', 'st.seat_number');
  const concessions = await db('booking_concessions as bc')
    .join('concessions as c', 'c.id', 'bc.concession_id')
    .where('bc.booking_id', bookingId)
    .orderBy('c.name')
    .select('c.name', 'bc.quantity');

  return {
    movieTitle: booking.movie_title,
    cinemaName: booking.cinema_name,
    cinemaAddress: booking.cinema_address,
    auditoriumName: booking.auditorium_name,
    startsAt: booking.starts_at.toISOString(),
    seats: seats.map((seat) => `${seat.row_label}${seat.seat_number}`),
    concessions: concessions.map(({ name, quantity }) => ({ name, quantity })),
  };
}
