import { useCallback, useMemo, useRef, useState } from 'react';
import { DEFAULT_MAX_SEATS_PER_SELECTION, validateSeatSelection } from '@cinema/shared-schemas/seat-rules';
import { AlertTriangle, Clock, Heart, Lock, Sparkles, X } from 'lucide-react';
import {
  buildSeatsForBr01Validation,
  computeNextSelectedSeatIds,
  getSeatAriaLabel,
  getSeatCode,
  getSeatVisualState,
  groupSeatsByRow,
  isSeatSelectable,
  normalizeSeats,
} from '@/features/booking/seat-map-utils';
import { cn } from '@/lib/utils';

const LEGEND_ITEMS = Object.freeze([
  {
    key: 'standard',
    label: 'Ghế thường',
    swatchClass: 'bg-card border-slate-400 text-slate-900 dark:bg-zinc-900 dark:border-zinc-500 dark:text-zinc-100',
  },
  {
    key: 'vip',
    label: 'Ghế VIP',
    swatchClass:
      'bg-amber-50 border-amber-600 text-amber-950 dark:bg-amber-950/70 dark:border-amber-400 dark:text-amber-100',
  },
  {
    key: 'couple',
    label: 'Ghế đôi',
    swatchClass:
      'bg-fuchsia-50 border-fuchsia-600 text-fuchsia-950 dark:bg-fuchsia-950/70 dark:border-fuchsia-400 dark:text-fuchsia-100',
  },
  {
    key: 'selected',
    label: 'Đang chọn',
    swatchClass: 'bg-primary border-primary text-primary-foreground',
  },
  {
    key: 'held',
    label: 'Đang giữ',
    swatchClass:
      'bg-amber-200 border-amber-700 text-amber-950 dark:bg-amber-900/75 dark:border-amber-400 dark:text-amber-100',
  },
  {
    key: 'booked',
    label: 'Đã bán',
    swatchClass:
      'bg-slate-300 border-slate-500 text-slate-800 dark:bg-zinc-800 dark:border-zinc-600 dark:text-zinc-300',
  },
  {
    key: 'unavailable',
    label: 'Bảo trì',
    swatchClass:
      'bg-slate-200 border-dashed border-slate-500 text-slate-700 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-400',
  },
]);

const SEAT_STATE_STYLES = Object.freeze({
  standard:
    'bg-card border-slate-400 text-slate-900 hover:border-primary hover:bg-accent dark:bg-zinc-900 dark:border-zinc-500 dark:text-zinc-100 dark:hover:border-primary dark:hover:bg-accent',
  vip: 'bg-amber-50 border-amber-600 text-amber-950 hover:bg-amber-100 dark:bg-amber-950/70 dark:border-amber-400 dark:text-amber-100 dark:hover:bg-amber-900/70',
  couple:
    'bg-fuchsia-50 border-fuchsia-600 text-fuchsia-950 hover:bg-fuchsia-100 dark:bg-fuchsia-950/70 dark:border-fuchsia-400 dark:text-fuchsia-100 dark:hover:bg-fuchsia-900/70',
  selected: 'bg-primary border-primary text-primary-foreground shadow-sm ring-2 ring-primary/35',
  held: 'bg-amber-200 border-amber-700 text-amber-950 cursor-not-allowed dark:bg-amber-900/75 dark:border-amber-400 dark:text-amber-100',
  booked:
    'bg-slate-300 border-slate-500 text-slate-800 cursor-not-allowed dark:bg-zinc-800 dark:border-zinc-600 dark:text-zinc-400',
  unavailable:
    'bg-slate-200 border-dashed border-slate-500 text-slate-700 cursor-not-allowed dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-400',
});

/**
 * Component sơ đồ ghế `SeatMap` tương tác:
 * - Phân biệt rõ màn hình chiếu, ghế thường, VIP, ghế đôi, đang chọn, đang giữ, đã bán và bảo trì (WCAG AA).
 * - Kiểm tra quy tắc BR-01 (ghế lẻ, cặp ghế đôi, tối đa ghế) tức thì bằng `@cinema/shared-schemas/seat-rules`.
 * - Hỗ trợ điều hướng bàn phím (`ArrowLeft/Right/Up/Down`, `Home`, `End`, `Enter`/`Space`) và responsive 360px/1280px.
 */
