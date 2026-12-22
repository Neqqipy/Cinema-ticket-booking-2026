export const SEAT_BRUSH_MODES = Object.freeze({
  STANDARD: 'standard',
  VIP: 'vip',
  COUPLE: 'couple',
  MAINTENANCE: 'maintenance',
});

export function seatKey(rowLabel, seatNumber) {
  return `${rowLabel}:${seatNumber}`;
}

export function buildInitialDraftSeats(auditorium, serverSeats = []) {
  const rowCount = auditorium?.rowCount ?? 0;
  const colCount = auditorium?.colCount ?? 0;
  const existingMap = new Map(serverSeats.map((s) => [seatKey(s.rowLabel, s.seatNumber), s]));

  const seats = [];
  for (let r = 0; r < rowCount; r += 1) {
    const rowLabel = String.fromCharCode(65 + r);
    for (let c = 1; c <= colCount; c += 1) {
      const found = existingMap.get(seatKey(rowLabel, c));
      if (found) {
        seats.push({
          rowLabel: found.rowLabel,
          seatNumber: found.seatNumber,
          seatType: found.seatType,
          coupleGroup: found.coupleGroup ?? null,
          isActive: Boolean(found.isActive),
        });
      } else {
        seats.push({
          rowLabel,
          seatNumber: c,
          seatType: 'standard',
          coupleGroup: null,
          isActive: true,
        });
      }
    }
  }
  return seats;
}

function unpairGroup(seats, groupId) {
  if (!groupId) {
    return seats;
  }
  return seats.map((s) => (s.coupleGroup === groupId ? { ...s, seatType: 'standard', coupleGroup: null } : s));
}

/**
 * Áp dụng chế độ cọ lên 1 ghế cụ thể, luôn bảo toàn bất biến cặp ghế đôi:
 * - Mỗi `coupleGroup` luôn có đúng 2 ghế liền kề cùng hàng và cùng `isActive`.
 * - Khi đổi 1 ghế trong cặp sang Thường/VIP, ghế còn lại tự chuyển về Thường (`coupleGroup: null`).
 * - Khi bật/tắt Bảo trì trên 1 ghế đôi, cả cặp đổi `isActive` cùng lúc.
 */
export function applyBrushToSeat(seats, rowLabel, seatNumber, mode) {
  const target = seats.find((s) => s.rowLabel === rowLabel && s.seatNumber === seatNumber);
  if (!target) {
    return { seats, warning: null };
  }

  if (mode === SEAT_BRUSH_MODES.STANDARD || mode === SEAT_BRUSH_MODES.VIP) {
    let next = target.coupleGroup ? unpairGroup(seats, target.coupleGroup) : seats;
    next = next.map((s) =>
      s.rowLabel === rowLabel && s.seatNumber === seatNumber
        ? { ...s, seatType: mode, coupleGroup: null, isActive: true }
        : s,
    );
    return { seats: next, warning: null };
  }

  if (mode === SEAT_BRUSH_MODES.MAINTENANCE) {
    const nextActive = !target.isActive;
    if (target.coupleGroup) {
      const next = seats.map((s) => (s.coupleGroup === target.coupleGroup ? { ...s, isActive: nextActive } : s));
      return { seats: next, warning: null };
    }
    const next = seats.map((s) =>
      s.rowLabel === rowLabel && s.seatNumber === seatNumber ? { ...s, isActive: nextActive } : s,
    );
    return { seats: next, warning: null };
  }

  if (mode === SEAT_BRUSH_MODES.COUPLE) {
    const rowSeats = seats.filter((s) => s.rowLabel === rowLabel).sort((a, b) => a.seatNumber - b.seatNumber);
    if (rowSeats.length < 2) {
      return { seats, warning: `Hàng ${rowLabel} chỉ có 1 ghế nên không thể ghép cặp ghế đôi.` };
    }

    const rightNeighbor = rowSeats.find((s) => s.seatNumber === seatNumber + 1);
    const leftNeighbor = rowSeats.find((s) => s.seatNumber === seatNumber - 1);
    const partner = rightNeighbor ?? leftNeighbor;
    if (!partner) {
      return { seats, warning: `Không tìm thấy ghế liền kề với ${rowLabel}${seatNumber} để ghép cặp.` };
    }

    const leftNum = Math.min(target.seatNumber, partner.seatNumber);
    const rightNum = Math.max(target.seatNumber, partner.seatNumber);
    const newGroup = `${rowLabel}-${leftNum}-${rightNum}`;

    let next = seats;
    if (target.coupleGroup) {
      next = unpairGroup(next, target.coupleGroup);
    }
    if (partner.coupleGroup && partner.coupleGroup !== target.coupleGroup) {
      next = unpairGroup(next, partner.coupleGroup);
    }

    next = next.map((s) =>
      s.rowLabel === rowLabel && (s.seatNumber === leftNum || s.seatNumber === rightNum)
        ? { ...s, seatType: 'couple', coupleGroup: newGroup, isActive: true }
        : s,
    );
    return { seats: next, warning: null };
  }

  return { seats, warning: null };
}

