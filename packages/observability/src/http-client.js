import { REQUEST_ID_HEADER, getRequestId } from './request-context.js';

/**
 * Tạo hàm có cùng chữ ký `fetch`, tự thêm header `x-request-id` của request đang xử lý
 * khi gọi sang dịch vụ khác (Core API → Payment/Notification và ngược lại).
 * Header `x-request-id` do người gọi tự đặt luôn được giữ nguyên.
 *
 * @param {object} [options]
 * @param {typeof fetch} [options.fetch] Cài đặt fetch thay thế (mặc định `globalThis.fetch`)
 */
export function createHttpClient({ fetch: fetchImpl } = {}) {
  return function fetchWithRequestId(input, init = {}) {
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    const requestId = getRequestId();
    if (requestId && !headers.has(REQUEST_ID_HEADER)) {
      headers.set(REQUEST_ID_HEADER, requestId);
    }
    return (fetchImpl ?? globalThis.fetch)(input, { ...init, headers });
  };
}

/** HTTP client mặc định dùng `globalThis.fetch` của Node 22. */
export const fetchWithRequestId = createHttpClient();
