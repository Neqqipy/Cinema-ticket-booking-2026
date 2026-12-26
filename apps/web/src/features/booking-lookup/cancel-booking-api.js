import { apiRequest } from '@/lib/api-client';

/**
 * Gọi API hủy vé theo chính sách thời gian trước giờ chiếu (`POST /api/v1/bookings/cancel`).
 * - Customer đăng nhập: `apiRequest` tự đính kèm `Authorization: Bearer`.
 * - Guest Checkout: truyền kèm `email` để xác minh quyền sở hữu.
 *
 * @param {{ bookingCode: string, email?: string, reason?: string }} params
 */
export async function cancelBookingRequest({ bookingCode, email, reason }) {
  const body = { bookingCode };
  if (email) {
    body.email = email;
  }
  if (typeof reason === 'string' && reason.trim()) {
    body.reason = reason.trim();
  }
  const response = await apiRequest('/bookings/cancel', {
    method: 'POST',
    body,
  });
  return response?.data ?? null;
}

/** Kiểm tra nhanh ở UI xem đơn có đủ điều kiện hiển thị nút Hủy vé hay không (server luôn kiểm chứng lại BR-05). */
export function canShowCancelAction(booking) {
  return Boolean(booking && booking.status === 'confirmed' && !booking.checkedInAt);
}