/**
 * Áp dụng nhanh một chế độ cho toàn bộ 1 hàng ghế.
 * Với chế độ `couple`: ghép từng cặp (1,2), (3,4)...; nếu số cột lẻ, ghế cuối giữ loại `standard`.
 */
export function applyBrushToRow(seats, rowLabel, mode) {
  const rowSeats = seats.filter((s) => s.rowLabel === rowLabel).sort((a, b) => a.seatNumber - b.seatNumber);
  if (rowSeats.length === 0) {
    return { seats, warning: null };
  }

  if (mode === SEAT_BRUSH_MODES.STANDARD || mode === SEAT_BRUSH_MODES.VIP) {
    const next = seats.map((s) =>
      s.rowLabel === rowLabel ? { ...s, seatType: mode, coupleGroup: null, isActive: true } : s,
    );
    return { seats: next, warning: null };
  }

  if (mode === SEAT_BRUSH_MODES.MAINTENANCE) {
    const allInactive = rowSeats.every((s) => !s.isActive);
    const nextActive = allInactive;
    const next = seats.map((s) => (s.rowLabel === rowLabel ? { ...s, isActive: nextActive } : s));
    return { seats: next, warning: null };
  }

  if (mode === SEAT_BRUSH_MODES.COUPLE) {
    if (rowSeats.length < 2) {
      return { seats, warning: `Hàng ${rowLabel} cần ít nhất 2 ghế để tạo hàng ghế đôi.` };
    }
    const pairMap = new Map();
    for (let i = 0; i + 1 < rowSeats.length; i += 2) {
      const left = rowSeats[i].seatNumber;
      const right = rowSeats[i + 1].seatNumber;
      const group = `${rowLabel}-${left}-${right}`;
      pairMap.set(left, group);
      pairMap.set(right, group);
    }
    const next = seats.map((s) => {
      if (s.rowLabel !== rowLabel) {
        return s;
      }
      const group = pairMap.get(s.seatNumber);
      if (group) {
        return { ...s, seatType: 'couple', coupleGroup: group, isActive: true };
      }
      return { ...s, seatType: 'standard', coupleGroup: null, isActive: true };
    });
    const warning =
      rowSeats.length % 2 === 1
        ? `Hàng ${rowLabel} có số ghế lẻ nên ghế cuối (${rowLabel}${rowSeats[rowSeats.length - 1].seatNumber}) được giữ loại Thường.`
        : null;
    return { seats: next, warning };
  }

  return { seats, warning: null };
}

export function groupSeatsByRow(seats) {
  const map = new Map();
  for (const seat of seats) {
    if (!map.has(seat.rowLabel)) {
      map.set(seat.rowLabel, []);
    }
    map.get(seat.rowLabel).push(seat);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([rowLabel, rowSeats]) => ({
      rowLabel,
      seats: rowSeats.sort((a, b) => a.seatNumber - b.seatNumber),
    }));
}

export function summarizeSeats(seats) {
  let active = 0;
  let standard = 0;
  let vip = 0;
  let couple = 0;
  let maintenance = 0;

  for (const seat of seats) {
    if (seat.isActive) {
      active += 1;
    } else {
      maintenance += 1;
    }
    if (seat.seatType === 'vip') {
      vip += 1;
    } else if (seat.seatType === 'couple') {
      couple += 1;
    } else {
      standard += 1;
    }
  }

  return {
    total: seats.length,
    active,
    standard,
    vip,
    couple,
    maintenance,
  };
}
