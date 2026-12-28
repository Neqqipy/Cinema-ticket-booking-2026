import { useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { DEFAULT_MAX_SEATS_PER_SELECTION, validateSeatSelection } from '@cinema/shared-schemas/seat-rules';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Clock, RefreshCw, Ticket, Wifi } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { AuthStoreContext } from '@/features/auth/auth-context';
import { authStore as defaultAuthStore } from '@/features/auth/auth-store';
import { useBooking } from '@/features/booking/booking-context';
import { SeatMap } from '@/features/booking/SeatMap';
import { createSeatHold, releaseSeatHold } from '@/features/booking/seat-map-api';
import {
  buildSeatsForBr01Validation,
  formatCountdownSeconds,
  getSeatCode,
  isSeatSelectable,
  normalizeSeats,
} from '@/features/booking/seat-map-utils';
import {
  DEFAULT_SEAT_POLL_INTERVAL_MS,
  showtimeSeatsQueryKey,
  useShowtimeSeats,
} from '@/features/booking/useShowtimeSeats';
import { formatDateTime } from '@/lib/intl';
import { buildShowtimeCheckoutPath, PATHS } from '@/routes/paths';

/**
 * Trang chọn ghế cho một suất chiếu (`/showtimes/:showtimeId/seats`):
 * - Đồng bộ liên tục trạng thái ghế bằng TanStack Query polling ngắn.
 * - Tích hợp `BookingContext` (Flux) và kiểm tra BR-01 tức thì.
 * - Lưu `holdToken` và `holdExpiresAt` thuần trong RAM (không lưu localStorage/sessionStorage).
 */
