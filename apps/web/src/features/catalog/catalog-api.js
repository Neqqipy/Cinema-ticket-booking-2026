import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getShowtimeDateRangeUtc } from '@/features/catalog/movie-filters';
import { apiRequest } from '@/lib/api-client';

export const catalogKeys = {
  all: ['catalog'],
  autocomplete: (q) => [...catalogKeys.all, 'autocomplete', q],
  moviesSearch: (params) => [...catalogKeys.all, 'movies-search', params],
  movieDetail: (slugOrId) => [...catalogKeys.all, 'movie-detail', slugOrId],
  cinemas: () => [...catalogKeys.all, 'cinemas'],
  genres: () => [...catalogKeys.all, 'genres'],
  showtimes: (params) => [...catalogKeys.all, 'showtimes', params],
};

export function useMovieAutocompleteQuery(query) {
  const trimmed = (query ?? '').trim();
  return useQuery({
    queryKey: catalogKeys.autocomplete(trimmed.toLowerCase()),
    queryFn: ({ signal }) => apiRequest('/movies/autocomplete', { query: { q: trimmed, limit: 8 }, signal }),
    enabled: trimmed.length >= 1,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });
}

export function useMoviesSearchQuery({ q, status = 'now_showing', genreId, format, page = 1, pageSize = 20 } = {}) {
  const normalizedFormat = format && format !== 'all' ? String(format).toUpperCase() : undefined;
  const queryParams = {
    q: q?.trim() || undefined,
    status: status || undefined,
    genreId: genreId || undefined,
    format: normalizedFormat,
    page,
    pageSize,
    sort: '-releaseDate',
  };

  return useQuery({
    queryKey: catalogKeys.moviesSearch(queryParams),
    queryFn: ({ signal }) => apiRequest('/movies/search', { query: queryParams, signal }),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey?.[2]?.status === queryParams.status ? prev : undefined),
  });
}

export function useMovieDetailQuery(slugOrId) {
  const key = (slugOrId ?? '').trim();
  return useQuery({
    queryKey: catalogKeys.movieDetail(key),
    queryFn: ({ signal }) => apiRequest(`/movies/${encodeURIComponent(key)}`, { signal }),
    enabled: key.length > 0,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  });
}

export function usePublicCinemasQuery() {
  return useQuery({
    queryKey: catalogKeys.cinemas(),
    queryFn: ({ signal }) =>
      apiRequest('/cinemas', { query: { isActive: 'true', pageSize: 100, sort: 'name' }, signal }),
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
  });
}

export function usePublicGenresQuery() {
  return useQuery({
    queryKey: catalogKeys.genres(),
    queryFn: ({ signal }) => apiRequest('/genres', { query: { pageSize: 100, sort: 'name' }, signal }),
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
  });
}

export function usePublicShowtimesQuery({
  cinemaId,
  movieId,
  format,
  date,
  timeSlot,
  pageSize = 100,
  enabled = true,
} = {}) {
  // Khởi tạo mốc phút hiện tại trong state để giữ queryKey ổn định và thuần khiết trong render.
  const [nowMinuteMs] = useState(() => Math.floor(Date.now() / 60_000) * 60_000);
  const { from, to } = getShowtimeDateRangeUtc(date, timeSlot, { clampToNow: true, now: new Date(nowMinuteMs) });
  const normalizedFormat = format && format !== 'all' ? String(format).toUpperCase() : undefined;
  const queryParams = {
    status: 'on_sale',
    cinemaId: cinemaId || undefined,
    movieId: movieId || undefined,
    format: normalizedFormat,
    from,
    to,
    pageSize,
    sortBy: 'startsAt',
    sortDir: 'asc',
  };

  return useQuery({
    queryKey: catalogKeys.showtimes(queryParams),
    queryFn: ({ signal }) => apiRequest('/showtimes', { query: queryParams, signal }),
    enabled,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });
}
