import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

const DEFAULT_PAYMENT_PUBLIC_URL = 'http://localhost:3001';

export const checkoutQueryKeys = {
  all: ['booking-checkout'],
  concessions: () => [...checkoutQueryKeys.all, 'concessions'],
  pricingRules: (format) => [...checkoutQueryKeys.all, 'pricing-rules', format || 'all'],
};

export function getPaymentPublicBaseUrl() {
  const configured = import.meta.env?.VITE_PAYMENT_PUBLIC_URL;
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  return DEFAULT_PAYMENT_PUBLIC_URL;
}

/**
 * Ghép `payment.checkoutUrl` (dạng `/checkout/:id?token=...`) với origin công khai của Payment Service.
 * Chỉ chấp nhận giao thức `http:` hoặc `https:` để chặn `javascript:` / open redirect nguy hiểm.
 */
export function resolvePaymentCheckoutUrl(checkoutUrl) {
  if (typeof checkoutUrl !== 'string' || !checkoutUrl.trim()) {
    return null;
  }
  try {
    const baseOrigin = new URL(`${getPaymentPublicBaseUrl()}/`).origin;
    const resolved = new URL(checkoutUrl.trim(), `${baseOrigin}/`);
    if ((resolved.protocol !== 'http:' && resolved.protocol !== 'https:') || resolved.origin !== baseOrigin) {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

/** Loại bỏ mã quy tắc nghiệp vụ nội bộ (`BR-xx`) khỏi thông báo lỗi hiển thị cho người dùng cuối. */
export function sanitizeBookingErrorMessage(
  message,
  fallback = 'Không thể hoàn tất đặt vé lúc này, vui lòng thử lại.',
) {
  if (typeof message !== 'string' || message.trim().length === 0) {
    return fallback;
  }
  const cleaned = message
    .replace(/\s*\(BR-\d{1,4}\)\s*/g, ' ')
    .replace(/\bBR-\d{1,4}\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || fallback;
}

export async function fetchAvailableConcessions({ signal } = {}) {
  const res = await apiRequest('/concessions', {
    query: { isAvailable: 'true', page: 1, pageSize: 100, sort: 'name' },
    signal,
  });
  return Array.isArray(res?.data) ? res.data : [];
}

export async function fetchActivePricingRules(format, { signal } = {}) {
  const res = await apiRequest('/pricing-rules', {
    query: { format: format || undefined, isActive: 'true', page: 1, pageSize: 100 },
    signal,
  });
  return Array.isArray(res?.data) ? res.data : [];
}

export async function createBookingRequest({ showtimeId, holdToken, accessToken, concessions, customer }) {
  const body = {
    showtimeId,
    concessions: (concessions ?? []).map((item) => ({
      concessionId: item.concessionId ?? item.id,
      quantity: item.quantity,
    })),
  };
  if (customer) {
    body.customer = customer;
  }

  const headers = {};
  if (holdToken) {
    headers['X-Hold-Token'] = holdToken;
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await apiRequest('/bookings', {
    method: 'POST',
    headers: Object.keys(headers).length > 0 ? headers : undefined,
    body,
  });
  return res?.data ?? null;
}

export function useAvailableConcessionsQuery({ enabled = true } = {}) {
  return useQuery({
    queryKey: checkoutQueryKeys.concessions(),
    queryFn: ({ signal }) => fetchAvailableConcessions({ signal }),
    enabled,
    staleTime: 60_000,
  });
}

export function useShowtimePricingRulesQuery(format, { enabled = true } = {}) {
  return useQuery({
    queryKey: checkoutQueryKeys.pricingRules(format),
    queryFn: ({ signal }) => fetchActivePricingRules(format, { signal }),
    enabled: Boolean(format) && enabled,
    staleTime: 5 * 60_000,
  });
}

export function useCreateBookingMutation() {
  return useMutation({
    mutationFn: createBookingRequest,
  });
}
