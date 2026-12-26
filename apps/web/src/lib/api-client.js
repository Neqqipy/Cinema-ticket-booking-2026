import { authStore } from '@/features/auth/auth-store';

/** Mã lỗi 401 do chính Access Token, khác với sai mật khẩu hay thiếu đăng nhập. */
const RENEWABLE_ERROR_CODES = new Set(['ACCESS_TOKEN_EXPIRED', 'ACCESS_TOKEN_INVALID']);

let renewAccessToken = null;

/**
 * Đăng ký hàm cấp Access Token mới khi server từ chối token hiện tại (module Auth đăng ký lúc khởi động).
 *
 * @param {((rejectedToken: string) => Promise<string | null>) | null} renewer
 */
export function setAccessTokenRenewer(renewer) {
  renewAccessToken = renewer;
}

const DEFAULT_CORE_API_URL = 'http://localhost:3000/api/v1';

export class ApiClientError extends Error {
  constructor(message, { status = 500, code = 'API_ERROR', details = null } = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getCoreApiBaseUrl() {
  const configured = import.meta.env?.VITE_CORE_API_URL;
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  if (import.meta.env?.DEV && import.meta.env?.MODE !== 'test') {
    return '/api/v1';
  }
  return DEFAULT_CORE_API_URL;
}

export function buildQueryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
}

function getFallbackErrorMessage(status) {
  if (status === 401) {
    return 'Phiên đăng nhập đã hết hạn hoặc chưa được xác thực. Vui lòng đăng nhập lại.';
  }
  if (status === 403) {
    return 'Bạn không có quyền thực hiện thao tác quản trị này.';
  }
  if (status === 404) {
    return 'Không tìm thấy dữ liệu yêu cầu.';
  }
  if (status === 409) {
    return 'Dữ liệu đang bị xung đột hoặc có ràng buộc nghiệp vụ không thể thay đổi.';
  }
  if (status === 422) {
    return 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng kiểm tra lại các trường nhập.';
  }
  return 'Đã xảy ra lỗi khi kết nối tới máy chủ. Vui lòng thử lại.';
}

async function sendRequest(path, { method = 'GET', query, body, signal, keepalive, headers: extraHeaders } = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${getCoreApiBaseUrl()}${normalizedPath}${buildQueryString(query)}`;

  const headers = new Headers(extraHeaders);
  headers.set('Accept', 'application/json');

  const accessToken = authStore.getAccessToken();
  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let payload;
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: payload,
      signal,
      keepalive,
      credentials: 'include',
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError('Không thể kết nối đến máy chủ API. Vui lòng kiểm tra mạng hoặc dịch vụ.', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  }

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers?.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const parsed = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const apiErr = parsed?.error;
    const message =
      (typeof apiErr?.message === 'string' && apiErr.message.trim()) || getFallbackErrorMessage(response.status);
    throw new ApiClientError(message, {
      status: response.status,
      code: typeof apiErr?.code === 'string' ? apiErr.code : `HTTP_${response.status}`,
      details: apiErr?.details ?? null,
    });
  }

  return parsed;
}

/**
 * Gọi Core API. Nếu Access Token đang dùng bị từ chối thì làm mới phiên rồi gọi lại đúng một lần; an toàn với cả
 * POST/PATCH vì server từ chối ở bước xác thực, trước khi xử lý nghiệp vụ.
 */
export async function apiRequest(path, options = {}) {
  const usedToken = new Headers(options.headers).has('Authorization') ? null : authStore.getAccessToken();
  try {
    return await sendRequest(path, options);
  } catch (err) {
    if (!usedToken || !renewAccessToken || !RENEWABLE_ERROR_CODES.has(err?.code)) throw err;
    const newToken = await renewAccessToken(usedToken);
    if (!newToken) throw err;
    return sendRequest(path, options);
  }
}
