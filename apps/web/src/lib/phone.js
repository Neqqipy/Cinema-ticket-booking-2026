import { normalizePhone } from '@cinema/shared-schemas/auth';

const group = (digits, first) =>
  [digits.slice(0, first), digits.slice(first, first + 3), digits.slice(first + 3)].filter(Boolean);

/**
 * Chia nhóm số điện thoại cho dễ đọc: `0789 441 629` hoặc `+84 789 441 629`.
 * Dùng được cả khi đang gõ dở; tự bỏ số 0 thừa và mã quốc gia bị lặp sau `+84`.
 */
export function formatPhone(value) {
  const text = value ?? '';
  const digits = text.replace(/\D/g, '');
  const compact = text.trim().startsWith('+') ? `+${digits}` : digits;
  const normalized = normalizePhone(compact);
  if (compact.startsWith('+84') || normalized !== compact) {
    const national = normalized.startsWith('0') ? normalized.slice(1) : '';
    return ['+84', ...group(national, 3)].join(' ');
  }
  return compact.startsWith('+') ? compact : group(compact, 4).join(' ');
}

/**
 * Tiền tố mã quốc gia rõ ràng (`+84` hoặc `0084`, có thể bị lặp hoặc kèm số `0` đầu).
 * Không tự cắt `84` trần để tránh cắt nhầm đầu số di động `084` khi người dùng lỡ gõ dư chữ số.
 */
const EXPLICIT_VN_PREFIX_PATTERN = /^(?:\+84|0084)(?:\+?84(?=\d{9,10}$))?0*(\d*)$/;

/**
 * Định dạng phần số quốc gia (không gồm `+84`/`0084` và số `0` đầu) để hiển thị sau tiền tố `+84` cứng.
 * Ví dụ: `0901234567`, `+84 901 234 567`, `0084901234567` -> `901 234 567`.
 */
export function formatNationalPhone(value) {
  const raw = String(value ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  const compact = raw.startsWith('+') ? `+${digits}` : digits;

  const prefixMatch = EXPLICIT_VN_PREFIX_PATTERN.exec(compact);
  const national = (prefixMatch ? prefixMatch[1] : compact).replace(/^0+/, '');
  return group(national, 3).join(' ');
}

/**
 * Chuyển phần số quốc gia thành chuỗi `+84 901 234 567` để `react-hook-form` và `phoneSchema` kiểm tra/lưu.
 * Trả về `''` khi người dùng để trống (hợp lệ cho ô tùy chọn hoặc xóa số điện thoại).
 */
export function toPrefixedPhone(value) {
  const national = formatNationalPhone(value);
  return national ? `+84 ${national}` : '';
}

/** Định dạng ngay trong ô nhập và giữ con trỏ đứng trước đúng số lượng chữ số như cũ. */
function formatInput(input) {
  const formatted = formatPhone(input.value);
  if (formatted === input.value) return;
  const digitsAfterCaret = input.value.slice(input.selectionStart ?? input.value.length).replace(/\D/g, '').length;
  input.value = formatted;
  let caret = formatted.length;
  for (let left = digitsAfterCaret; left > 0 && caret > 0; caret -= 1) {
    if (/\d/.test(formatted[caret - 1])) left -= 1;
  }
  input.setSelectionRange(caret, caret);
}

/** Bọc kết quả `register('phone')` để số tự định dạng khi gõ, dán hoặc trình duyệt tự điền. */
export function phoneRegistration(registration) {
  return {
    ...registration,
    onChange(event) {
      formatInput(event.target);
      return registration.onChange(event);
    },
  };
}
