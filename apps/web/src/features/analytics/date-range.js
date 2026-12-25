import { getTodayVnDate, isValidCalendarDate } from '@/features/catalog/movie-filters';
import { formatCurrency, formatNumber } from '@/lib/intl';

export const ANALYTICS_MAX_RANGE_DAYS = 366;

export const DATE_RANGE_PRESETS = Object.freeze([
  { id: '7d', label: '7 ngày' },
  { id: '14d', label: '14 ngày' },
  { id: '30d', label: '30 ngày' },
  { id: 'month', label: 'Tháng này' },
]);

export const GROUP_BY_OPTIONS = Object.freeze([
  { value: 'day', label: 'Theo ngày' },
  { value: 'week', label: 'Theo tuần' },
  { value: 'month', label: 'Theo tháng' },
]);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseDateKeyUtc(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcDateKey(date) {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftDateKey(dateKey, deltaDays) {
  const utc = parseDateKeyUtc(dateKey);
  return formatUtcDateKey(new Date(utc.getTime() + deltaDays * MS_PER_DAY));
}

/**
 * Tính cặp mốc `from` / `to` dạng `YYYY-MM-DD` theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`)
 * cho các nút chọn nhanh khoảng thời gian.
 */
export function getPresetDateRange(presetId, now = new Date()) {
  const today = getTodayVnDate(now);
  if (presetId === '14d') {
    return { from: shiftDateKey(today, -13), to: today };
  }
  if (presetId === '30d') {
    return { from: shiftDateKey(today, -29), to: today };
  }
  if (presetId === 'month') {
    const [year, month] = today.split('-');
    return { from: `${year}-${month}-01`, to: today };
  }
  return { from: shiftDateKey(today, -6), to: today };
}

/**
 * Kiểm tra xem cặp `from` / `to` hiện tại có khớp một preset chọn nhanh hay không.
 */
export function detectActivePreset(from, to, now = new Date()) {
  for (const preset of DATE_RANGE_PRESETS) {
    const range = getPresetDateRange(preset.id, now);
    if (range.from === from && range.to === to) {
      return preset.id;
    }
  }
  return 'custom';
}

/**
 * Kiểm tra hợp lệ khoảng ngày thống kê khớp ràng buộc API (`from <= to` và tối đa 366 ngày).
 */
export function validateAnalyticsDateRange(from, to) {
  if (!from || !to) {
    return 'Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.';
  }
  if (!isValidCalendarDate(from) || !isValidCalendarDate(to)) {
    return 'Ngày chọn chưa đúng định dạng lịch hợp lệ.';
  }
  const fromUtc = parseDateKeyUtc(from);
  const toUtc = parseDateKeyUtc(to);
  if (fromUtc.getTime() > toUtc.getTime()) {
    return 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.';
  }
  const spanDays = (toUtc.getTime() - fromUtc.getTime()) / MS_PER_DAY;
  if (spanDays > ANALYTICS_MAX_RANGE_DAYS) {
    return `Khoảng thời gian thống kê tối đa ${ANALYTICS_MAX_RANGE_DAYS} ngày.`;
  }
  return null;
}

/**
 * Định dạng nhãn trục X ngắn gọn trên biểu đồ Recharts theo đơn vị `groupBy`.
 */
export function formatPeriodAxisLabel(period, groupBy = 'day') {
  if (!period) return '';
  if (groupBy === 'day') {
    const parts = String(period).split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}`;
    }
  }
  if (groupBy === 'week') {
    const match = /^(\d{4})-W(\d{2})$/.exec(String(period));
    if (match) {
      return `T${match[2]}/${match[1].slice(2)}`;
    }
  }
  if (groupBy === 'month') {
    const parts = String(period).split('-');
    if (parts.length === 2) {
      return `${parts[1]}/${parts[0].slice(2)}`;
    }
  }
  return String(period);
}

/**
 * Định dạng tiêu đề đầy đủ trên Tooltip theo chuẩn Việt Nam.
 */
export function formatPeriodFullLabel(period, periodStart, groupBy = 'day') {
  if (groupBy === 'day' && isValidCalendarDate(periodStart ?? period)) {
    const [year, month, day] = (periodStart ?? period).split('-');
    return `Ngày ${day}/${month}/${year}`;
  }
  if (groupBy === 'week') {
    const match = /^(\d{4})-W(\d{2})$/.exec(String(period ?? ''));
    if (match && isValidCalendarDate(periodStart)) {
      const [year, month, day] = periodStart.split('-');
      return `Tuần ${Number(match[2])} (từ ${day}/${month}/${year})`;
    }
  }
  if (groupBy === 'month') {
    const parts = String(period ?? '').split('-');
    if (parts.length === 2) {
      return `Tháng ${parts[1]}/${parts[0]}`;
    }
  }
  return String(period ?? '');
}

/**
 * Rút gọn số tiền VND cho nhãn trục Y của biểu đồ (tooltip vẫn hiển thị đầy đủ chuẩn `Intl` VND).
 */
export function formatCompactVnd(value) {
  const numeric = Number(value) || 0;
  if (numeric === 0) {
    return formatCurrency(0);
  }
  if (Math.abs(numeric) >= 1_000_000_000) {
    return `${formatNumber(numeric / 1_000_000_000, 1)} tỷ`;
  }
  if (Math.abs(numeric) >= 1_000_000) {
    return `${formatNumber(numeric / 1_000_000, 1)} tr`;
  }
  if (Math.abs(numeric) >= 1_000) {
    return `${formatNumber(numeric / 1_000, 0)}K`;
  }
  return formatCurrency(numeric);
}

/**
 * Rút gọn tên dài cho nhãn trục biểu đồ ngang để tránh tràn khung trên màn hình nhỏ.
 */
export function truncateAxisLabel(text, maxChars = 18) {
  const value = String(text ?? '').trim();
  if (value.length <= maxChars) {
    return value;
  }
  return `${value.slice(0, maxChars - 1)}…`;
}

/**
 * Chia nhãn chữ thành 1 hoặc 2 dòng cân đối theo ranh giới từ (không cắt giữa chữ,
 * chỉ dùng dấu ba chấm nếu vượt quá sức chứa cả 2 dòng).
 */
export function wrapLabelToTwoLines(text, maxLineChars = 14) {
  const clean = String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!clean) return [''];
  if (clean.length <= maxLineChars) return [clean];

  const words = clean.split(' ');
  if (words.length === 1) {
    return [truncateAxisLabel(clean, maxLineChars)];
  }

  // Tìm điểm ngắt giữa 2 dòng sao cho cả 2 dòng đều gọn và cân đối nhất
  let bestSplit = -1;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 1; i < words.length; i += 1) {
    const first = words.slice(0, i).join(' ');
    const second = words.slice(i).join(' ');
    if (first.length <= maxLineChars && second.length <= maxLineChars) {
      const score = Math.abs(first.length - second.length);
      if (score < bestScore) {
        bestScore = score;
        bestSplit = i;
      }
    }
  }

  if (bestSplit !== -1) {
    return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
  }

  // Nếu tổng độ dài vượt 2 dòng: lấp tối đa dòng 1 theo từ rồi rút gọn gọn dòng 2
  const firstLineWords = [];
  let idx = 0;
  while (idx < words.length) {
    const candidate = [...firstLineWords, words[idx]].join(' ');
    if (candidate.length <= maxLineChars || firstLineWords.length === 0) {
      firstLineWords.push(words[idx]);
      idx += 1;
    } else {
      break;
    }
  }
  const firstLine = truncateAxisLabel(firstLineWords.join(' '), maxLineChars);
  const remaining = words.slice(idx).join(' ');
  if (!remaining) {
    return [firstLine];
  }
  return [firstLine, truncateAxisLabel(remaining, maxLineChars)];
}

/**
 * Quyết định có nên chuyển nhãn trục X của biểu đồ cột đứng sang dạng gọn `#1, #2...`
 * kèm bảng chú giải bên dưới hay không dựa trên độ rộng thực tế của mỗi cột.
 */
export function shouldUseCompactRankLabels({
  containerWidth,
  itemCount,
  labels = [],
  yAxisWidth = 54,
  horizontalMargin = 10,
  maxLineChars = 10,
  avgCharPx = 5.8,
  labelGapPx = 4,
}) {
  if (!containerWidth || containerWidth <= 0 || itemCount <= 0) {
    return false;
  }

  const plotWidth = Math.max(0, containerWidth - yAxisWidth - horizontalMargin);
  const slotWidth = plotWidth / itemCount;

  const longestLineChars = labels.reduce((maxLen, label) => {
    const lines = wrapLabelToTwoLines(label, maxLineChars);
    const localMax = lines.reduce((m, line) => Math.max(m, line.length), 0);
    return Math.max(maxLen, localMax);
  }, 4);

  const requiredWidth = longestLineChars * avgCharPx + labelGapPx;
  return slotWidth < requiredWidth;
}
