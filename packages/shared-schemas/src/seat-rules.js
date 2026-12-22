/** Mã lỗi chuẩn cho quy tắc chọn ghế BR-01 (dùng chung FE `SeatMap` và BE Booking/Hold API). */
export const SEAT_RULE_CODES = Object.freeze({
  EMPTY_SELECTION: 'EMPTY_SELECTION',
  MAX_SEATS_EXCEEDED: 'MAX_SEATS_EXCEEDED',
  SEAT_NOT_FOUND: 'SEAT_NOT_FOUND',
  SEAT_UNAVAILABLE: 'SEAT_UNAVAILABLE',
  INCOMPLETE_COUPLE_SEAT: 'INCOMPLETE_COUPLE_SEAT',
  SINGLE_GAP_SEAT: 'SINGLE_GAP_SEAT',
});

/** Giới hạn số ghế tối đa cho mỗi lần chọn/giữ (chống giữ ghế ảo SEC-06). */
export const DEFAULT_MAX_SEATS_PER_SELECTION = 8;

function isSeatAvailable(seat) {
  if (!seat || seat.isActive === false) return false;
  const status = seat.status ?? 'available';
  return status === 'available';
}

function formatSeatCode(seat) {
  return `${seat.rowLabel}${seat.seatNumber}`;
}

function getNormalizedCoupleGroup(seat) {
  return typeof seat?.coupleGroup === 'string' ? seat.coupleGroup.trim() : '';
}

function coupleGroupKey(seat) {
  return `${seat.rowLabel}:${getNormalizedCoupleGroup(seat)}`;
}

function normalizeSelectedIds(selectedSeatIds) {
  if (
    selectedSeatIds &&
    typeof selectedSeatIds !== 'string' &&
    typeof selectedSeatIds[Symbol.iterator] === 'function'
  ) {
    return [...new Set(selectedSeatIds)].filter((id) => typeof id === 'string' && id.length > 0);
  }
  return [];
}

/**
 * Mở rộng thao tác chọn/bỏ 1 ghế trên `SeatMap`:
 * - Ghế thường/VIP trả về `[seatId]`.
 * - Ghế đôi (`seatType === 'couple'` có `coupleGroup`) trả về toàn bộ danh sách `id` trong cùng cặp
 *   để người dùng luôn chọn hoặc bỏ đồng thời cả cặp.
 *
 * @param {Array<{ id: string, rowLabel: string, seatNumber: number, seatType: string, coupleGroup?: string|null }>} seats
 * @param {string} seatId
 * @returns {string[]}
 */
export function expandCoupleSeatSelection(seats, seatId) {
  if (!Array.isArray(seats) || !seatId) return [];
  const target = seats.find((seat) => seat && seat.id === seatId);
  if (!target) return [];
  const targetGroup = getNormalizedCoupleGroup(target);
  if (target.seatType !== 'couple' || !targetGroup) {
    return [target.id];
  }
  return seats
    .filter(
      (seat) =>
        seat &&
        seat.seatType === 'couple' &&
        seat.rowLabel === target.rowLabel &&
        getNormalizedCoupleGroup(seat) === targetGroup,
    )
    .sort((a, b) => a.seatNumber - b.seatNumber)
    .map((seat) => seat.id);
}

/**
 * Chia 1 hàng ghế đã sắp theo `seatNumber` thành các đoạn ghế trống liên tiếp (`available`),
 * tách nhau bởi lối đi (`seatNumber` không liền kề), ghế bảo trì hoặc ghế đã bán/đang giữ.
 */
function splitIntoAvailableSegments(sortedRowSeats) {
  const segments = [];
  let current = [];

  for (const seat of sortedRowSeats) {
    if (!isSeatAvailable(seat)) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
      continue;
    }

    if (current.length > 0 && seat.seatNumber !== current[current.length - 1].seatNumber + 1) {
      segments.push(current);
      current = [seat];
    } else {
      current.push(seat);
    }
  }

  if (current.length > 0) {
    segments.push(current);
  }
  return segments;
}

