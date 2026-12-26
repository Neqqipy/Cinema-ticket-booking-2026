import { apiRequest } from '@/lib/api-client';

export const MY_BOOKINGS_PAGE_SIZE = 10;

const STATUS_QUERY = {
  confirmed: { status: 'confirmed', checkedIn: false },
  checked_in: { checkedIn: true },
  cancelled: { status: 'cancelled' },
};

/** Lịch sử đặt vé của tài khoản đang đăng nhập (`GET /api/v1/bookings/me`). */
export async function fetchMyBookings({ page, status, signal }) {
  const response = await apiRequest('/bookings/me', {
    query: { page, pageSize: MY_BOOKINGS_PAGE_SIZE, ...STATUS_QUERY[status] },
    signal,
  });
  return { bookings: response?.data ?? [], meta: response?.meta ?? { page, total: 0, totalPages: 0 } };
}
