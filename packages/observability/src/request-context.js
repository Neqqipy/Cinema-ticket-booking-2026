import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

/** Header HTTP mang mã truy vết của một request xuyên suốt các dịch vụ. */
export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * Chỉ tin mã do client hoặc dịch vụ khác gửi tới khi nó ngắn và gồm ký tự an toàn.
 * Như vậy kẻ tấn công không thể chèn xuống dòng hoặc chuỗi rất dài vào log.
 */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

const storage = new AsyncLocalStorage();

/** Dùng lại `x-request-id` nhận được nếu hợp lệ, ngược lại sinh UUID v4 mới. */
export function resolveRequestId(headerValue) {
  const value = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  return typeof value === 'string' && REQUEST_ID_PATTERN.test(value) ? value : randomUUID();
}

/** Chạy `fn` trong ngữ cảnh request (`{ requestId, logger }`) để mã async bên trong đọc lại được. */
export function runWithRequestContext(context, fn) {
  return storage.run(context, fn);
}

/** Mã truy vết của request đang xử lý; `undefined` khi gọi ngoài một request. */
export function getRequestId() {
  return storage.getStore()?.requestId;
}

/**
 * Logger của request đang xử lý (đã gắn sẵn `requestId`), hoặc `fallback` khi gọi ngoài request.
 * Dùng ở tầng service/repository không có sẵn `req`.
 */
export function getLogger(fallback) {
  return storage.getStore()?.logger ?? fallback;
}
