import { useQuery } from '@tanstack/react-query';
import { fetchShowtimeSeats } from '@/features/booking/seat-map-api';

export const DEFAULT_SEAT_POLL_INTERVAL_MS = 3000;
const STOP_POLL_STATUSES = new Set([401, 403, 404, 429]);

export function showtimeSeatsQueryKey(showtimeId) {
  return ['showtime-seats', showtimeId];
}

/**
 * Hook TanStack Query polling trạng thái ghế trực tiếp của một suất chiếu.
 * Tự động dừng polling khi tab ẩn (`refetchIntervalInBackground: false`), dừng khi gặp lỗi 401/403/404/429
 * và chỉ giữ `placeholderData` trong cùng một `showtimeId`.
 */
export function useShowtimeSeats(
  showtimeId,
  { holdToken, refetchInterval = DEFAULT_SEAT_POLL_INTERVAL_MS, enabled = true, fetchImpl } = {},
) {
  return useQuery({
    queryKey: [...showtimeSeatsQueryKey(showtimeId), holdToken ?? null],
    queryFn: ({ signal }) => fetchShowtimeSeats(showtimeId, { holdToken, signal, fetchImpl }),
    enabled: Boolean(showtimeId) && enabled,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey?.[1] === showtimeId ? previousData : undefined,
    refetchInterval: (query) => {
      const status = query.state.error?.status;
      if (status && STOP_POLL_STATUSES.has(status)) {
        return false;
      }
      return refetchInterval;
    },
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
}
