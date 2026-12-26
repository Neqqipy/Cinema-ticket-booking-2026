import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

export const analyticsKeys = {
  all: ['analytics'],
  overview: (params) => [...analyticsKeys.all, 'overview', params],
  cinemasList: () => [...analyticsKeys.all, 'cinemas-list'],
};

export function fetchAnalyticsOverview(params = {}, signal) {
  const { from, to, groupBy = 'day', cinemaId, movieId, topMoviesLimit = 10 } = params;
  return apiRequest('/analytics/overview', {
    query: {
      from,
      to,
      groupBy,
      cinemaId: cinemaId || undefined,
      movieId: movieId || undefined,
      topMoviesLimit,
    },
    signal,
  });
}

export function fetchAnalyticsCinemas(signal) {
  return apiRequest('/cinemas', {
    query: { page: 1, pageSize: 100, sort: 'name' },
    signal,
  });
}

export function useAnalyticsOverviewQuery(params, { enabled = true } = {}) {
  return useQuery({
    queryKey: analyticsKeys.overview(params),
    queryFn: ({ signal }) => fetchAnalyticsOverview(params, signal),
    enabled,
    placeholderData: (prev) => prev,
  });
}

export function useAnalyticsCinemasQuery({ enabled = true } = {}) {
  return useQuery({
    queryKey: analyticsKeys.cinemasList(),
    queryFn: ({ signal }) => fetchAnalyticsCinemas(signal),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}