export function SeatSelectionPage({
  showtimeId: propShowtimeId,
  pollIntervalMs = DEFAULT_SEAT_POLL_INTERVAL_MS,
  fetchImpl,
  accessToken,
  webSocketImpl,
}) {
  const params = useParams();
  const showtimeId = propShowtimeId ?? params.showtimeId ?? '';
  const queryClient = useQueryClient();
  const { state: bookingState, selectShowtime, setSeats, setHold, clearHold, setError, clearError } = useBooking();
  const activeAuthStore = useContext(AuthStoreContext) ?? defaultAuthStore;
  const authSession = useSyncExternalStore(
    activeAuthStore.subscribe,
    activeAuthStore.getSession,
    activeAuthStore.getSession,
  );
  const currentUserId = authSession?.user?.id ?? null;
  const resolvedAccessToken = accessToken !== undefined ? accessToken : (authSession?.accessToken ?? null);

  const holdScopeKey = `${showtimeId}:${currentUserId ?? 'guest'}`;
  const [holdSession, setHoldSession] = useState(() => {
    if (bookingState.hold?.holdToken && bookingState.hold.showtimeId === showtimeId) {
      return {
        scopeKey: holdScopeKey,
        holdToken: bookingState.hold.holdToken,
        holdExpiresAt: bookingState.hold.expiresAt ?? null,
        heldSeatIds: Array.isArray(bookingState.hold.seatIds) ? bookingState.hold.seatIds : [],
      };
    }
    return {
      scopeKey: null,
      holdToken: null,
      holdExpiresAt: null,
      heldSeatIds: [],
    };
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isSameScope = holdSession.scopeKey === holdScopeKey;
  const activeHoldToken = isSameScope && bookingState.showtime?.id === showtimeId ? holdSession.holdToken : null;
  const activeHoldExpiresAt =
    isSameScope && bookingState.showtime?.id === showtimeId ? holdSession.holdExpiresAt : null;
  const activeHeldSeatIds = useMemo(
    () => (isSameScope && bookingState.showtime?.id === showtimeId ? holdSession.heldSeatIds : []),
    [isSameScope, bookingState.showtime?.id, showtimeId, holdSession.heldSeatIds],
  );

  const remainingSeconds = activeHoldExpiresAt
    ? Math.max(0, Math.ceil((new Date(activeHoldExpiresAt).getTime() - nowMs) / 1000))
    : 0;
  const isHoldActive = Boolean(activeHoldToken) && remainingSeconds > 0;
  const isHoldExpired = Boolean(activeHoldExpiresAt) && remainingSeconds === 0;

  const prevScopeRef = useRef({
    showtimeId,
    userId: currentUserId,
    accessToken: resolvedAccessToken,
    holdToken: null,
  });

  const seatsQuery = useShowtimeSeats(showtimeId, {
    holdToken: isHoldActive ? activeHoldToken : null,
    refetchInterval: pollIntervalMs,
    enabled: Boolean(showtimeId),
    fetchImpl,
    WebSocketImpl: webSocketImpl,
  });

  const showtimeData = seatsQuery.data;
  const normalizedSeats = useMemo(() => normalizeSeats(showtimeData?.seats ?? []), [showtimeData?.seats]);
  const seatsForValidation = useMemo(() => buildSeatsForBr01Validation(normalizedSeats), [normalizedSeats]);

  // Đồng bộ thông tin suất chiếu vào BookingContext khi tải thành công
  useEffect(() => {
    if (!showtimeData?.showtimeId) return;
    if (bookingState.showtime?.id !== showtimeData.showtimeId) {
      selectShowtime({
        id: showtimeData.showtimeId,
        auditoriumId: showtimeData.auditoriumId,
        format: showtimeData.format,
        startsAt: showtimeData.startsAt,
        status: showtimeData.status,
      });
    }
  }, [showtimeData, bookingState.showtime?.id, selectShowtime]);

  const selectedSeatIds = useMemo(
    () => (bookingState.showtime?.id === showtimeId ? bookingState.selectedSeats.map((seat) => seat.id) : []),
    [bookingState.showtime?.id, bookingState.selectedSeats, showtimeId],
  );

  // Khi polling cập nhật trạng thái mới (không phải placeholderData), tự loại bỏ những ghế vừa bị tab khác giữ hoặc đã bán
  useEffect(() => {
    if (seatsQuery.isPlaceholderData || normalizedSeats.length === 0 || selectedSeatIds.length === 0) return;
    const seatById = new Map(normalizedSeats.map((seat) => [seat.id, seat]));
    const removedCodes = [];
    const stillValidSeats = [];

    for (const selected of bookingState.selectedSeats) {
      const live = seatById.get(selected.id);
      if (live && isSeatSelectable(live)) {
        stillValidSeats.push(selected);
      } else {
        removedCodes.push(live ? getSeatCode(live) : selected.code || selected.id);
      }
    }

    if (removedCodes.length > 0) {
      setSeats(stillValidSeats);
      setError(
        `Ghế ${removedCodes.join(', ')} vừa được người khác giữ hoặc đã bán nên đã được bỏ khỏi lựa chọn của bạn.`,
      );
    }
  }, [
    seatsQuery.isPlaceholderData,
    normalizedSeats,
    selectedSeatIds.length,
    bookingState.selectedSeats,
    setSeats,
    setError,
  ]);

  // Bộ đếm ngược thời hạn giữ ghế TTL (mm:ss) cập nhật qua callback setInterval và dừng khi hết giờ
  useEffect(() => {
    if (!activeHoldExpiresAt || isHoldExpired) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [activeHoldExpiresAt, isHoldExpired]);

  const handleSelectionChange = useCallback(
    (nextIds) => {
      clearError();
      const seatById = new Map(normalizedSeats.map((seat) => [seat.id, seat]));
      const nextSeatObjects = nextIds
        .map((id) => seatById.get(id))
        .filter(Boolean)
        .map((seat) => ({
          id: seat.id,
          code: getSeatCode(seat),
          seatType: seat.seatType,
          coupleGroup: seat.coupleGroup ?? null,
          priceVnd: 0,
        }));
      setSeats(nextSeatObjects);
    },
    [normalizedSeats, setSeats, clearError],
  );

  const validation = useMemo(() => {
    if (selectedSeatIds.length === 0) {
      return { valid: false, violations: [] };
    }
    return validateSeatSelection(seatsForValidation, selectedSeatIds, {
      maxSeatsPerSelection: DEFAULT_MAX_SEATS_PER_SELECTION,
    });
  }, [seatsForValidation, selectedSeatIds]);

  const holdMutation = useMutation({
    mutationFn: () =>
      createSeatHold({
        showtimeId,
        seatIds: selectedSeatIds,
        holdToken: isHoldActive ? activeHoldToken : null,
        accessToken: resolvedAccessToken,
        fetchImpl,
      }),
    onSuccess: (hold) => {
      clearError();
      setNowMs(Date.now());
      const nextHoldToken = hold?.holdToken ?? activeHoldToken ?? null;
      const nextHoldExpiresAt = hold?.expiresAt ?? activeHoldExpiresAt ?? null;
      const nextHeldSeatIds = Array.isArray(hold?.seatIds) ? hold.seatIds : [];
      setHoldSession({
        scopeKey: holdScopeKey,
        holdToken: nextHoldToken,
        holdExpiresAt: nextHoldExpiresAt,
        heldSeatIds: nextHeldSeatIds,
      });
      if (nextHoldToken) {
        setHold({
          holdToken: nextHoldToken,
          expiresAt: nextHoldExpiresAt,
          showtimeId,
          seatIds: nextHeldSeatIds,
        });
      }
      queryClient.invalidateQueries({ queryKey: showtimeSeatsQueryKey(showtimeId) });
    },
    onError: (err) => {
      if (err?.status === 409) {
        queryClient.invalidateQueries({ queryKey: showtimeSeatsQueryKey(showtimeId) });
      }
    },
  });

  const resetHoldMutation = holdMutation.reset;

  // Khi đổi suất chiếu hoặc đổi tài khoản / đăng xuất: nhả hold cũ (nếu đổi suất chiếu) và reset trạng thái mutation
  useEffect(() => {
    const previous = prevScopeRef.current;
    const scopeChanged = previous.showtimeId !== showtimeId || previous.userId !== currentUserId;
    if (scopeChanged) {
      if (previous.showtimeId && previous.showtimeId !== showtimeId && previous.holdToken) {
        releaseSeatHold({
          holdToken: previous.holdToken,
          showtimeId: previous.showtimeId,
          accessToken: previous.accessToken,
          fetchImpl,
        }).catch(() => {});
      }
      resetHoldMutation();
    }
    prevScopeRef.current = {
      showtimeId,
      userId: currentUserId,
      accessToken: resolvedAccessToken,
      holdToken: isHoldActive ? activeHoldToken : null,
    };
  }, [showtimeId, currentUserId, resolvedAccessToken, isHoldActive, activeHoldToken, fetchImpl, resetHoldMutation]);

  const releaseMutation = useMutation({
    mutationFn: () =>
      releaseSeatHold({
        holdToken: activeHoldToken,
        showtimeId,
        accessToken: resolvedAccessToken,
        fetchImpl,
      }),
    onSuccess: () => {
      setHoldSession({ scopeKey: holdScopeKey, holdToken: null, holdExpiresAt: null, heldSeatIds: [] });
      clearHold();
      resetHoldMutation();
      setSeats([]);
      clearError();
      queryClient.invalidateQueries({ queryKey: showtimeSeatsQueryKey(showtimeId) });
    },
  });

  const selectedCodes = useMemo(() => {
    const seatById = new Map(normalizedSeats.map((seat) => [seat.id, seat]));
    return selectedSeatIds.map((id) => {
      const found = seatById.get(id);
      return found ? getSeatCode(found) : id;
    });
  }, [normalizedSeats, selectedSeatIds]);

  const heldCodes = useMemo(() => {
    const seatById = new Map(normalizedSeats.map((seat) => [seat.id, seat]));
    return activeHeldSeatIds.map((id) => {
      const found = seatById.get(id);
      return found ? getSeatCode(found) : id;
    });
  }, [normalizedSeats, activeHeldSeatIds]);

  const hasUnappliedSelectionChanges = useMemo(() => {
    if (!isHoldActive || activeHeldSeatIds.length === 0) return false;
    if (selectedSeatIds.length !== activeHeldSeatIds.length) return true;
    const heldSet = new Set(activeHeldSeatIds);
    return selectedSeatIds.some((id) => !heldSet.has(id));
  }, [isHoldActive, activeHeldSeatIds, selectedSeatIds]);

  const showtimeStartsAtMs = showtimeData?.startsAt ? new Date(showtimeData.startsAt).getTime() : Number.NaN;
  const isShowtimeInFuture = Number.isFinite(showtimeStartsAtMs) && showtimeStartsAtMs > nowMs;

  const canHold =
    selectedSeatIds.length > 0 &&
    validation.valid &&
    !holdMutation.isPending &&
    !releaseMutation.isPending &&
    showtimeData?.status === 'on_sale' &&
    isShowtimeInFuture;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-3 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Bước 1 · Chọn ghế ngồi</p>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">Sơ đồ ghế suất chiếu</h1>
          {showtimeData ? (
            <p className="mt-1 text-sm text-muted-foreground">
              Suất chiếu {formatDateTime(showtimeData.startsAt)} · Định dạng {showtimeData.format}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {seatsQuery.realtimeStatus === 'connected' ? (
            <Badge variant="success" className="gap-1.5 px-2.5 py-1 text-xs whitespace-nowrap">
              <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Trực tuyến</span>
            </Badge>
          ) : null}
          {isHoldActive ? (
            <Badge variant="default" className="gap-1.5 px-3 py-1 font-mono text-xs whitespace-nowrap">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Giữ ghế còn {formatCountdownSeconds(remainingSeconds)}</span>
            </Badge>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => seatsQuery.refetch()}
            disabled={seatsQuery.isFetching}
          >
            <RefreshCw
              aria-hidden="true"
              className={`mr-1.5 h-3.5 w-3.5 ${seatsQuery.isFetching ? 'animate-spin' : ''}`}
            />
            Làm mới
          </Button>
        </div>
      </div>

      {bookingState.error || isHoldExpired ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-amber-600/40 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950 dark:border-amber-400/40 dark:bg-amber-950/60 dark:text-amber-100"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{bookingState.error || 'Phiên giữ ghế đã hết hạn, vui lòng chọn và giữ lại ghế.'}</span>
        </div>
      ) : null}

      {holdMutation.error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{holdMutation.error.message}</span>
        </div>
      ) : null}

      {holdMutation.isSuccess && isHoldActive && heldCodes.length > 0 ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-3.5 py-2 text-sm text-success dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Đã giữ thành công {heldCodes.join(', ')}. Hoàn tất đặt vé trước khi hết thời gian giữ ghế.
            {hasUnappliedSelectionChanges
              ? ' Bạn vừa thay đổi lựa chọn ghế, hãy bấm "Cập nhật giữ ghế" để lưu thay đổi.'
              : ''}
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Chọn vị trí ghế</CardTitle>
            <CardDescription>
              Dùng chuột hoặc phím mũi tên và Enter/Space để chọn tối đa {DEFAULT_MAX_SEATS_PER_SELECTION} ghế.
              {seatsQuery.realtimeStatus === 'connected'
                ? ' Trạng thái ghế đang đồng bộ trực tuyến theo thời gian thực.'
                : typeof pollIntervalMs === 'number' && pollIntervalMs > 0
                  ? ` Trạng thái ghế tự động đồng bộ mỗi ${Math.round(pollIntervalMs / 1000)} giây.`
                  : ''}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {seatsQuery.isLoading ? (
              <div className="space-y-3" aria-label="Đang tải sơ đồ ghế">
                <Skeleton className="mx-auto h-4 w-2/3" />
                <Skeleton className="h-64 w-full" />
              </div>
            ) : seatsQuery.isError ? (
              <div
                role="alert"
                className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive dark:text-red-300"
              >
                <p>{seatsQuery.error?.message || 'Không thể tải sơ đồ ghế suất chiếu.'}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => seatsQuery.refetch()}>
                  Thử tải lại
                </Button>
              </div>
            ) : (
              <SeatMap
                seats={normalizedSeats}
                selectedSeatIds={selectedSeatIds}
                onSelectionChange={handleSelectionChange}
                maxSeatsPerSelection={DEFAULT_MAX_SEATS_PER_SELECTION}
                format={showtimeData?.format}
                disabled={holdMutation.isPending || releaseMutation.isPending}
              />
            )}
          </CardContent>
        </Card>

        <Card className="h-fit lg:col-span-4">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Ticket className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Thông tin chọn ghế</span>
            </CardTitle>
            <CardDescription>
              {showtimeData?.summary
                ? `Còn trống ${showtimeData.summary.available}/${showtimeData.summary.total} ghế · Đang giữ ${showtimeData.summary.held} · Đã bán ${showtimeData.summary.booked}`
                : 'Chọn ghế trên sơ đồ bên trái để tiếp tục'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Ghế đã chọn ({selectedCodes.length})</p>
              {selectedCodes.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {selectedCodes.map((code) => (
                    <Badge key={code} variant="secondary" className="font-mono">
                      {code}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Chưa chọn ghế nào</p>
              )}
            </div>

            <div className="flex flex-col gap-2 pt-2">
              {isHoldActive && !hasUnappliedSelectionChanges ? (
                <Button asChild className="w-full">
                  <Link to={buildShowtimeCheckoutPath(showtimeId)}>Tiếp tục chọn bắp nước &amp; thanh toán</Link>
                </Button>
              ) : null}

              <Button
                type="button"
                variant={isHoldActive && !hasUnappliedSelectionChanges ? 'secondary' : 'default'}
                onClick={() => holdMutation.mutate()}
                disabled={!canHold}
                className="w-full"
              >
                {holdMutation.isPending ? 'Đang giữ ghế...' : isHoldActive ? 'Cập nhật giữ ghế' : 'Giữ ghế đã chọn'}
              </Button>

              {isHoldActive ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => releaseMutation.mutate()}
                  disabled={releaseMutation.isPending || holdMutation.isPending}
                  className="w-full"
                >
                  {releaseMutation.isPending ? 'Đang nhả ghế...' : 'Hủy giữ ghế'}
                </Button>
              ) : null}

              <Button asChild variant="ghost" size="sm" className="w-full">
                <Link to={PATHS.showtimes}>Quay lại danh sách suất chiếu</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