export function SeatMap({
  seats = [],
  selectedSeatIds = [],
  onSelectionChange,
  maxSeatsPerSelection = DEFAULT_MAX_SEATS_PER_SELECTION,
  disabled = false,
  className,
}) {
  const normalizedSeats = useMemo(() => normalizeSeats(seats), [seats]);
  const rows = useMemo(() => groupSeatsByRow(normalizedSeats), [normalizedSeats]);
  const selectedSet = useMemo(() => new Set(selectedSeatIds), [selectedSeatIds]);

  const seatsForValidation = useMemo(() => buildSeatsForBr01Validation(normalizedSeats), [normalizedSeats]);

  const validation = useMemo(() => {
    if (selectedSeatIds.length === 0) {
      return { valid: true, violations: [] };
    }
    return validateSeatSelection(seatsForValidation, selectedSeatIds, { maxSeatsPerSelection });
  }, [seatsForValidation, selectedSeatIds, maxSeatsPerSelection]);

  const buttonRefs = useRef(new Map());
  const [focusedSeatId, setFocusedSeatId] = useState(null);

  const activeFocusId = useMemo(() => {
    if (focusedSeatId && normalizedSeats.some((seat) => seat.id === focusedSeatId)) {
      return focusedSeatId;
    }
    const firstSelectable = normalizedSeats.find((seat) => isSeatSelectable(seat));
    return firstSelectable?.id ?? normalizedSeats[0]?.id ?? null;
  }, [focusedSeatId, normalizedSeats]);

  const focusSeat = useCallback((seatId) => {
    setFocusedSeatId(seatId);
    const el = buttonRefs.current.get(seatId);
    if (el && typeof el.focus === 'function') {
      el.focus();
    }
  }, []);

  const handleToggleSeat = useCallback(
    (seat) => {
      if (disabled || !isSeatSelectable(seat) || typeof onSelectionChange !== 'function') {
        return;
      }
      const nextIds = computeNextSelectedSeatIds(normalizedSeats, selectedSeatIds, seat.id);
      if (nextIds !== selectedSeatIds) {
        onSelectionChange(nextIds);
      }
    },
    [disabled, normalizedSeats, selectedSeatIds, onSelectionChange],
  );

  const handleSeatKeyDown = useCallback(
    (event, rowIndex, colIndex) => {
      const currentRow = rows[rowIndex];
      if (!currentRow) return;

      let targetSeat = null;
      if (event.key === 'ArrowRight') {
        targetSeat = currentRow.seats[Math.min(currentRow.seats.length - 1, colIndex + 1)];
      } else if (event.key === 'ArrowLeft') {
        targetSeat = currentRow.seats[Math.max(0, colIndex - 1)];
      } else if (event.key === 'ArrowDown') {
        const nextRow = rows[Math.min(rows.length - 1, rowIndex + 1)];
        if (nextRow) {
          targetSeat = nextRow.seats[Math.min(nextRow.seats.length - 1, colIndex)];
        }
      } else if (event.key === 'ArrowUp') {
        const prevRow = rows[Math.max(0, rowIndex - 1)];
        if (prevRow) {
          targetSeat = prevRow.seats[Math.min(prevRow.seats.length - 1, colIndex)];
        }
      } else if (event.key === 'Home') {
        targetSeat = currentRow.seats[0];
      } else if (event.key === 'End') {
        targetSeat = currentRow.seats[currentRow.seats.length - 1];
      } else {
        return;
      }

      if (targetSeat) {
        event.preventDefault();
        focusSeat(targetSeat.id);
      }
    },
    [rows, focusSeat],
  );

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
        Chưa có dữ liệu sơ đồ ghế cho suất chiếu này.
      </div>
    );
  }

  return (
    <section className={cn('space-y-5', className)} aria-label="Khu vực chọn ghế">
      {/* Màn hình chiếu */}
      <div className="mx-auto max-w-2xl px-2">
        <div
          aria-hidden="true"
          className="h-2.5 w-full rounded-t-full bg-gradient-to-r from-transparent via-primary/80 to-transparent shadow-sm"
        />
        <p className="mt-1.5 text-center text-xs font-semibold tracking-[0.22em] text-muted-foreground uppercase">
          Màn hình chiếu
        </p>
      </div>

      {/* Lưới ghế có cuộn ngang mượt cho Mobile 360px */}
      <div className="overflow-x-auto pb-2" tabIndex={-1}>
        <div
          role="grid"
          aria-label="Sơ đồ ghế phòng chiếu"
          className="mx-auto flex w-max min-w-full flex-col items-center gap-2 px-2"
        >
          {rows.map((row, rowIndex) => (
            <div key={row.rowLabel} role="row" aria-label={`Hàng ${row.rowLabel}`} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="w-6 shrink-0 text-center font-mono text-xs font-bold text-muted-foreground"
              >
                {row.rowLabel}
              </span>

              <div className="flex items-center gap-1.5">
                {row.items.map((item) => {
                  if (item.kind === 'aisle') {
                    return <div key={item.key} aria-hidden="true" className="w-4 shrink-0 sm:w-6" />;
                  }

                  const { seat, colIndex, isCoupleStart, isCoupleEnd } = item;
                  const visualState = getSeatVisualState(seat, selectedSet);
                  const selectable = !disabled && isSeatSelectable(seat);
                  const isSelected = visualState === 'selected';
                  const ariaLabel = getSeatAriaLabel(seat, visualState);
                  const isTabStop = seat.id === activeFocusId;

                  return (
                    <div key={seat.id} role="gridcell" className={cn(isCoupleStart && '-mr-1.5')}>
                      <button
                        ref={(node) => {
                          if (node) {
                            buttonRefs.current.set(seat.id, node);
                          } else {
                            buttonRefs.current.delete(seat.id);
                          }
                        }}
                        type="button"
                        data-seat-id={seat.id}
                        data-seat-code={getSeatCode(seat)}
                        data-seat-state={visualState}
                        aria-label={ariaLabel}
                        aria-pressed={selectable ? isSelected : undefined}
                        aria-disabled={!selectable || undefined}
                        tabIndex={isTabStop ? 0 : -1}
                        onFocus={() => setFocusedSeatId(seat.id)}
                        onClick={() => handleToggleSeat(seat)}
                        onKeyDown={(event) => handleSeatKeyDown(event, rowIndex, colIndex)}
                        className={cn(
                          'relative inline-flex h-8 min-w-8 items-center justify-center rounded-md border text-[11px] font-semibold transition-colors focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-9 sm:min-w-9 sm:text-xs',
                          SEAT_STATE_STYLES[visualState],
                          isCoupleStart && 'rounded-r-none border-r-0',
                          isCoupleEnd && 'rounded-l-none',
                        )}
                      >
                        {visualState === 'booked' ? (
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : visualState === 'held' ? (
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : visualState === 'unavailable' ? (
                          <Lock className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <span className="flex items-center gap-0.5">
                            {seat.seatType === 'vip' && !isSelected ? (
                              <Sparkles className="hidden h-2.5 w-2.5 sm:inline" aria-hidden="true" />
                            ) : null}
                            {seat.seatType === 'couple' && !isSelected && isCoupleStart ? (
                              <Heart className="hidden h-2.5 w-2.5 sm:inline" aria-hidden="true" />
                            ) : null}
                            <span>{seat.seatNumber}</span>
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              <span
                aria-hidden="true"
                className="w-6 shrink-0 text-center font-mono text-xs font-bold text-muted-foreground"
              >
                {row.rowLabel}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Chú giải trạng thái ghế */}
      <ul
        aria-label="Chú giải trạng thái ghế"
        className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-lg border border-border bg-secondary/40 px-3 py-2.5 text-xs text-foreground"
      >
        {LEGEND_ITEMS.map((item) => (
          <li key={item.key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('inline-block h-4 w-4 rounded border', item.swatchClass)} />
            <span>{item.label}</span>
          </li>
        ))}
      </ul>

      {/* Thông báo vi phạm quy tắc ghế lẻ / cặp ghế đôi BR-01 tức thì */}
      {!validation.valid ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive dark:text-red-300"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <ul className="space-y-1">
            {validation.violations.map((violation, index) => (
              <li key={`${violation.code}-${index}`}>{violation.message}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
