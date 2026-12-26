import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

export const adminUserKeys = {
  all: ['admin-users'],
  lists: () => [...adminUserKeys.all, 'list'],
  list: (params) => [...adminUserKeys.lists(), params],
  cinemas: () => [...adminUserKeys.all, 'cinemas-options'],
};

export function toApiSortParam(sortBy, sortDir, fallback = '-createdAt') {
  if (!sortBy || !sortDir) {
    return fallback;
  }
  return sortDir === 'desc' ? `-${sortBy}` : sortBy;
}

export function fetchAdminUsers(params = {}, signal) {
  const { page = 1, pageSize = 5, q, role, cinemaId, emailVerified, sortBy, sortDir } = params;
  const trimmedQuery = typeof q === 'string' ? q.trim().slice(0, 150) : '';
  const validCinemaId = isValidUuid(cinemaId) ? cinemaId.trim() : undefined;

  return apiRequest('/admin/users', {
    query: {
      page,
      pageSize,
      q: trimmedQuery || undefined,
      role: role || undefined,
      cinemaId: validCinemaId,
      emailVerified: emailVerified === 'true' || emailVerified === 'false' ? emailVerified : undefined,
      sort: toApiSortParam(sortBy, sortDir, '-createdAt'),
    },
    signal,
  });
}

export function fetchAdminCinemasOptions(signal) {
  return apiRequest('/cinemas', {
    query: {
      page: 1,
      pageSize: 100,
      sort: 'name',
    },
    signal,
  });
}

export function updateAdminUser(id, payload) {
  return apiRequest(`/admin/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function useAdminUsersQuery(params) {
  return useQuery({
    queryKey: adminUserKeys.list(params),
    queryFn: ({ signal }) => fetchAdminUsers(params, signal),
    placeholderData: (prev) => prev,
  });
}

export function useAdminCinemasOptionsQuery() {
  return useQuery({
    queryKey: adminUserKeys.cinemas(),
    queryFn: ({ signal }) => fetchAdminCinemasOptions(signal),
    staleTime: 60_000,
  });
}

export function useUpdateAdminUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => updateAdminUser(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminUserKeys.lists() });
    },
  });
}
