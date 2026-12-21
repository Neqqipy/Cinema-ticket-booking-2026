import { HttpError } from '../../http/errors.js';

/** Chuyển chỉ số hàng (0-based) thành nhãn chữ cái A..Z. */
export function indexToRowLabel(index) {
  return String.fromCharCode(65 + index);
}

/** Chuyển nhãn hàng 1 ký tự A..Z thành chỉ số 0-based (trả -1 nếu không hợp lệ). */
export function rowLabelToIndex(rowLabel) {
  if (typeof rowLabel !== 'string' || !/^[A-Z]$/.test(rowLabel)) return -1;
  return rowLabel.charCodeAt(0) - 65;
}

/**
 * Kiểm chứng danh sách `vipRows` / `coupleRows`:
 * - Không vượt quá phạm vi `A..indexToRowLabel(rowCount - 1)`.
 * - Không có hàng nào xuất hiện đồng thời trong cả hai danh sách.
 */
export function validateRowZones(rowCount, { vipRows, coupleRows } = {}) {
  const maxLabel = indexToRowLabel(rowCount - 1);
  const checkBounds = (labels, field) => {
    if (!labels) return;
    for (const label of labels) {
      const idx = rowLabelToIndex(label);
      if (idx < 0 || idx >= rowCount) {
        throw new HttpError(
          422,
          'VALIDATION_ERROR',
          `Nhãn hàng "${label}" trong ${field} vượt quá số hàng của phòng chiếu (hợp lệ: A–${maxLabel})`,
          [{ field, message: `Hàng "${label}" vượt quá phạm vi A–${maxLabel}` }],
        );
      }
    }
  };

  checkBounds(vipRows, 'vipRows');
  checkBounds(coupleRows, 'coupleRows');

  if (vipRows && coupleRows) {
    const vipSet = new Set(vipRows);
    for (const label of coupleRows) {
      if (vipSet.has(label)) {
        throw new HttpError(
          422,
          'VALIDATION_ERROR',
          `Hàng "${label}" không thể đồng thời thuộc cả vipRows và coupleRows`,
          [{ field: 'coupleRows', message: `Hàng "${label}" bị trùng với vipRows` }],
        );
      }
    }
  }
}

/**
 * Xác định phân vùng hàng VIP và hàng ghế đôi:
 * - Nếu quản trị viên truyền tường minh `vipRows` hoặc `coupleRows`, tuân theo cấu hình đó.
 * - Nếu không truyền (chế độ sinh mặc định), áp dụng quy ước demo của `02_cinemas_auditoriums_seats.js`
 *   để phòng >= 4 hàng (như 8x10) có đủ 3 loại ghế `standard`, `vip`, `couple`.
 */
export function resolveRowZones(rowCount, colCount, { vipRows, coupleRows } = {}) {
  const allRows = Array.from({ length: rowCount }, (_, i) => indexToRowLabel(i));
  const explicitCoupleRows = coupleRows !== undefined;

  if (vipRows !== undefined || coupleRows !== undefined) {
    return {
      vipSet: new Set(vipRows ?? []),
      coupleSet: new Set(coupleRows ?? []),
      explicitCoupleRows,
    };
  }

  const coupleSet = new Set();
  const vipSet = new Set();

  if (rowCount >= 4 && colCount >= 2) {
    coupleSet.add(allRows[rowCount - 1]);
    const standardEndRow = Math.max(1, Math.floor(rowCount / 3));
    for (let i = standardEndRow; i < rowCount - 1; i += 1) {
      vipSet.add(allRows[i]);
    }
  } else if (rowCount === 3) {
    vipSet.add(allRows[1]);
    if (colCount >= 2) coupleSet.add(allRows[2]);
  }

  return { vipSet, coupleSet, explicitCoupleRows: false };
}

