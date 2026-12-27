import { apiRequest } from '@/lib/api-client';

/** Ngưỡng thời gian tối thiểu trước giờ chiếu cho phép hủy vé (BR-05: 120 phút = 2 giờ). */
export const BOOKING_CANCEL_MIN_MINUTES_DEFAULT = 120;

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

/**
 * Kiểm tra ở UI xem đơn có đủ điều kiện hiển thị nút Hủy vé hay không (server luôn kiểm chứng lại BR-05):
 * - Đơn ở trạng thái `confirmed`, chưa soát vé (`checkedInAt == null`).
 * - Thời điểm chiếu (`showtime.startsAt`) còn cách hiện tại tối thiểu `minMinutes` phút (mặc định 120 phút).
 *
 * @param {object | null | undefined} booking
 * @param {Date | number} [now]
 * @param {number} [minMinutes=BOOKING_CANCEL_MIN_MINUTES_DEFAULT]
 */
export function canShowCancelAction(booking, now = new Date(), minMinutes = BOOKING_CANCEL_MIN_MINUTES_DEFAULT) {
  if (!booking || booking.status !== 'confirmed' || booking.checkedInAt) {
    return false;
  }
  const startsAtRaw = booking.showtime?.startsAt;
  if (!startsAtRaw) {
    return false;
  }
  const startsAtMs = new Date(startsAtRaw).getTime();
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(startsAtMs) || !Number.isFinite(nowMs)) {
    return false;
  }
  return startsAtMs - nowMs >= minMinutes * 60_000;
}
