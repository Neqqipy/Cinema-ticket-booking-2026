export const FORMAT_OPTIONS = Object.freeze([
  { value: 'all', label: 'Tất cả định dạng' },
  { value: '2d', label: '2D' },
  { value: '3d', label: '3D' },
  { value: 'imax', label: 'IMAX' },
]);

export const DISCOVERY_FORMAT_OPTIONS = Object.freeze([
  { value: 'all', label: 'Tất cả định dạng' },
  { value: '2D', label: '2D' },
  { value: '3D', label: '3D' },
  { value: 'IMAX', label: 'IMAX' },
]);

export const TIME_SLOT_OPTIONS = Object.freeze([
  { value: 'all', label: 'Mọi khung giờ' },
  { value: 'morning', label: 'Sáng (trước 12:00)' },
  { value: 'afternoon', label: 'Chiều (12:00 - 17:00)' },
  { value: 'evening', label: 'Tối (17:00 - 21:00)' },
  { value: 'late', label: 'Khuya (sau 21:00)' },
]);

export const MOVIE_STATUS_TABS = Object.freeze([
  { value: 'now_showing', label: 'Phim đang chiếu' },
  { value: 'coming_soon', label: 'Phim sắp chiếu' },
]);

const FORMAT_VALUES = new Set(FORMAT_OPTIONS.map((option) => option.value));
const DISCOVERY_FORMAT_VALUES = new Set(DISCOVERY_FORMAT_OPTIONS.map((option) => option.value));
const TIME_SLOT_VALUES = new Set(TIME_SLOT_OPTIONS.map((option) => option.value));
const STATUS_VALUES = new Set(MOVIE_STATUS_TABS.map((tab) => tab.value));
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_QUERY_LENGTH = 100;

/**
 * Kiểm tra chuỗi `YYYY-MM-DD` có phải ngày lịch thực sự tồn tại (chặn `2026-02-31`, `2026-13-01`, ...).
 */
export function isValidCalendarDate(dateStr) {
  const match = DATE_REGEX.exec(dateStr ?? '');
  if (!match) {
    return false;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * Bộ lọc danh sách phim đặt trên URL (`?q=&format=`) để chia sẻ, tải lại hay Back/Forward
 * đều giữ nguyên kết quả. Giá trị lạ trên URL được đưa về mặc định thay vì làm vỡ trang.
 */
export function parseMovieFilters(searchParams) {
  const query = (searchParams.get('q') ?? '').slice(0, MAX_QUERY_LENGTH);
  const rawFormat = (searchParams.get('format') ?? 'all').toLowerCase();
  const format = FORMAT_VALUES.has(rawFormat) ? rawFormat : 'all';
  return { query, format };
}

export function movieFiltersLoader({ request }) {
  return parseMovieFilters(new URL(request.url).searchParams);
}

export function filterMovies(movies, { query, format }) {
  const normalizedQuery = query.trim().toLowerCase();
  return movies.filter((movie) => {
    const matchesFormat = format === 'all' || movie.format.toLowerCase().includes(format);
    const matchesQuery =
      !normalizedQuery ||
      movie.title.toLowerCase().includes(normalizedQuery) ||
      movie.cinema.toLowerCase().includes(normalizedQuery);
    return matchesFormat && matchesQuery;
  });
}

/**
 * Bộ lọc đa tiêu chí đồng bộ URL cho trang Khám phá phim & Lịch chiếu (`/showtimes`).
 */
export function parseDiscoveryFilters(searchParams) {
  const q = (searchParams.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH);
  const rawCinemaId = (searchParams.get('cinemaId') ?? '').trim();
  const cinemaId = UUID_REGEX.test(rawCinemaId) ? rawCinemaId : '';

  const rawDate = (searchParams.get('date') ?? '').trim();
  const date = isValidCalendarDate(rawDate) ? rawDate : '';

  const rawFormat = (searchParams.get('format') ?? 'all').trim().toUpperCase();
  const format = DISCOVERY_FORMAT_VALUES.has(rawFormat) ? rawFormat : 'all';

  const rawSlot = (searchParams.get('timeSlot') ?? 'all').trim().toLowerCase();
  const timeSlot = TIME_SLOT_VALUES.has(rawSlot) ? rawSlot : 'all';

  const rawGenreId = (searchParams.get('genreId') ?? '').trim();
  const genreId = UUID_REGEX.test(rawGenreId) ? rawGenreId : '';

  const rawStatus = (searchParams.get('status') ?? 'now_showing').trim().toLowerCase();
  const status = STATUS_VALUES.has(rawStatus) ? rawStatus : 'now_showing';

  return { q, cinemaId, date, format, timeSlot, genreId, status };
}

/**
 * Trả về ngày hiện tại dạng `YYYY-MM-DD` theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`).
 */
export function getTodayVnDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '12';
  const day = parts.find((p) => p.type === 'day')?.value ?? '22';
  return `${year}-${month}-${day}`;
}

/**
 * Tính khoảng thời gian UTC (`from`, `to`) từ ngày Việt Nam (`YYYY-MM-DD`) và khung giờ.
 * Khi `clampToNow = true`, luôn kẹp `from >= now` để chỉ lấy các suất chiếu từ thời điểm hiện tại trở về sau.
 */
export function getShowtimeDateRangeUtc(dateStr, timeSlot = 'all', { clampToNow = false, now = new Date() } = {}) {
  const nowIso = now instanceof Date && !Number.isNaN(now.getTime()) ? now.toISOString() : new Date().toISOString();

  if (!isValidCalendarDate(dateStr)) {
    return { from: clampToNow ? nowIso : undefined, to: undefined };
  }

  const slotRanges = {
    morning: ['00:00:00.000', '11:59:59.999'],
    afternoon: ['12:00:00.000', '16:59:59.999'],
    evening: ['17:00:00.000', '20:59:59.999'],
    late: ['21:00:00.000', '23:59:59.999'],
    all: ['00:00:00.000', '23:59:59.999'],
  };
  const [startHms, endHms] = slotRanges[timeSlot] ?? slotRanges.all;

  const rawFromDate = new Date(`${dateStr}T${startHms}+07:00`);
  const toIso = new Date(`${dateStr}T${endHms}+07:00`).toISOString();
  const fromIso = clampToNow && rawFromDate.getTime() < new Date(nowIso).getTime() ? nowIso : rawFromDate.toISOString();

  return {
    from: fromIso,
    to: toIso,
  };
}

/**
 * Kiểm tra một mốc thời gian ISO UTC có rơi vào khung giờ Việt Nam (`Asia/Ho_Chi_Minh`) hay không.
 */
export function matchesTimeSlotVn(isoDateTime, timeSlot = 'all') {
  if (!timeSlot || timeSlot === 'all') {
    return true;
  }
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  const hour = Number.parseInt(hourStr, 10);

  if (timeSlot === 'morning') return hour < 12;
  if (timeSlot === 'afternoon') return hour >= 12 && hour < 17;
  if (timeSlot === 'evening') return hour >= 17 && hour < 21;
  if (timeSlot === 'late') return hour >= 21;
  return true;
}

/**
 * Tách nhãn tháng/ngày (`TH12`, `22`) theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`).
 */
export function getVnMonthDay(isoDateTime) {
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) {
    return { monthLabel: 'TH--', dayLabel: '--' };
  }
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    month: 'numeric',
    day: '2-digit',
  }).formatToParts(date);
  const month = parts.find((p) => p.type === 'month')?.value ?? '--';
  const day = parts.find((p) => p.type === 'day')?.value ?? '--';
  return { monthLabel: `TH${month}`, dayLabel: day };
}
