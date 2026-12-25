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
