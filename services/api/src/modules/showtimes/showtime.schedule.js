/** Thời gian dọn phòng mặc định giữa 2 suất chiếu liên tiếp (phút). */
export const DEFAULT_CLEANING_MINUTES = 15;

const MINUTE_MS = 60 * 1000;

/**
 * Tính thời điểm kết thúc suất chiếu (UTC) bao gồm thời lượng phim và thời gian dọn phòng.
 *
 * @param {Date | string} startsAt
 * @param {number} durationMinutes
 * @param {number} [cleaningMinutes]
 * @returns {Date}
 */
export function computeShowtimeEndsAt(startsAt, durationMinutes, cleaningMinutes = DEFAULT_CLEANING_MINUTES) {
  const startDate = startsAt instanceof Date ? new Date(startsAt.getTime()) : new Date(startsAt);
  if (Number.isNaN(startDate.getTime())) {
    throw new RangeError('startsAt phải là thời điểm hợp lệ');
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) {
    throw new RangeError('durationMinutes phải là số nguyên dương');
  }
  if (!Number.isInteger(cleaningMinutes) || cleaningMinutes < 0) {
    throw new RangeError('cleaningMinutes phải là số nguyên không âm');
  }

  return new Date(startDate.getTime() + (durationMinutes + cleaningMinutes) * MINUTE_MS);
}

/**
 * Kiểm tra hai khoảng thời gian nửa mở `[startsAt, endsAt)` có chồng lấp nhau không.
 * Hai suất chiếu nối tiếp nhau sát mốc (`a.endsAt === b.startsAt`) không tính là chồng lấp.
 *
 * @param {{ startsAt: Date | string, endsAt: Date | string }} first
 * @param {{ startsAt: Date | string, endsAt: Date | string }} second
 * @returns {boolean}
 */
export function hasTimeOverlap(first, second) {
  const firstStart = new Date(first.startsAt).getTime();
  const firstEnd = new Date(first.endsAt).getTime();
  const secondStart = new Date(second.startsAt).getTime();
  const secondEnd = new Date(second.endsAt).getTime();

  return firstStart < secondEnd && firstEnd > secondStart;
}
