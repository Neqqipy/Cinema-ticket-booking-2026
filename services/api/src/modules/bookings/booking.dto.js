import { maskEmail, maskPhone } from './pii-mask.js';

function toIsoString(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Chuyển kết quả tạo đơn đặt vé thành DTO chuẩn `camelCase` cho HTTP response.
 */
export function toBookingDto({ booking, tickets, concessions, ticketsTotalVnd, concessionsTotalVnd, payment }) {
  return {
    id: booking.id,
    bookingCode: booking.booking_code,
    userId: booking.user_id ?? null,
    showtimeId: booking.showtime_id,
    customerName: booking.customer_name,
    customerEmail: booking.customer_email,
    customerPhone: booking.customer_phone ?? null,
    status: booking.status,
    tickets: tickets.map((item) => ({
      seatId: item.seatId,
      rowLabel: item.rowLabel,
      seatNumber: Number(item.seatNumber),
      seatCode: `${item.rowLabel}${item.seatNumber}`,
      seatType: item.seatType,
      coupleGroup: item.coupleGroup ?? null,
      priceVnd: Number(item.priceVnd),
    })),
    concessions: concessions.map((item) => ({
      concessionId: item.concessionId,
      code: item.code,
      name: item.name,
      quantity: Number(item.quantity),
      unitPriceVnd: Number(item.unitPriceVnd),
      lineTotalVnd: Number(item.lineTotalVnd),
    })),
    ticketsTotalVnd: Number(ticketsTotalVnd),
    concessionsTotalVnd: Number(concessionsTotalVnd),
    totalAmountVnd: Number(booking.total_amount_vnd),
    payment: {
      id: payment.id,
      status: payment.status,
      amountVnd: Number(payment.amountVnd),
      checkoutUrl: payment.checkoutUrl,
    },
    createdAt: toIsoString(booking.created_at),
  };
}

/**
 * Chuyển kết quả tra cứu vé theo mã đặt chỗ thành DTO đã che bớt PII (Issue #40).
 * Tuyệt đối không trả `userId`, `customerEmail` thô hay `customerPhone` thô.
 */
export function toBookingLookupDto({ booking, tickets, concessions, qrPayload }) {
  const mappedTickets = tickets.map((item) => ({
    seatId: item.seatId,
    rowLabel: item.rowLabel,
    seatNumber: Number(item.seatNumber),
    seatCode: `${item.rowLabel}${item.seatNumber}`,
    seatType: item.seatType,
    coupleGroup: item.coupleGroup ?? null,
    priceVnd: Number(item.priceVnd),
  }));
  const mappedConcessions = concessions.map((item) => {
    const quantity = Number(item.quantity);
    const unitPriceVnd = Number(item.unitPriceVnd);
    return {
      concessionId: item.concessionId,
      code: item.code,
      name: item.name,
      quantity,
      unitPriceVnd,
      lineTotalVnd: quantity * unitPriceVnd,
    };
  });
  const ticketsTotalVnd = mappedTickets.reduce((sum, item) => sum + item.priceVnd, 0);
  const concessionsTotalVnd = mappedConcessions.reduce((sum, item) => sum + item.lineTotalVnd, 0);

  return {
    bookingCode: booking.booking_code,
    status: booking.status,
    customer: {
      name: booking.customer_name,
      emailMasked: maskEmail(booking.customer_email),
      phoneMasked: maskPhone(booking.customer_phone),
    },
    showtime: {
      id: booking.showtime_id,
      startsAt: toIsoString(booking.showtime_starts_at),
      endsAt: toIsoString(booking.showtime_ends_at),
      format: booking.showtime_format,
      status: booking.showtime_status,
      movie: {
        id: booking.movie_id,
        slug: booking.movie_slug,
        title: booking.movie_title,
        posterUrl: booking.movie_poster_url ?? null,
        ageRating: booking.movie_age_rating,
        durationMinutes: Number(booking.movie_duration_minutes),
      },
      cinema: {
        id: booking.cinema_id,
        name: booking.cinema_name,
        address: booking.cinema_address,
        city: booking.cinema_city,
      },
      auditorium: {
        id: booking.auditorium_id,
        name: booking.auditorium_name,
      },
    },
    tickets: mappedTickets,
    concessions: mappedConcessions,
    ticketsTotalVnd,
    concessionsTotalVnd,
    totalAmountVnd: Number(booking.total_amount_vnd),
    qrPayload: qrPayload ?? null,
    checkedInAt: booking.checked_in_at ? toIsoString(booking.checked_in_at) : null,
    createdAt: toIsoString(booking.created_at),
  };
}
