import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { vnDateFilterToIsoBound } from '@/features/manager-ops/datetime-vn';
import { apiRequest } from '@/lib/api-client';

export const managerOpsKeys = {
  all: ['manager-ops'],
  showtimes: (params) => [...managerOpsKeys.all, 'showtimes', params],
  bookings: (params) => [...managerOpsKeys.all, 'bookings', params],
  cinemas: () => [...managerOpsKeys.all, 'cinemas'],
  auditoriums: (cinemaId) => [...managerOpsKeys.all, 'auditoriums', cinemaId || 'all'],
  movies: () => [...managerOpsKeys.all, 'movies'],
};

export function fetchManagerShowtimes(params = {}, signal) {
  const {
    page = 1,
    pageSize = 10,
    cinemaId,
    movieId,
    auditoriumId,
    status,
    format,
    fromDate,
    toDate,
    sortBy,
    sortDir,
  } = params;

  return apiRequest('/showtimes', {
    query: {
      page,
      pageSize,
      cinemaId: cinemaId || undefined,
      movieId: movieId || undefined,
      auditoriumId: auditoriumId || undefined,
      status: status || undefined,
      format: format || undefined,
      from: vnDateFilterToIsoBound(fromDate, 'start'),
      to: vnDateFilterToIsoBound(toDate, 'end'),
      sortBy: sortBy || 'startsAt',
      sortDir: sortDir || 'asc',
    },
    signal,
  });
}

export function createManagerShowtime(payload) {
  return apiRequest('/showtimes', { method: 'POST', body: payload });
}

export function updateManagerShowtime(id, payload) {
  return apiRequest(`/showtimes/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
}

export function transitionManagerShowtimeStatus(id, status) {
  return apiRequest(`/showtimes/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: { status },
  });
}

export function deleteManagerShowtime(id) {
  return apiRequest(`/showtimes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchManagerBookings(params = {}, signal) {
  const {
    page = 1,
    pageSize = 10,
    cinemaId,
    showtimeId,
    movieId,
    status,
    bookingCode,
    fromDate,
    toDate,
    sortBy,
    sortDir,
  } = params;

  return apiRequest('/showtimes/bookings', {
    query: {
      page,
      pageSize,
      cinemaId: cinemaId || undefined,
      showtimeId: showtimeId || undefined,
      movieId: movieId || undefined,
      status: status || undefined,
      bookingCode: bookingCode?.trim() || undefined,
      from: vnDateFilterToIsoBound(fromDate, 'start'),
      to: vnDateFilterToIsoBound(toDate, 'end'),
      sortBy: sortBy || 'createdAt',
      sortDir: sortDir || 'desc',
    },
    signal,
  });
}

export function useManagerShowtimesQuery(params, { enabled = true } = {}) {
  return useQuery({
    queryKey: managerOpsKeys.showtimes(params),
    queryFn: ({ signal }) => fetchManagerShowtimes(params, signal),
    enabled,
    placeholderData: (prev) => prev,
  });
}

export function useManagerBookingsQuery(params, { enabled = true } = {}) {
  return useQuery({
    queryKey: managerOpsKeys.bookings(params),
    queryFn: ({ signal }) => fetchManagerBookings(params, signal),
    enabled,
    placeholderData: (prev) => prev,
  });
}

export function useManagerCinemasQuery({ enabled = true } = {}) {
  return useQuery({
    queryKey: managerOpsKeys.cinemas(),
    queryFn: ({ signal }) => apiRequest('/cinemas', { query: { page: 1, pageSize: 100, sort: 'name' }, signal }),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useManagerAuditoriumsQuery(cinemaId, { enabled = true } = {}) {
  return useQuery({
    queryKey: managerOpsKeys.auditoriums(cinemaId),
    queryFn: ({ signal }) =>
      apiRequest('/auditoriums', {
        query: { cinemaId: cinemaId || undefined, page: 1, pageSize: 100, sort: 'name' },
        signal,
      }),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useManagerMoviesQuery({ enabled = true } = {}) {
  return useQuery({
    queryKey: managerOpsKeys.movies(),
    queryFn: ({ signal }) => apiRequest('/movies', { query: { page: 1, pageSize: 100, sort: 'title' }, signal }),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useCreateShowtimeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createManagerShowtime,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerOpsKeys.all });
    },
  });
}

export function useUpdateShowtimeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => updateManagerShowtime(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerOpsKeys.all });
    },
  });
}

export function useTransitionShowtimeStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }) => transitionManagerShowtimeStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerOpsKeys.all });
    },
  });
}

export function useDeleteShowtimeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteManagerShowtime,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: managerOpsKeys.all });
    },
  });
}
