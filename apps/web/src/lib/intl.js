export const VIETNAM_LOCALE = 'vi-VN';
export const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';

const currencyFormatter = new Intl.NumberFormat(VIETNAM_LOCALE, {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat(VIETNAM_LOCALE, {
  timeZone: VIETNAM_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat(VIETNAM_LOCALE, {
  timeZone: VIETNAM_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const integerFormatter = new Intl.NumberFormat(VIETNAM_LOCALE, {
  maximumFractionDigits: 0,
});

function normalizeSpaces(text) {
  return text.replace(/\u00a0/g, ' ');
}

function toValidDate(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Format VND currency in Vietnamese standard: e.g. 95000 -> "95.000 ₫"
 */
export function formatCurrency(amount) {
  if (amount === null || amount === undefined || amount === '') {
    return '';
  }
  const numeric = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(numeric)) {
    return '';
  }
  return normalizeSpaces(currencyFormatter.format(Math.round(numeric)));
}

/**
 * Format date as dd/MM/yyyy in Asia/Ho_Chi_Minh timezone: e.g. "20/12/2026"
 */
export function formatDate(value) {
  const date = toValidDate(value);
  if (!date) {
    return '';
  }
  return dateFormatter.format(date);
}

/**
 * Format 24-hour time as HH:mm in Asia/Ho_Chi_Minh timezone: e.g. "19:30"
 */
export function formatTime(value) {
  const date = toValidDate(value);
  if (!date) {
    return '';
  }
  return timeFormatter.format(date);
}

/**
 * Format date and time in Asia/Ho_Chi_Minh timezone: e.g. "20/12/2026 19:30"
 */
export function formatDateTime(value) {
  const date = toValidDate(value);
  if (!date) {
    return '';
  }
  return `${dateFormatter.format(date)} ${timeFormatter.format(date)}`;
}

/**
 * Format integer/decimal number with Vietnamese separators: e.g. 1250 -> "1.250"
 */
export function formatNumber(value, maximumFractionDigits = 0) {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return '';
  }
  if (maximumFractionDigits === 0) {
    return integerFormatter.format(numeric);
  }
  return new Intl.NumberFormat(VIETNAM_LOCALE, { maximumFractionDigits }).format(numeric);
}

/**
 * Format percentage value (0-100 scale) with Vietnamese comma decimal: e.g. 18.4 -> "18,4%"
 */
export function formatPercent(value, maximumFractionDigits = 1) {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return '';
  }
  const formatted = new Intl.NumberFormat(VIETNAM_LOCALE, {
    style: 'percent',
    maximumFractionDigits,
  }).format(numeric / 100);
  return normalizeSpaces(formatted);
}
