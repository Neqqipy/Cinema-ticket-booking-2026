import { useQuery } from '@tanstack/react-query';
import { getShowtimeDateRangeUtc } from '@/features/catalog/movie-filters';

const DEFAULT_CORE_API_URL = 'http://localhost:3000/api/v1';

export const catalogKeys = {
  all: ['catalog'],
  autocomplete: (q) => [...catalogKeys.all, 'autocomplete', q],
  moviesSearch: (params) => [...catalogKeys.all, 'movies-search', params],
  cinemas: () => [...catalogKeys.all, 'cinemas'],
  genres: () => [...catalogKeys.all, 'genres'],
  showtimes: (params) => [...catalogKeys.all, 'showtimes', params],
};

function getApiBaseUrl() {
  const configured = import.meta.env?.VITE_CORE_API_URL;
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  if (import.meta.env?.DEV && import.meta.env?.MODE !== 'test') {
    return '/api/v1';
  }
  return DEFAULT_CORE_API_URL;
}

function buildQuery(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '' || value === 'all') {
      continue;
    }
    search.set(key, String(value));
  }
  const str = search.toString();
  return str ? `?${str}` : '';
}

async function fetchPublicJson(path, query, signal) {
  const url = `${getApiBaseUrl()}${path}${buildQuery(query)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(body?.error?.message || 'Không thể tải dữ liệu từ máy chủ');
    err.status = res.status;
    err.code = body?.error?.code;
    throw err;
  }
  return body;
}

export function useMovieAutocompleteQuery(query) {
  const trimmed = (query ?? '').trim();
  return useQuery({
    queryKey: catalogKeys.autocomplete(trimmed.toLowerCase()),
    queryFn: ({ signal }) => fetchPublicJson('/movies/autocomplete', { q: trimmed, limit: 8 }, signal),
    enabled: trimmed.length >= 1,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: false,
  });
}

export function useMoviesSearchQuery({ q, status = 'now_showing', genre, format, page = 1, pageSize = 20 } = {}) {
  const normalizedFormat = format && format !== 'all' ? String(format).toUpperCase() : undefined;
  const queryParams = {
    q: q?.trim() || undefined,
    status: status || undefined,
    genre: genre || undefined,
    format: normalizedFormat,
    page,
    pageSize,
    sort: '-releaseDate',
  };

  return useQuery({
    queryKey: catalogKeys.moviesSearch(queryParams),
    queryFn: ({ signal }) => fetchPublicJson('/movies/search', queryParams, signal),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    placeholderData: (prev) => prev,
    retry: false,
  });
}

export function usePublicCinemasQuery() {
  return useQuery({
    queryKey: catalogKeys.cinemas(),
    queryFn: ({ signal }) => fetchPublicJson('/cinemas', { isActive: 'true', pageSize: 100, sort: 'name' }, signal),
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: false,
  });
}

export function usePublicGenresQuery() {
  return useQuery({
    queryKey: catalogKeys.genres(),
    queryFn: ({ signal }) => fetchPublicJson('/genres', { pageSize: 100, sort: 'name' }, signal),
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: false,
  });
}

export function usePublicShowtimesQuery({ cinemaId, movieId, format, date, timeSlot, pageSize = 100 } = {}) {
  const { from, to } = getShowtimeDateRangeUtc(date, timeSlot);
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
    queryFn: ({ signal }) => fetchPublicJson('/showtimes', queryParams, signal),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    placeholderData: (prev) => prev,
    retry: false,
  });
}