/**
 * Sinh danh sách ghế theo kích thước `rowCount × colCount`.
 * - Nếu người dùng chỉ định tường minh `coupleRows` trên phòng có `colCount` lẻ (hoặc `< 2`),
 *   trả 422 `INVALID_COUPLE_GROUP` thay vì âm thầm biến đổi cấu hình quản trị viên.
 * - Ở chế độ sinh mặc định (không truyền `coupleRows`), nếu `colCount` lẻ trên hàng cuối,
 *   ghế cuối trở thành `standard` (`coupleGroup: null`) giống quy ước seed #6 để mỗi `coupleGroup` luôn có đúng 2 ghế.
 */
export function generateSeatLayout({ rowCount, colCount, vipRows, coupleRows }) {
  validateRowZones(rowCount, { vipRows, coupleRows });
  const { vipSet, coupleSet, explicitCoupleRows } = resolveRowZones(rowCount, colCount, { vipRows, coupleRows });

  if (explicitCoupleRows && coupleSet.size > 0 && (colCount < 2 || colCount % 2 === 1)) {
    throw new HttpError(
      422,
      'INVALID_COUPLE_GROUP',
      `Không thể cấu hình hàng ghế đôi cho phòng có số cột lẻ (${colCount}) vì mỗi nhóm ghế đôi phải gồm đúng 2 ghế`,
    );
  }

  const seats = [];

  for (let r = 0; r < rowCount; r += 1) {
    const rowLabel = indexToRowLabel(r);
    const isCoupleRow = coupleSet.has(rowLabel);
    const isVipRow = !isCoupleRow && vipSet.has(rowLabel);

    for (let col = 1; col <= colCount; col += 1) {
      if (isCoupleRow) {
        const isTrailingOddSeat = colCount % 2 === 1 && col === colCount;
        if (isTrailingOddSeat) {
          seats.push({
            rowLabel,
            seatNumber: col,
            seatType: 'standard',
            coupleGroup: null,
            isActive: true,
          });
        } else {
          const pairIndex = Math.ceil(col / 2);
          seats.push({
            rowLabel,
            seatNumber: col,
            seatType: 'couple',
            coupleGroup: `${rowLabel}-${String(pairIndex).padStart(2, '0')}`,
            isActive: true,
          });
        }
      } else {
        seats.push({
          rowLabel,
          seatNumber: col,
          seatType: isVipRow ? 'vip' : 'standard',
          coupleGroup: null,
          isActive: true,
        });
      }
    }
  }

  return seats;
}

/**
 * Kiểm chứng tính hợp lệ của ma trận ghế:
 * 1. Không trùng `(rowLabel, seatNumber)` → 409 `SEAT_DUPLICATE`.
 * 2. Nhãn hàng `rowLabel` nằm trong phạm vi `A..indexToRowLabel(rowCount - 1)` → 422 `VALIDATION_ERROR`.
 * 3. Số ghế không vượt quá `colCount` phòng chiếu → 422 `VALIDATION_ERROR`.
 * 4. Ghế `couple` bắt buộc có `coupleGroup`; ghế thường/VIP không được có `coupleGroup`.
 * 5. Mỗi `coupleGroup` phải gồm đúng 2 ghế nằm cùng một hàng và liền kề nhau → 422 `INVALID_COUPLE_GROUP`.
 */
