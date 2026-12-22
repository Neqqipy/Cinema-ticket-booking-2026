const DEFAULT_CORE_API_URL = 'http://localhost:3000/api/v1';

export class SeatMapApiError extends Error {
  constructor({ status, code, message, details = [] }) {
    super(message || 'Không thể kết nối tới hệ thống rạp chiếu');
    this.name = 'SeatMapApiError';
    this.status = status;
    this.code = code || 'API_ERROR';
    this.details = Array.isArray(details) ? details : [];
  }
}

export function getCoreApiBaseUrl() {
  const configured = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_CORE_API_URL : undefined;
  return (configured || DEFAULT_CORE_API_URL).replace(/\/+$/, '');
}

async function parseJsonSafe(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function throwIfError(response) {
  if (response.ok) return;
  const payload = await parseJsonSafe(response);
  const err = payload?.error;
  throw new SeatMapApiError({
    status: response.status,
    code: err?.code ?? `HTTP_${response.status}`,
    message: err?.message ?? 'Yêu cầu thất bại, vui lòng thử lại',
    details: err?.details ?? [],
  });
}

/**
 * Lấy trạng thái sơ đồ ghế trực tiếp của một suất chiếu (`GET /api/v1/showtimes/:id/seats`).
 */
export async function fetchShowtimeSeats(showtimeId, { holdToken, signal, fetchImpl = fetch } = {}) {
  const headers = { Accept: 'application/json' };
  if (holdToken) {
    headers['X-Hold-Token'] = holdToken;
  }

  const response = await fetchImpl(`${getCoreApiBaseUrl()}/showtimes/${encodeURIComponent(showtimeId)}/seats`, {
    method: 'GET',
    headers,
    signal,
  });

  await throwIfError(response);
  const payload = await parseJsonSafe(response);
  return payload?.data ?? null;
}

async function postHoldOnce({ showtimeId, seatIds, holdToken, accessToken, fetchImpl }) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const body = { showtimeId, seatIds };
  if (holdToken) {
    body.holdToken = holdToken;
  }

  const response = await fetchImpl(`${getCoreApiBaseUrl()}/holds`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  await throwIfError(response);
  const payload = await parseJsonSafe(response);
  return payload?.data ?? null;
}

/**
 * Giữ ghế tạm thời (`POST /api/v1/holds`).
 * Nếu `holdToken` cũ đã hết hạn hoặc không còn tồn tại (`409 HOLD_SESSION_NOT_FOUND`),
 * tự động bỏ `holdToken` và thử lại tối đa 1 lần để tạo phiên mới liền mạch.
 */
export async function createSeatHold({ showtimeId, seatIds, holdToken, accessToken, fetchImpl = fetch }) {
  try {
    return await postHoldOnce({ showtimeId, seatIds, holdToken, accessToken, fetchImpl });
  } catch (err) {
    if (holdToken && err instanceof SeatMapApiError && err.status === 409 && err.code === 'HOLD_SESSION_NOT_FOUND') {
      return postHoldOnce({ showtimeId, seatIds, holdToken: undefined, accessToken, fetchImpl });
    }
    throw err;
  }
}

/**
 * Nhả ghế tạm thời theo `holdToken` (`DELETE /api/v1/holds/:holdToken`).
 */
export async function releaseSeatHold({ holdToken, showtimeId, accessToken, fetchImpl = fetch }) {
  if (!holdToken) return;
  const headers = { Accept: 'application/json' };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const query = showtimeId ? `?${new URLSearchParams({ showtimeId })}` : '';
  const response = await fetchImpl(`${getCoreApiBaseUrl()}/holds/${encodeURIComponent(holdToken)}${query}`, {
    method: 'DELETE',
    headers,
  });

  if (response.status === 204) return;
  await throwIfError(response);
}
