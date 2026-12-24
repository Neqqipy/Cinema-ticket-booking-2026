import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchShowtimeSeats } from '@/features/booking/seat-map-api';

export const DEFAULT_SEAT_POLL_INTERVAL_MS = 3000;

export function showtimeSeatsQueryKey(showtimeId) {
  return ['showtime-seats', showtimeId];
}

/**
 * Hook TanStack Query polling trạng thái ghế trực tiếp của một suất chiếu.
 * Tự động dừng polling khi tab ẩn (`refetchIntervalInBackground: false`) và làm mới ngay khi quay lại tab.
 */
export function useShowtimeSeats(
  showtimeId,
  { holdToken, refetchInterval = DEFAULT_SEAT_POLL_INTERVAL_MS, enabled = true, fetchImpl } = {},
) {
  return useQuery({
    queryKey: [...showtimeSeatsQueryKey(showtimeId), holdToken ?? null],
    queryFn: ({ signal }) => fetchShowtimeSeats(showtimeId, { holdToken, signal, fetchImpl }),
    enabled: Boolean(showtimeId) && enabled,
    placeholderData: keepPreviousData,
    refetchInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
}
