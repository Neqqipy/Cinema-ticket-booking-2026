import { authStore } from '@/features/auth/auth-store';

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

export async function apiRequest(path, { method = 'GET', query, body, signal, headers: extraHeaders } = {}) {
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