export function validateSeatLayout(seats, { rowCount, colCount } = {}) {
  const seenPositions = new Set();
  const coupleGroups = new Map();
  const maxRowLabel = rowCount ? indexToRowLabel(rowCount - 1) : null;

  for (const seat of seats) {
    const posKey = `${seat.rowLabel}:${seat.seatNumber}`;
    if (seenPositions.has(posKey)) {
      throw new HttpError(409, 'SEAT_DUPLICATE', `Trùng vị trí ghế ${seat.rowLabel}${seat.seatNumber}`, [
        { field: 'seats', message: `Ghế ${seat.rowLabel}${seat.seatNumber} xuất hiện nhiều hơn một lần` },
      ]);
    }
    seenPositions.add(posKey);

    if (rowCount) {
      const rowIdx = rowLabelToIndex(seat.rowLabel);
      if (rowIdx < 0 || rowIdx >= rowCount) {
        throw new HttpError(
          422,
          'VALIDATION_ERROR',
          `Nhãn hàng "${seat.rowLabel}" của ghế ${seat.rowLabel}${seat.seatNumber} vượt quá số hàng của phòng chiếu (hợp lệ: A–${maxRowLabel})`,
          [{ field: 'seats', message: `Hàng "${seat.rowLabel}" vượt quá phạm vi A–${maxRowLabel}` }],
        );
      }
    }

    if (colCount && seat.seatNumber > colCount) {
      throw new HttpError(
        422,
        'VALIDATION_ERROR',
        `Số ghế ${seat.rowLabel}${seat.seatNumber} vượt quá số cột của phòng chiếu (${colCount})`,
      );
    }

    if (seat.seatType === 'couple') {
      const group = seat.coupleGroup?.trim();
      if (!group) {
        throw new HttpError(
          422,
          'INVALID_COUPLE_GROUP',
          `Ghế đôi ${seat.rowLabel}${seat.seatNumber} thiếu coupleGroup`,
        );
      }
      if (!coupleGroups.has(group)) coupleGroups.set(group, []);
      coupleGroups.get(group).push(seat);
    } else if (seat.coupleGroup) {
      throw new HttpError(
        422,
        'INVALID_COUPLE_GROUP',
        `Ghế ${seat.rowLabel}${seat.seatNumber} loại ${seat.seatType} không được có coupleGroup`,
      );
    }
  }

  for (const [group, members] of coupleGroups.entries()) {
    if (members.length !== 2) {
      throw new HttpError(
        422,
        'INVALID_COUPLE_GROUP',
        `Nhóm ghế đôi "${group}" phải có đúng 2 ghế (hiện có ${members.length})`,
      );
    }
    const [first, second] = members;
    if (first.rowLabel !== second.rowLabel || Math.abs(first.seatNumber - second.seatNumber) !== 1) {
      throw new HttpError(
        422,
        'INVALID_COUPLE_GROUP',
        `Nhóm ghế đôi "${group}" phải gồm 2 ghế liền kề trên cùng một hàng`,
      );
    }
    if (Boolean(first.isActive ?? true) !== Boolean(second.isActive ?? true)) {
      throw new HttpError(
        422,
        'INVALID_COUPLE_GROUP',
        `Nhóm ghế đôi "${group}" phải có trạng thái hoạt động (isActive) đồng nhất giữa 2 ghế`,
      );
    }
  }
}

/** Sắp xếp nhãn hàng (A..Z trước AA..ZZ) và số ghế tăng dần, dựng ma trận theo hàng & thống kê. */
export function buildSeatMatrix(seatDtos) {
  const sorted = [...seatDtos].sort((a, b) => {
    if (a.rowLabel.length !== b.rowLabel.length) return a.rowLabel.length - b.rowLabel.length;
    if (a.rowLabel !== b.rowLabel) return a.rowLabel.localeCompare(b.rowLabel);
    return a.seatNumber - b.seatNumber;
  });

  const rowMap = new Map();
  const summary = { total: sorted.length, active: 0, standard: 0, vip: 0, couple: 0 };

  for (const seat of sorted) {
    if (seat.isActive) summary.active += 1;
    if (seat.seatType === 'standard') summary.standard += 1;
    else if (seat.seatType === 'vip') summary.vip += 1;
    else if (seat.seatType === 'couple') summary.couple += 1;

    if (!rowMap.has(seat.rowLabel)) rowMap.set(seat.rowLabel, []);
    rowMap.get(seat.rowLabel).push(seat);
  }

  const matrix = Array.from(rowMap.entries()).map(([rowLabel, seats]) => ({
    rowLabel,
    seats,
  }));

  return { summary, matrix, seats: sorted };
}
