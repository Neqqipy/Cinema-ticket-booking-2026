import { VIETNAM_TIMEZONE } from '@/lib/intl';

export const DEFAULT_CLEANING_MINUTES = 15;
const MINUTE_MS = 60 * 1000;
const DATETIME_LOCAL_REGEX = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/;

/**
 * Máy trạng thái vòng đời suất chiếu (đồng bộ 1-1 với `showtime.lifecycle.js` ở API).
 */
export const SHOWTIME_ALLOWED_TRANSITIONS = Object.freeze({
  draft: Object.freeze(['on_sale', 'cancelled']),
  on_sale: Object.freeze(['started', 'cancelled']),
  started: Object.freeze(['completed']),
  completed: Object.freeze([]),
  cancelled: Object.freeze([]),
});

export const SHOWTIME_STATUS_META = Object.freeze({
  draft: { label: 'Nháp', variant: 'outline' },
  on_sale: { label: 'Đang mở bán', variant: 'success' },
  started: { label: 'Đang chiếu', variant: 'accent' },
  completed: { label: 'Đã kết thúc', variant: 'secondary' },
  cancelled: { label: 'Đã hủy', variant: 'destructive' },
});

export const BOOKING_STATUS_META = Object.freeze({
  confirmed: { label: 'Đã thanh toán', variant: 'success' },
  pending_payment: { label: 'Chờ thanh toán', variant: 'warning' },
  cancelled: { label: 'Đã hủy', variant: 'destructive' },
  expired: { label: 'Hết hạn', variant: 'outline' },
});

export const TRANSITION_ACTION_LABELS = Object.freeze({
  on_sale: 'Mở bán',
  started: 'Bắt đầu chiếu',
  completed: 'Hoàn tất',
  cancelled: 'Hủy suất',
});

/**
 * Chuyển giá trị từ `<input type="datetime-local">` (giờ Việt Nam UTC+7)
 * sang chuỗi ISO 8601 UTC (`...Z`) để gửi lên API Showtimes.
 */
export function vnDateTimeLocalToIsoUtc(localValue) {
  const trimmed = String(localValue ?? '').trim();
  const match = DATETIME_LOCAL_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }
  const [, datePart, hmPart, secPart] = match;
  const [y, m, d] = datePart.split('-').map((n) => Number.parseInt(n, 10));
  const calCheck = new Date(Date.UTC(y, m - 1, d));
  if (calCheck.getUTCFullYear() !== y || calCheck.getUTCMonth() !== m - 1 || calCheck.getUTCDate() !== d) {
    return null;
  }
  const seconds = secPart ?? '00';
  const parsed = new Date(`${datePart}T${hmPart}:${seconds}+07:00`);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

/**
 * Chuyển timestamp ISO UTC sang chuỗi `YYYY-MM-DDTHH:mm` theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`)
 * để điền sẵn vào `<input type="datetime-local">`.
 */
export function isoUtcToVnDateTimeLocal(isoValue) {
  if (!isoValue) {
    return '';
  }
  const date = isoValue instanceof Date ? isoValue : new Date(isoValue);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VIETNAM_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  if (!map.year || !map.month || !map.day || !map.hour || !map.minute) {
    return '';
  }
  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
}

/**
 * Trả về mốc `YYYY-MM-DDTHH:mm` tối thiểu trong tương lai (mặc định +5 phút theo giờ Việt Nam).
 */
export function getMinVnDateTimeLocal(now = new Date(), offsetMinutes = 5) {
  return isoUtcToVnDateTimeLocal(new Date(now.getTime() + offsetMinutes * MINUTE_MS));
}

/**
 * Dự tính thời điểm kết thúc suất chiếu (đã gồm thời gian dọn phòng) để hiển thị xem trước trên form.
 */
export function estimateShowtimeEndsAtIso(localStartsAt, durationMinutes, cleaningMinutes = DEFAULT_CLEANING_MINUTES) {
  const startsAtIso = vnDateTimeLocalToIsoUtc(localStartsAt);
  const safeDuration = Number(durationMinutes);
  if (!startsAtIso || !Number.isFinite(safeDuration) || safeDuration <= 0) {
    return null;
  }
  const startDate = new Date(startsAtIso);
  return new Date(startDate.getTime() + (safeDuration + cleaningMinutes) * MINUTE_MS).toISOString();
}

/**
 * Chuyển một ngày lọc `YYYY-MM-DD` sang khoảng ISO UTC theo giờ Việt Nam (`+07:00`).
 */
export function vnDateFilterToIsoBound(dateStr, bound) {
  const trimmed = String(dateStr ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return undefined;
  }
  const suffix = bound === 'end' ? 'T23:59:59.999+07:00' : 'T00:00:00.000+07:00';
  const parsed = new Date(`${trimmed}${suffix}`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}
