/**
 * Whitelist origin dùng chung cho CORS và kiểm tra header `Origin` (chống CSRF).
 * Mỗi mục là một origin đầy đủ (`https://ten-mien`), hoặc mẫu có đúng một dấu `*` nằm giữa nhãn đầu tiên của tên miền
 * để nhận các URL Vercel Preview, ví dụ `https://du-an-*-ten-team.vercel.app`.
 */

const WILDCARD_ORIGIN = /^https:\/\/[a-z0-9][a-z0-9-]*-\*(-[a-z0-9-]*[a-z0-9])?(\.[a-z0-9-]+){2,}$/;

function isExactOrigin(value) {
  // `new URL('https://*.vercel.app')` vẫn hợp lệ, nên phải tự loại dấu `*`.
  if (value.includes('*')) return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === value;
  } catch {
    return false;
  }
}

/**
 * Tách `CORS_ORIGIN` (các origin cách nhau bằng dấu phẩy) thành danh sách đã kiểm chứng.
 * Không nhận `*` hay `https://*.vercel.app`: ai cũng tạo được tên miền con ở đó, trong khi CORS bật `credentials`.
 *
 * @param {string} value
 * @returns {string[]}
 */
export function parseOriginList(value) {
  const origins = [
    ...new Set(
      value
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (origins.length === 0) throw new Error('Cần ít nhất 1 origin');
  for (const origin of origins) {
    if (!isExactOrigin(origin) && !WILDCARD_ORIGIN.test(origin)) {
      throw new Error(
        `"${origin}" không hợp lệ: cần dạng https://ten-mien (không có đường dẫn, không có / cuối) hoặc https://tien-to-*-hau-to.ten-mien`,
      );
    }
  }
  return origins;
}

/**
 * @param {string[]} origins Danh sách từ `parseOriginList`
 * @returns {(origin: string | undefined) => boolean}
 */
export function createOriginMatcher(origins) {
  const exact = new Set(origins.filter((origin) => !origin.includes('*')));
  const patterns = origins
    .filter((origin) => origin.includes('*'))
    .map((origin) => new RegExp(`^${origin.replaceAll('.', '\\.').replace('*', '[a-z0-9-]+')}$`));
  return (origin) =>
    typeof origin === 'string' && (exact.has(origin) || patterns.some((pattern) => pattern.test(origin)));
}
