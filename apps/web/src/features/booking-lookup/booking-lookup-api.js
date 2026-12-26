import { apiRequest } from '@/lib/api-client';

/**
 * Gọi API tra cứu vé bằng mã đặt chỗ và email đặt vé (`POST /api/v1/bookings/lookup`).
 * Gửi qua JSON body để email không xuất hiện trên URL và access log.
 *
 * @param {{ bookingCode: string, email: string, signal?: AbortSignal }} params
 */
export async function lookupBookingByCode({ bookingCode, email, signal }) {
  const response = await apiRequest('/bookings/lookup', {
    method: 'POST',
    body: { bookingCode, email },
    signal,
  });
  return response?.data ?? null;
}
