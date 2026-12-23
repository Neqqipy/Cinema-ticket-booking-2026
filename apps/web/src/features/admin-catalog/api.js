import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

export const adminCatalogKeys = {
  all: ['admin-catalog'],
  movies: (params) => [...adminCatalogKeys.all, 'movies', params],
  genres: (params) => [...adminCatalogKeys.all, 'genres', params ?? 'all'],
  showtimeFormats: () => [...adminCatalogKeys.all, 'showtime-formats'],
};

export function toCatalogSortParam(sortBy, sortDir, fallback = '-createdAt') {
  if (!sortBy || !sortDir) {
    return fallback;
  }
  return sortDir === 'desc' ? `-${sortBy}` : sortBy;
}

export function slugifyText(input) {
  return String(input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200);
}

export function fetchAdminMovies(params = {}, signal) {
  const { page = 1, pageSize = 10, q, genreSlug, genre, status, sortBy, sortDir } = params;
  return apiRequest('/movies', {
    query: {
      page,
      pageSize,
      q,
      genreSlug: genreSlug || genre || undefined,
      status,
      sort: toCatalogSortParam(sortBy, sortDir, '-createdAt'),
    },
    signal,
  });
}

export function createMovie(payload) {
  return apiRequest('/movies', { method: 'POST', body: payload });
}

export function updateMovie(id, payload) {
  return apiRequest(`/movies/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
}

export function deleteMovie(id) {
  return apiRequest(`/movies/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function fetchAdminGenres(params = {}, signal) {
  const { page = 1, pageSize = 100, q, sortBy, sortDir } = params;
  return apiRequest('/genres', {
    query: {
      page,
      pageSize,
      q,
      sort: toCatalogSortParam(sortBy, sortDir, 'name'),
    },
    signal,
  });
}

export function createGenre(payload) {
  return apiRequest('/genres', { method: 'POST', body: payload });
}

export function updateGenre(id, payload) {
  return apiRequest(`/genres/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload });
}

export function deleteGenre(id) {
  return apiRequest(`/genres/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function useAdminMoviesQuery(params) {
  return useQuery({
    queryKey: adminCatalogKeys.movies(params),
    queryFn: ({ signal }) => fetchAdminMovies(params, signal),
    placeholderData: (prev) => prev,
  });
}

export function useCreateMovieMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createMovie,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCatalogKeys.all });
    },
  });
}

export function useUpdateMovieMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => updateMovie(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCatalogKeys.all });
    },
  });
}

export function useDeleteMovieMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteMovie,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCatalogKeys.all });
    },
  });
}

export function useAdminShowtimeFormatsQuery() {
  return useQuery({
    queryKey: adminCatalogKeys.showtimeFormats(),
    queryFn: ({ signal }) => apiRequest('/showtimes', { query: { page: 1, pageSize: 100 }, signal }),
    staleTime: 60_000,
    retry: false,
  });
}

export function useAdminGenresQuery(params) {
  return useQuery({
    queryKey: adminCatalogKeys.genres(params),
    queryFn: ({ signal }) => fetchAdminGenres(params, signal),
    placeholderData: (prev) => prev,
  });
}

export function useCreateGenreMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createGenre,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCatalogKeys.all });
    },
  });
}

export function useUpdateGenreMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => updateGenre(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCatalogKeys.all });
    },
  });
}

export function useDeleteGenreMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteGenre,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminCatalogKeys.all });
    },
  });
}