/**
 * Hàm thuần khiết kiểm tra quy tắc chọn ghế BR-01 dùng chung giữa SPA (`apps/web`) và Core API (`services/api`):
 * 1. Không rỗng và không vượt `maxSeatsPerSelection` (mặc định 8 ghế).
 * 2. Mọi ghế phải tồn tại, đang hoạt động (`isActive !== false`) và còn trống (`status === 'available'`).
 * 3. Ghế đôi (`couple`) bắt buộc chọn đủ cả 2 ghế trong cùng `coupleGroup`.
 * 4. Không để lại đúng 1 ghế trống cô lập (giữa các ghế chọn/đã bán hoặc sát đầu/cuối đoạn) trong những đoạn
 *    có ít nhất 1 ghế vừa được chọn.
 *
 * @param {Array<{ id: string, rowLabel: string, seatNumber: number, seatType: string, coupleGroup?: string|null, isActive?: boolean, status?: string }>} seats
 * @param {Iterable<string>} selectedSeatIds
 * @param {{ maxSeatsPerSelection?: number }} [options]
 * @returns {{ valid: boolean, violations: Array<{ code: string, message: string, seatIds?: string[], rowLabel?: string }> }}
 */
export function validateSeatSelection(
  seats,
  selectedSeatIds,
  { maxSeatsPerSelection = DEFAULT_MAX_SEATS_PER_SELECTION } = {},
) {
  const safeSeats = Array.isArray(seats) ? seats.filter((seat) => seat && typeof seat.id === 'string') : [];
  const uniqueSelectedIds = normalizeSelectedIds(selectedSeatIds);

  const violations = [];

  if (uniqueSelectedIds.length === 0) {
    violations.push({
      code: SEAT_RULE_CODES.EMPTY_SELECTION,
      message: 'Vui lòng chọn ít nhất 1 ghế',
    });
    return { valid: false, violations };
  }

  if (
    Number.isInteger(maxSeatsPerSelection) &&
    maxSeatsPerSelection > 0 &&
    uniqueSelectedIds.length > maxSeatsPerSelection
  ) {
    violations.push({
      code: SEAT_RULE_CODES.MAX_SEATS_EXCEEDED,
      message: `Mỗi lần đặt chỉ được chọn tối đa ${maxSeatsPerSelection} ghế`,
      seatIds: uniqueSelectedIds,
    });
  }

  const seatById = new Map(safeSeats.map((seat) => [seat.id, seat]));
  const selectedSet = new Set(uniqueSelectedIds);

  const missingIds = [];
  const unavailableSeats = [];

  for (const id of uniqueSelectedIds) {
    const seat = seatById.get(id);
    if (!seat) {
      missingIds.push(id);
      continue;
    }
    if (!isSeatAvailable(seat)) {
      unavailableSeats.push(seat);
    }
  }

  if (missingIds.length > 0) {
    violations.push({
      code: SEAT_RULE_CODES.SEAT_NOT_FOUND,
      message: 'Có ghế không tồn tại trong sơ đồ phòng chiếu',
      seatIds: missingIds,
    });
  }

  if (unavailableSeats.length > 0) {
    const labels = unavailableSeats.map(formatSeatCode).join(', ');
    violations.push({
      code: SEAT_RULE_CODES.SEAT_UNAVAILABLE,
      message: `Ghế ${labels} không khả dụng (đã bán, đang được giữ hoặc đang bảo trì)`,
      seatIds: unavailableSeats.map((seat) => seat.id),
    });
  }

  // Nếu có ghế không tồn tại hoặc không khả dụng thì dừng trước khi đánh giá hình học hàng ghế
  if (missingIds.length > 0 || unavailableSeats.length > 0) {
    return { valid: false, violations };
  }

  // Kiểm tra ràng buộc cặp ghế đôi (chỉ dựng bảng coupleGroups khi có ghế đôi được chọn)
  const incompleteCoupleSeatIds = new Set();
  const hasCoupleSelected = uniqueSelectedIds.some((id) => seatById.get(id).seatType === 'couple');

  if (hasCoupleSelected) {
    const coupleGroups = new Map();
    for (const seat of safeSeats) {
      if (seat.seatType === 'couple' && getNormalizedCoupleGroup(seat)) {
        const key = coupleGroupKey(seat);
        if (!coupleGroups.has(key)) coupleGroups.set(key, []);
        coupleGroups.get(key).push(seat);
      }
    }

    const checkedCoupleKeys = new Set();
    for (const id of uniqueSelectedIds) {
      const seat = seatById.get(id);
      if (seat.seatType !== 'couple') continue;

      if (!getNormalizedCoupleGroup(seat)) {
        incompleteCoupleSeatIds.add(seat.id);
        violations.push({
          code: SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT,
          message: `Ghế đôi ${formatSeatCode(seat)} thiếu thông tin nhóm ghế đôi hợp lệ`,
          seatIds: [seat.id],
          rowLabel: seat.rowLabel,
        });
        continue;
      }

      const key = coupleGroupKey(seat);
      if (checkedCoupleKeys.has(key)) continue;
      checkedCoupleKeys.add(key);

      const pair = coupleGroups.get(key) ?? [];
      const allSelected = pair.length === 2 && pair.every((member) => selectedSet.has(member.id));
      if (!allSelected) {
        const sortedPair = pair.slice().sort((a, b) => a.seatNumber - b.seatNumber);
        for (const member of sortedPair) {
          incompleteCoupleSeatIds.add(member.id);
        }
        const pairLabels = sortedPair.map(formatSeatCode).join('-');
        violations.push({
          code: SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT,
          message: `Ghế đôi (${pairLabels || formatSeatCode(seat)}) phải được chọn đủ cả cặp 2 ghế`,
          seatIds: sortedPair.map((member) => member.id),
          rowLabel: seat.rowLabel,
        });
      }
    }
  }

  // Chỉ gom ghế của những hàng có ghế đang chọn để kiểm tra quy tắc không để trống 1 ghế lẻ (SINGLE_GAP_SEAT)
  const selectedRows = new Set(uniqueSelectedIds.map((id) => seatById.get(id).rowLabel));
  const seatsByRow = new Map();
  for (const seat of safeSeats) {
    if (!selectedRows.has(seat.rowLabel)) continue;
    if (!seatsByRow.has(seat.rowLabel)) seatsByRow.set(seat.rowLabel, []);
    seatsByRow.get(seat.rowLabel).push(seat);
  }

  for (const [rowLabel, rowSeats] of seatsByRow.entries()) {
    const sortedRow = rowSeats.slice().sort((a, b) => a.seatNumber - b.seatNumber);
    const segments = splitIntoAvailableSegments(sortedRow);

    for (const segment of segments) {
      const hasSelectionInSegment = segment.some((seat) => selectedSet.has(seat.id));
      if (!hasSelectionInSegment) continue;

      // Tìm các khoảng trống liên tiếp còn lại sau khi đặt các ghế đã chọn
      let run = [];
      const flushRun = () => {
        if (run.length === 1) {
          const orphan = run[0];
          if (!incompleteCoupleSeatIds.has(orphan.id)) {
            violations.push({
              code: SEAT_RULE_CODES.SINGLE_GAP_SEAT,
              message: `Không được để trống 1 ghế lẻ ${formatSeatCode(orphan)} ở hàng ${rowLabel}`,
              seatIds: [orphan.id],
              rowLabel,
            });
          }
        }
        run = [];
      };

      for (const seat of segment) {
        if (selectedSet.has(seat.id)) {
          flushRun();
        } else {
          run.push(seat);
        }
      }
      flushRun();
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
