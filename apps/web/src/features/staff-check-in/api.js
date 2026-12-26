import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getShowtimeDateRangeUtc } from '@/features/catalog/movie-filters';
import { apiRequest } from '@/lib/api-client';

export const staffCheckInKeys = {
  all: ['staff-check-in'],
  showtimes: (params) => [...staffCheckInKeys.all, 'showtimes', params],
  cinemas: () => [...staffCheckInKeys.all, 'cinemas'],
  movies: () => [...staffCheckInKeys.all, 'movies'],
  auditoriums: (cinemaId) => [...staffCheckInKeys.all, 'auditoriums', cinemaId || 'all'],
  attendeesAll: () => [...staffCheckInKeys.all, 'attendees'],
  attendees: (showtimeId, params) => [...staffCheckInKeys.all, 'attendees', showtimeId, params],
};

export function fetchStaffShowtimes({ cinemaId, date, signal } = {}) {
  const { from, to } = getShowtimeDateRangeUtc(date, 'all');
  return apiRequest('/showtimes', {
    query: {
      cinemaId: cinemaId || undefined,
      from,
      to,
      page: 1,
      pageSize: 100,
      sortBy: 'startsAt',
      sortDir: 'asc',
    },
    signal,
  });
}

export function fetchShowtimeAttendees(showtimeId, params = {}, signal) {
  const { page = 1, pageSize = 10, sortBy = 'createdAt', sortDir = 'desc', q, status, checkedIn } = params;
  return apiRequest(`/staff/showtimes/${encodeURIComponent(showtimeId)}/attendees`, {
    query: {
      page,
      pageSize,
      sortBy,
      sortDir,
      bookingCode: q?.trim() || undefined,
      status: status || undefined,
      checkedIn: checkedIn || undefined,
    },
    signal,
  });
}

export function submitStaffCheckIn(payload) {
  return apiRequest('/staff/check-in', {
    method: 'POST',
    body: payload,
  });
}

export function useStaffShowtimesQuery({ cinemaId, date, enabled = true } = {}) {
  const params = { cinemaId: cinemaId || '', date: date || '' };
  return useQuery({
    queryKey: staffCheckInKeys.showtimes(params),
    queryFn: ({ signal }) => fetchStaffShowtimes({ cinemaId, date, signal }),
    enabled,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
}

export function useStaffCinemasQuery() {
  return useQuery({
    queryKey: staffCheckInKeys.cinemas(),
    queryFn: ({ signal }) => apiRequest('/cinemas', { query: { page: 1, pageSize: 100, sort: 'name' }, signal }),
    staleTime: 5 * 60_000,
  });
}

export function useStaffMoviesQuery() {
  return useQuery({
    queryKey: staffCheckInKeys.movies(),
    queryFn: ({ signal }) => apiRequest('/movies', { query: { page: 1, pageSize: 100, sort: 'title' }, signal }),
    staleTime: 60_000,
  });
}

export function useStaffAuditoriumsQuery(cinemaId) {
  return useQuery({
    queryKey: staffCheckInKeys.auditoriums(cinemaId),
    queryFn: ({ signal }) =>
      apiRequest('/auditoriums', {
        query: { cinemaId: cinemaId || undefined, page: 1, pageSize: 100, sort: 'name' },
        signal,
      }),
    staleTime: 5 * 60_000,
  });
}

export function useShowtimeAttendeesQuery(showtimeId, params, { enabled = true } = {}) {
  return useQuery({
    queryKey: staffCheckInKeys.attendees(showtimeId, params),
    queryFn: ({ signal }) => fetchShowtimeAttendees(showtimeId, params, signal),
    enabled: Boolean(showtimeId) && enabled,
    placeholderData: (prev) => prev,
  });
}

export function useStaffCheckInMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: submitStaffCheckIn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: staffCheckInKeys.attendeesAll() });
    },
  });
}
