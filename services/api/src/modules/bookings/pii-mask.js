/**
 * Tiện ích che bớt thông tin cá nhân (PII masking) cho API tra cứu vé khách vãng lai (Issue #40).
 * Hàm thuần JS không phụ thuộc CSDL hay thư viện ngoài.
 */

/**
 * Che bớt địa chỉ email để tránh lộ PII nhưng vẫn đủ để khách đối chiếu.
 * Ví dụ: `nguyenvanan@example.com` -> `ng***n@e***.com`, `an@b.vn` -> `a*@b***.vn`.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function maskEmail(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';

  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) {
    return trimmed.length <= 2 ? '*'.repeat(trimmed.length) : `${trimmed[0]}***${trimmed.slice(-1)}`;
  }

  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);

  let maskedLocal;
  if (local.length === 1) {
    maskedLocal = '*';
  } else if (local.length === 2) {
    maskedLocal = `${local[0]}*`;
  } else if (local.length === 3) {
    maskedLocal = `${local[0]}**`;
  } else {
    maskedLocal = `${local.slice(0, 2)}***${local.slice(-1)}`;
  }

  const domainParts = domain.split('.');
  const firstLabel = domainParts[0] || '';
  const maskedFirst = firstLabel ? `${firstLabel[0]}***` : '***';
  const maskedDomain = domainParts.length > 1 ? [maskedFirst, ...domainParts.slice(1)].join('.') : maskedFirst;

  return `${maskedLocal}@${maskedDomain}`;
}

/**
 * Che bớt số điện thoại (giữ 3 ký tự đầu và 3 ký tự cuối khi dài >= 7).
 * Ví dụ: `0901234567` -> `090****567`, `+84901234567` -> `+84******567`.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function maskPhone(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return null;

  const clean = value.trim().replace(/\s+/g, '');
  if (!clean) return null;

  if (clean.length <= 4) {
    return '*'.repeat(clean.length);
  }
  if (clean.length <= 6) {
    return `${clean[0]}${'*'.repeat(clean.length - 2)}${clean.slice(-1)}`;
  }
  return `${clean.slice(0, 3)}${'*'.repeat(clean.length - 6)}${clean.slice(-3)}`;
}
