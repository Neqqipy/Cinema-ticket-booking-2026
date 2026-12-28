import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchShowtimeSeats } from '@/features/booking/seat-map-api';
import { subscribeShowtimeSeatsRealtime } from '@/features/booking/seat-realtime-client';

export const DEFAULT_SEAT_POLL_INTERVAL_MS = 3000;
export const CONNECTED_SAFETY_POLL_INTERVAL_MS = 30_000;
const STOP_POLL_STATUSES = new Set([401, 403, 404, 429]);

export function showtimeSeatsQueryKey(showtimeId) {
  return ['showtime-seats', showtimeId];
}

/**
 * Hook TanStack Query kết hợp WebSocket realtime và fallback polling cho sơ đồ ghế suất chiếu:
 * - Khi WebSocket kết nối ổn định (`connected`): cập nhật gần như tức thời qua sự kiện `seats.updated`,
 *   chỉ giữ nhịp polling chậm làm lớp bảo vệ an toàn.
 * - Khi mất kết nối WebSocket (`fallback`) hoặc môi trường không hỗ trợ WS: tự động đồng bộ bằng polling định kỳ.
 * - Tự động dừng polling khi tab ẩn (`refetchIntervalInBackground: false`), dừng khi gặp lỗi 401/403/404/429
 *   và chỉ giữ `placeholderData` trong cùng một `showtimeId`.
 */
export function useShowtimeSeats(
  showtimeId,
  {
    holdToken,
    refetchInterval = DEFAULT_SEAT_POLL_INTERVAL_MS,
    enabled = true,
    fetchImpl,
    realtime = true,
    WebSocketImpl,
  } = {},
) {
  const queryClient = useQueryClient();
  const isTestWithoutCustomWs = import.meta.env?.MODE === 'test' && !WebSocketImpl;
  const shouldConnectRealtime = Boolean(showtimeId) && enabled && realtime && !isTestWithoutCustomWs;

  const [realtimeStatus, setRealtimeStatus] = useState(() => (shouldConnectRealtime ? 'connecting' : 'fallback'));

  useEffect(() => {
    if (!shouldConnectRealtime) {
      return undefined;
    }

    return subscribeShowtimeSeatsRealtime({
      showtimeId,
      WebSocketImpl,
      onStatusChange: (nextStatus) => setRealtimeStatus(nextStatus),
      onUpdate: () => {
        queryClient.invalidateQueries({ queryKey: showtimeSeatsQueryKey(showtimeId) });
      },
    });
  }, [shouldConnectRealtime, showtimeId, WebSocketImpl, queryClient]);

  const activeRealtimeStatus = shouldConnectRealtime ? realtimeStatus : 'fallback';

  const effectiveRefetchInterval =
    activeRealtimeStatus === 'connected' && typeof refetchInterval === 'number' && refetchInterval > 0
      ? Math.max(refetchInterval, CONNECTED_SAFETY_POLL_INTERVAL_MS)
      : refetchInterval;

  const query = useQuery({
    queryKey: [...showtimeSeatsQueryKey(showtimeId), holdToken ?? null],
    queryFn: ({ signal }) => fetchShowtimeSeats(showtimeId, { holdToken, signal, fetchImpl }),
    enabled: Boolean(showtimeId) && enabled,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey?.[1] === showtimeId ? previousData : undefined,
    refetchInterval: (currentQuery) => {
      const status = currentQuery.state.error?.status;
      if (status && STOP_POLL_STATUSES.has(status)) {
        return false;
      }
      return effectiveRefetchInterval;
    },
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  return {
    ...query,
    realtimeStatus: activeRealtimeStatus,
  };
}
