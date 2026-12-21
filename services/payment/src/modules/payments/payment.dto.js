/**
 * DTO giao dịch thanh toán (whitelist tường minh, camelCase theo quy ước REST API).
 */
export function toPaymentDto(row) {
  return {
    id: row.id,
    bookingCode: row.booking_code,
    amountVnd: Number(row.amount_vnd),
    status: row.status,
    providerRef: row.provider_ref ?? null,
    checkoutUrl: `/checkout/${row.id}`,
    paidAt: row.paid_at ?? null,
    refundedAt: row.refunded_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
