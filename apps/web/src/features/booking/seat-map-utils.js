import { expandCoupleSeatSelection } from '@cinema/shared-schemas/seat-rules';

export const SEAT_TYPE_LABELS = Object.freeze({
  standard: 'Ghế thường',
  vip: 'Ghế VIP',
  couple: 'Ghế đôi',
});

export const SEAT_VISUAL_STATE_LABELS = Object.freeze({
  standard: 'Ghế thường',
  vip: 'Ghế VIP',
  couple: 'Ghế đôi',
  selected: 'Đang chọn',
  held: 'Đang giữ',
  booked: 'Đã bán',
  unavailable: 'Bảo trì',
});

export function getNormalizedCoupleGroup(seat) {
  return typeof seat?.coupleGroup === 'string' ? seat.coupleGroup.trim() : '';
}

/**
 * Chuẩn hóa và sắp xếp ổn định danh sách ghế theo `(rowLabel, seatNumber)`.
 * Không giả định dữ liệu từ API luôn đã được sắp xếp sẵn.
 */
export function normalizeSeats(seats) {
  if (!Array.isArray(seats)) return [];
  return seats
    .filter((seat) => seat && typeof seat.id === 'string')
    .map((seat) => ({
      ...seat,
      rowLabel: String(seat.rowLabel ?? '')
        .trim()
        .toUpperCase(),
      seatNumber: Number(seat.seatNumber),
      seatType: seat.seatType ?? 'standard',
      coupleGroup: getNormalizedCoupleGroup(seat) || null,
      isActive: seat.isActive !== false,
      status: seat.status ?? 'available',
      heldByMe: Boolean(seat.heldByMe),
      holdExpiresAt: seat.holdExpiresAt ?? null,
    }))
    .sort((a, b) => {
      const rowCmp = a.rowLabel.localeCompare(b.rowLabel, 'en');
      if (rowCmp !== 0) return rowCmp;
      return a.seatNumber - b.seatNumber;
    });
}

/**
 * Kiểm tra ghế có thể tương tác chọn/bỏ bởi phiên hiện tại hay không.
 * Ghế đang được chính phiên này giữ (`heldByMe`) vẫn cho phép bỏ chọn hoặc giữ lại.
 */
export function isSeatSelectable(seat) {
  if (!seat || seat.isActive === false) return false;
  if (seat.status === 'available') return true;
  if (seat.status === 'held' && seat.heldByMe) return true;
  return false;
}

/**
 * Chuẩn hóa trạng thái ghế trước khi truyền vào `validateSeatSelection`:
 * coi ghế `heldByMe` là `available` để kiểm tra quy tắc BR-01 cho phiên hiện tại.
 */
export function buildSeatsForBr01Validation(seats) {
  return seats.map((seat) => ({
    ...seat,
    status: seat.status === 'held' && seat.heldByMe ? 'available' : seat.status,
  }));
}

/**
 * Tính danh sách ID ghế tiếp theo khi người dùng chọn/bỏ 1 ghế.
 * Với ghế đôi (`couple`), tự động chọn hoặc bỏ đồng thời cả cặp 2 ghế.
 */
export function computeNextSelectedSeatIds(seats, currentSelectedIds, targetSeatId) {
  const seatById = new Map(seats.map((seat) => [seat.id, seat]));
  const expandedIds = expandCoupleSeatSelection(seats, targetSeatId);
  if (expandedIds.length === 0) return currentSelectedIds;

  const currentSet = new Set(currentSelectedIds);
  const allCurrentlySelected = expandedIds.every((id) => currentSet.has(id));

  if (allCurrentlySelected) {
    const removeSet = new Set(expandedIds);
    return currentSelectedIds.filter((id) => !removeSet.has(id));
  }

  // Không cho chọn nếu bất kỳ ghế nào trong nhóm (vd 1 nửa cặp đôi) không khả dụng
  const allSelectable = expandedIds.every((id) => isSeatSelectable(seatById.get(id)));
  if (!allSelectable) return currentSelectedIds;

  const next = [...currentSelectedIds];
  for (const id of expandedIds) {
    if (!currentSet.has(id)) {
      next.push(id);
      currentSet.add(id);
    }
  }
  return next;
}

