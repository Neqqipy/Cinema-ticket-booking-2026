import { QueryClient } from '@tanstack/react-query';

const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404, 409, 410, 422, 429]);
const MAX_RETRIES = 2;

/** Lỗi 4xx là lỗi nghiệp vụ hoặc quyền truy cập, gọi lại chỉ tốn request mà không đổi kết quả. */
export function shouldRetryQuery(failureCount, error) {
  if (NON_RETRYABLE_STATUSES.has(error?.status)) {
    return false;
  }
  return failureCount < MAX_RETRIES;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: shouldRetryQuery,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
