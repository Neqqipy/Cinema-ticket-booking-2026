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
 * Định dạng phần số quốc gia (không gồm `+84` và số `0` đầu) để hiển thị sau tiền tố `+84` cứng.
 * Ví dụ: `0901234567`, `+84 901 234 567`, `84901234567` -> `901 234 567`.
 */
export function formatNationalPhone(value) {
  const raw = String(value ?? '').trim();
  let digits = raw.replace(/\D/g, '');
  if ((raw.startsWith('+84') && digits.startsWith('84')) || (digits.startsWith('84') && digits.length >= 11)) {
    digits = digits.slice(2);
  }
  digits = digits.replace(/^0+/, '');
  return group(digits, 3).join(' ');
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