export function getSeatVisualState(seat, selectedSet) {
  if (!seat || seat.isActive === false || seat.status === 'unavailable') return 'unavailable';
  if (seat.status === 'booked') return 'booked';
  if (seat.status === 'held' && !seat.heldByMe) return 'held';
  if (selectedSet.has(seat.id)) return 'selected';
  if (seat.seatType === 'couple') return 'couple';
  if (seat.seatType === 'vip') return 'vip';
  return 'standard';
}

export function getSeatCode(seat) {
  return `${seat.rowLabel}${seat.seatNumber}`;
}

export function getSeatAriaLabel(seat, visualState) {
  const code = getSeatCode(seat);
  const typeLabel = SEAT_TYPE_LABELS[seat.seatType] ?? SEAT_TYPE_LABELS.standard;

  if (visualState === 'selected') return `Ghế ${code}, ${typeLabel}, Đang chọn`;
  if (visualState === 'held') return `Ghế ${code}, ${typeLabel}, Đang giữ bởi người khác`;
  if (visualState === 'booked') return `Ghế ${code}, ${typeLabel}, Đã bán`;
  if (visualState === 'unavailable') return `Ghế ${code}, ${typeLabel}, Bảo trì`;
  return `Ghế ${code}, ${typeLabel}, Còn trống`;
}

/**
 * Nhóm ghế theo từng hàng, chèn khoảng trống lối đi khi `seatNumber` không liền kề
 * và đánh dấu vị trí đầu/cuối cặp ghế đôi để hiển thị liền khối.
 */
export function groupSeatsByRow(normalizedSeats) {
  const rowMap = new Map();
  for (const seat of normalizedSeats) {
    if (!rowMap.has(seat.rowLabel)) {
      rowMap.set(seat.rowLabel, []);
    }
    rowMap.get(seat.rowLabel).push(seat);
  }

  const rows = [];
  for (const [rowLabel, rowSeats] of rowMap.entries()) {
    const items = [];
    for (let i = 0; i < rowSeats.length; i += 1) {
      const seat = rowSeats[i];
      const prev = rowSeats[i - 1];
      const next = rowSeats[i + 1];

      if (prev && seat.seatNumber > prev.seatNumber + 1) {
        items.push({ kind: 'aisle', key: `${rowLabel}-aisle-${prev.seatNumber}-${seat.seatNumber}` });
      }

      const group = getNormalizedCoupleGroup(seat);
      const isCoupleStart =
        seat.seatType === 'couple' &&
        Boolean(group) &&
        Boolean(next) &&
        next.seatType === 'couple' &&
        getNormalizedCoupleGroup(next) === group &&
        next.seatNumber === seat.seatNumber + 1;
      const isCoupleEnd =
        seat.seatType === 'couple' &&
        Boolean(group) &&
        Boolean(prev) &&
        prev.seatType === 'couple' &&
        getNormalizedCoupleGroup(prev) === group &&
        prev.seatNumber === seat.seatNumber - 1;

      items.push({
        kind: 'seat',
        key: seat.id,
        seat,
        colIndex: i,
        isCoupleStart,
        isCoupleEnd,
      });
    }

    rows.push({ rowLabel, seats: rowSeats, items });
  }

  return rows;
}

export function formatCountdownSeconds(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const minutes = String(Math.floor(safe / 60)).padStart(2, '0');
  const seconds = String(safe % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

/**
 * Xác định các vị trí lối đi dọc mô phỏng bố cục rạp thực tế theo định dạng phòng chiếu (2D/3D/IMAX).
 */
export function getVisualAisleAfterSeats(format, totalSeatsInRow) {
  const fmt = String(format || '2D').toUpperCase();
  if (fmt === 'IMAX' && totalSeatsInRow >= 12) {
    return new Set([2, totalSeatsInRow - 2]);
  }
  if (fmt === '3D' && totalSeatsInRow >= 9) {
    return new Set([2, totalSeatsInRow - 2]);
  }
  if (totalSeatsInRow >= 10) {
    return new Set([2, totalSeatsInRow - 2]);
  }
  return new Set();
}
