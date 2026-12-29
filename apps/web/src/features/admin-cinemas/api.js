import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

export const adminCinemaKeys = {
  all: ['admin-cinemas'],
  cinemas: (params) => [...adminCinemaKeys.all, 'cinemas', params],
  auditoriums: (cinemaId) => [...adminCinemaKeys.all, 'auditoriums', cinemaId ?? 'all'],
  seats: (auditoriumId) => [...adminCinemaKeys.all, 'seats', auditoriumId],
};

export function toApiSortParam(sortBy, sortDir, fallback = '-createdAt') {
  if (!sortBy || !sortDir) {
    return fallback;
  }
  return sortDir === 'desc' ? `-${sortBy}` : sortBy;
}

export function fetchCinemas(params = {}, signal) {
  const { page = 1, pageSize = 10, q, city, isActive, sortBy, sortDir } = params;
  return apiRequest('/cinemas', {
    query: {
      page,
      pageSize,
      q,
      city,
      isActive,
      sort: toApiSortParam(sortBy, sortDir, '-createdAt'),
    },
    signal,
  });
}

export function createCinema(payload) {
  return apiRequest('/cinemas', { method: 'POST', body: payload });
}

export function updateCinema(id, payload) {
  return apiRequest(`/cinemas/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
}

export function deleteCinema(id) {
  return apiRequest(`/cinemas/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchAuditoriums({ cinemaId, page = 1, pageSize = 100, sort = 'name' } = {}, signal) {
  return apiRequest('/auditoriums', {
    query: { cinemaId, page, pageSize, sort },
    signal,
  });
}

export function createAuditorium(payload) {
  return apiRequest('/auditoriums', { method: 'POST', body: payload });
}

export function updateAuditorium(id, payload) {
  return apiRequest(`/auditoriums/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
}

export function deleteAuditorium(id) {
  return apiRequest(`/auditoriums/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchSeatMatrix(auditoriumId, signal) {
  return apiRequest(`/auditoriums/${encodeURIComponent(auditoriumId)}/seats`, { signal });
}

export function replaceSeatLayout(auditoriumId, payload) {
  return apiRequest(`/auditoriums/${encodeURIComponent(auditoriumId)}/seats/layout`, {
    method: 'PUT',
    body: payload,
  });
}

export function updateSeat(auditoriumId, seatId, payload) {
  return apiRequest(`/auditoriums/${encodeURIComponent(auditoriumId)}/seats/${encodeURIComponent(seatId)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function useCinemasQuery(params) {
  return useQuery({
    queryKey: adminCinemaKeys.cinemas(params),
    queryFn: ({ signal }) => fetchCinemas(params, signal),
    placeholderData: (prev) => prev,
  });
}

export function useCreateCinemaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createCinema,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCinemaKeys.all });
    },
  });
}

export function useUpdateCinemaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => updateCinema(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCinemaKeys.all });
    },
  });
}

export function useDeleteCinemaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteCinema,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCinemaKeys.all });
    },
  });
}

export function useAllCinemasSummaryQuery() {
  return useQuery({
    queryKey: [...adminCinemaKeys.all, 'cinemas-summary'],
    queryFn: ({ signal }) => fetchCinemas({ page: 1, pageSize: 100, sortBy: 'name', sortDir: 'asc' }, signal),
  });
}

export function useAllAuditoriumsSummaryQuery() {
  return useQuery({
    queryKey: [...adminCinemaKeys.all, 'auditoriums-summary'],
    queryFn: ({ signal }) => fetchAuditoriums({ page: 1, pageSize: 100, sort: 'name' }, signal),
  });
}

export function useAuditoriumsQuery(cinemaId) {
  return useQuery({
    queryKey: adminCinemaKeys.auditoriums(cinemaId),
    queryFn: ({ signal }) => fetchAuditoriums({ cinemaId }, signal),
    enabled: Boolean(cinemaId),
  });
}

export function useCreateAuditoriumMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createAuditorium,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCinemaKeys.all });
    },
  });
}

export function useUpdateAuditoriumMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => updateAuditorium(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCinemaKeys.all });
    },
  });
}

export function useDeleteAuditoriumMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }) => deleteAuditorium(id),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: adminCinemaKeys.all });
      queryClient.removeQueries({ queryKey: adminCinemaKeys.seats(variables.id) });
    },
  });
}

export function useSeatMatrixQuery(auditoriumId) {
  return useQuery({
    queryKey: adminCinemaKeys.seats(auditoriumId),
    queryFn: ({ signal }) => fetchSeatMatrix(auditoriumId, signal),
    enabled: Boolean(auditoriumId),
  });
}

export function useReplaceSeatLayoutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ auditoriumId, payload }) => replaceSeatLayout(auditoriumId, payload),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: adminCinemaKeys.seats(variables.auditoriumId) });
    },
  });
}
