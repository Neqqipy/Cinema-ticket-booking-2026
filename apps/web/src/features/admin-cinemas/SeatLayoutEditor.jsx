import { useEffect, useMemo, useRef, useState } from 'react';
import { Armchair, Crown, Heart, MoveHorizontal, RotateCcw, Save, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import { useReplaceSeatLayoutMutation, useSeatMatrixQuery } from '@/features/admin-cinemas/api';
import {
  applyBrushToRow,
  applyBrushToSeat,
  buildInitialDraftSeats,
  groupSeatsByRow,
  SEAT_BRUSH_MODES,
  summarizeSeats,
} from '@/features/admin-cinemas/seat-editor-utils';
import { CinemaScreenArc } from '@/features/booking/CinemaScreenArc';
import { getVisualAisleAfterSeats } from '@/features/booking/seat-map-utils';
import { cn } from '@/lib/utils';

const BRUSH_OPTIONS = [
  {
    id: SEAT_BRUSH_MODES.STANDARD,
    label: 'Ghế thường',
    icon: Armchair,
    chipClass: 'border-border bg-secondary text-secondary-foreground',
  },
  {
    id: SEAT_BRUSH_MODES.VIP,
    label: 'Ghế VIP',
    icon: Crown,
    chipClass: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  {
    id: SEAT_BRUSH_MODES.COUPLE,
    label: 'Ghế đôi',
    icon: Heart,
    chipClass: 'border-pink-500/40 bg-pink-500/15 text-pink-700 dark:text-pink-300',
  },
  {
    id: SEAT_BRUSH_MODES.MAINTENANCE,
    label: 'Bảo trì',
    icon: Wrench,
    chipClass: 'border-destructive/40 bg-destructive/15 text-destructive dark:text-red-400',
  },
];

function getSeatButtonStyle(seat) {
  if (!seat.isActive) {
    return 'border-dashed border-destructive/50 bg-destructive/10 text-destructive dark:text-red-400 line-through opacity-80';
  }
  if (seat.seatType === 'vip') {
    return 'border-amber-500/60 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:text-amber-200';
  }
  if (seat.seatType === 'couple') {
    return 'border-pink-500/60 bg-pink-500/15 text-pink-800 hover:bg-pink-500/25 dark:text-pink-200';
  }
  return 'border-border bg-secondary/70 text-foreground hover:bg-secondary';
}

function getSeatTypeLabel(seat) {
  if (!seat.isActive) {
    return 'Bảo trì';
  }
  if (seat.seatType === 'vip') {
    return 'VIP';
  }
  if (seat.seatType === 'couple') {
    return `Ghế đôi (${seat.coupleGroup})`;
  }
  return 'Thường';
}

export function SeatLayoutEditor({ auditorium, onDirtyChange }) {
  const toast = useToast();
  const [brushMode, setBrushMode] = useState(SEAT_BRUSH_MODES.VIP);
  const [draftState, setDraftState] = useState(null);
  const [noticeState, setNoticeState] = useState(null);
  const brushButtonRefs = useRef(new Map());

  const seatQuery = useSeatMatrixQuery(auditorium?.id);
  const replaceMutation = useReplaceSeatLayoutMutation();

  const baseSeats = useMemo(() => {
    if (!auditorium || seatQuery.isLoading) {
      return [];
    }
    return buildInitialDraftSeats(auditorium, seatQuery.data?.data?.seats ?? []);
  }, [auditorium, seatQuery.data, seatQuery.isLoading]);

  const isDirty = Boolean(draftState && draftState.auditoriumId === auditorium?.id);
  const draftSeats = isDirty ? draftState.seats : baseSeats;
  const notice = noticeState?.auditoriumId === auditorium?.id ? noticeState.message : null;

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => {
      onDirtyChange?.(false);
    };
  }, [isDirty, onDirtyChange]);

  const rows = useMemo(() => groupSeatsByRow(draftSeats), [draftSeats]);
  const summary = useMemo(() => summarizeSeats(draftSeats), [draftSeats]);

  function handleSeatClick(rowLabel, seatNumber) {
    const target = draftSeats.find((s) => s.rowLabel === rowLabel && s.seatNumber === seatNumber);
    const isSameVip = brushMode === SEAT_BRUSH_MODES.VIP && target?.isActive && target?.seatType === 'vip';
    const isSameCouple = brushMode === SEAT_BRUSH_MODES.COUPLE && target?.isActive && target?.seatType === 'couple';
    const effectiveMode = isSameVip || isSameCouple ? SEAT_BRUSH_MODES.STANDARD : brushMode;
    const result = applyBrushToSeat(draftSeats, rowLabel, seatNumber, effectiveMode);
    setDraftState({ auditoriumId: auditorium.id, seats: result.seats });
    setNoticeState(result.warning ? { auditoriumId: auditorium.id, message: result.warning } : null);
  }

  function handleRowApply(rowLabel) {
    const rowSeats = draftSeats.filter((s) => s.rowLabel === rowLabel);
    const allSameVip =
      brushMode === SEAT_BRUSH_MODES.VIP &&
      rowSeats.length > 0 &&
      rowSeats.every((s) => s.isActive && s.seatType === 'vip');
    const allSameCouple =
      brushMode === SEAT_BRUSH_MODES.COUPLE &&
      rowSeats.length > 0 &&
      rowSeats.every((s) => s.isActive && s.seatType === 'couple');
    const effectiveMode = allSameVip || allSameCouple ? SEAT_BRUSH_MODES.STANDARD : brushMode;
    const result = applyBrushToRow(draftSeats, rowLabel, effectiveMode);
    setDraftState({ auditoriumId: auditorium.id, seats: result.seats });
    setNoticeState(result.warning ? { auditoriumId: auditorium.id, message: result.warning } : null);
  }

  function handleReset() {
    setDraftState(null);
    setNoticeState(null);
  }

  async function handleSave() {
    if (!auditorium || draftSeats.length === 0) {
      return;
    }
    setNoticeState(null);
    try {
      await replaceMutation.mutateAsync({
        auditoriumId: auditorium.id,
        payload: {
          seats: draftSeats.map((seat) => ({
            rowLabel: seat.rowLabel,
            seatNumber: seat.seatNumber,
            seatType: seat.seatType,
            coupleGroup: seat.seatType === 'couple' ? seat.coupleGroup : null,
            isActive: Boolean(seat.isActive),
          })),
        },
      });
      setDraftState(null);
      toast.success('Đã lưu sơ đồ ghế thành công', `${auditorium.name} (${summary.total} ghế)`);
    } catch (err) {
      const msg = err?.message || 'Không thể lưu sơ đồ ghế.';
      setNoticeState({ auditoriumId: auditorium.id, message: msg });
      toast.error('Lưu sơ đồ ghế thất bại', msg);
    }
  }

  if (!auditorium) {
    return null;
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <span>Sơ đồ ghế: {auditorium.name}</span>
            <Badge variant="accent" className="whitespace-nowrap">
              {auditorium.format}
            </Badge>
            {isDirty ? (
              <Badge variant="warning" className="whitespace-nowrap">
                Chưa lưu
              </Badge>
            ) : null}
          </CardTitle>
          <CardDescription>
            Chọn chế độ bên dưới rồi bấm vào từng ghế hoặc bấm tên hàng (A, B, C...) để gán nhanh cho cả hàng.
          </CardDescription>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!isDirty || replaceMutation.isPending}
            onClick={handleReset}
            className="whitespace-nowrap"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Hoàn tác
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={replaceMutation.isPending || seatQuery.isLoading || draftSeats.length === 0}
            onClick={handleSave}
            className="whitespace-nowrap"
          >
            <Save className="size-4" aria-hidden="true" />
            {replaceMutation.isPending ? 'Đang lưu...' : 'Lưu sơ đồ ghế'}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {/* Thanh công cụ chọn loại ghế */}
        <div
          role="radiogroup"
          aria-label="Chế độ chỉnh sửa ghế"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-secondary/30 p-3"
        >
          <span className="mr-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Chế độ:</span>
          {BRUSH_OPTIONS.map((option) => {
            const Icon = option.icon;
            const selected = brushMode === option.id;
            return (
              <button
                key={option.id}
                ref={(el) => {
                  if (el) {
                    brushButtonRefs.current.set(option.id, el);
                  } else {
                    brushButtonRefs.current.delete(option.id);
                  }
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                onKeyDown={(event) => {
                  if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) {
                    return;
                  }
                  event.preventDefault();
                  const currentIndex = BRUSH_OPTIONS.findIndex((item) => item.id === option.id);
                  const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
                  const nextOption =
                    BRUSH_OPTIONS[(currentIndex + delta + BRUSH_OPTIONS.length) % BRUSH_OPTIONS.length];
                  setBrushMode(nextOption.id);
                  brushButtonRefs.current.get(nextOption.id)?.focus();
                }}
                onClick={() => setBrushMode(option.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  option.chipClass,
                  selected ? 'ring-2 ring-primary ring-offset-1 ring-offset-card' : 'opacity-75 hover:opacity-100',
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {option.label}
              </button>
            );
          })}
        </div>

        {/* Tóm tắt số lượng ghế */}
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="outline" className="whitespace-nowrap">
            Tổng: {summary.total}
          </Badge>
          <Badge variant="secondary" className="whitespace-nowrap">
            Thường: {summary.standard}
          </Badge>
          <Badge variant="warning" className="whitespace-nowrap">
            VIP: {summary.vip}
          </Badge>
          <Badge variant="accent" className="whitespace-nowrap">
            Ghế đôi: {summary.couple}
          </Badge>
          <Badge
            variant={summary.maintenance > 0 ? 'outline' : 'secondary'}
            className={cn(
              'whitespace-nowrap',
              summary.maintenance > 0 && 'border-destructive/30 bg-destructive/10 text-destructive dark:text-red-400',
            )}
          >
            Bảo trì: {summary.maintenance}
          </Badge>
        </div>

        {notice ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive dark:text-red-400"
          >
            {notice}
          </div>
        ) : null}

        {seatQuery.isLoading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        ) : seatQuery.isError ? (
          <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm">
            <p className="font-semibold text-destructive dark:text-red-400">Không thể tải sơ đồ ghế của phòng chiếu.</p>
            <p className="mt-1 text-xs text-muted-foreground">{seatQuery.error?.message}</p>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => seatQuery.refetch()}>
              Thử lại
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground sm:hidden">
              <MoveHorizontal className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Kéo ngang để xem đầy đủ các cột ghế</span>
            </p>

            <div className="overflow-x-auto pb-2">
              <div className="mx-auto flex w-fit flex-col gap-2">
                {/* Màn hình chiếu cong theo định dạng phòng chiếu */}
                <CinemaScreenArc format={auditorium.format} className="mb-3 pl-12 sm:pl-13" />

                {/* Ma trận ghế */}
                <div className="flex items-stretch gap-2 sm:gap-2.5">
                  <div className="flex flex-col gap-2 border-r border-border/80 pr-2 sm:pr-2.5">
                    {rows.map((row) => (
                      <button
                        key={row.rowLabel}
                        type="button"
                        onClick={() => handleRowApply(row.rowLabel)}
                        title={`Áp dụng chế độ hiện tại cho cả hàng ${row.rowLabel}`}
                        aria-label={`Áp dụng cho cả hàng ${row.rowLabel}`}
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-xs font-bold text-foreground transition-colors hover:border-primary hover:bg-primary/10 cursor-pointer"
                      >
                        {row.rowLabel}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col gap-2">
                    {rows.map((row) => {
                      const aisleAfterSeats = getVisualAisleAfterSeats(auditorium.format, row.seats.length);
                      return (
                        <div key={row.rowLabel} className="flex items-center gap-1 sm:gap-1.5">
                          {row.seats.map((seat, idx) => {
                            const code = `${seat.rowLabel}${seat.seatNumber}`;
                            const nextSeat = row.seats[idx + 1];
                            const prevSeat = row.seats[idx - 1];
                            const isCoupleStart =
                              seat.seatType === 'couple' &&
                              Boolean(seat.coupleGroup) &&
                              nextSeat?.coupleGroup === seat.coupleGroup;
                            const isCoupleEnd =
                              seat.seatType === 'couple' &&
                              Boolean(seat.coupleGroup) &&
                              prevSeat?.coupleGroup === seat.coupleGroup;
                            // Không cắt lối đi vào giữa một cặp ghế đôi
                            const needsVisualAisle = !isCoupleStart && aisleAfterSeats.has(seat.seatNumber);
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() => handleSeatClick(seat.rowLabel, seat.seatNumber)}
                                aria-label={`Ghế ${code} - ${getSeatTypeLabel(seat)}`}
                                title={`${code}: ${getSeatTypeLabel(seat)}`}
                                className={cn(
                                  'inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-1 text-[11px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-w-9 sm:px-1.5 sm:text-xs',
                                  getSeatButtonStyle(seat),
                                  isCoupleStart && '-mr-1 rounded-r-none border-r-0 sm:-mr-1.5',
                                  isCoupleEnd && 'rounded-l-none',
                                  needsVisualAisle && 'mr-3 sm:mr-5',
                                )}
                              >
                                {code}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  <div aria-hidden="true" className="flex flex-col gap-2 border-l border-border/80 pl-2 sm:pl-2.5">
                    {rows.map((row) => (
                      <span
                        key={row.rowLabel}
                        className="inline-flex size-8 shrink-0 items-center justify-center text-xs font-bold text-muted-foreground"
                      >
                        {row.rowLabel}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
