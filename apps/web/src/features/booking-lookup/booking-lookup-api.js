import { apiRequest } from '@/lib/api-client';

/**
 * Gọi API tra cứu vé bằng mã đặt chỗ cho khách vãng lai (`GET /api/v1/bookings/lookup`).
 *
 * @param {{ bookingCode: string, signal?: AbortSignal }} params
 */
export async function lookupBookingByCode({ bookingCode, signal }) {
  const response = await apiRequest('/bookings/lookup', {
    method: 'GET',
    query: { bookingCode },
    signal,
  });
  return response?.data ?? null;
}
