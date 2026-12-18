import { describe, expect, it } from 'vitest';
import { filterMovies, parseMovieFilters } from '@/features/catalog/movie-filters';
import { ROLES } from '@/features/auth/roles';
import { shouldRetryQuery } from '@/lib/query-client';
import { buildLoginPath, canRoleAccessPath, getHomePathForRole, PATHS, sanitizeRedirectPath } from '@/routes/paths';

describe('paths, filters, and query retry policy', () => {
  it('blocks open-redirect targets and allows safe internal paths', () => {
    expect(sanitizeRedirectPath('/admin/dashboard')).toBe('/admin/dashboard');
    expect(sanitizeRedirectPath('/manager/showtimes?date=2026-12-20')).toBe('/manager/showtimes?date=2026-12-20');
    expect(sanitizeRedirectPath('//evil.example/phish')).toBeNull();
    expect(sanitizeRedirectPath('/\\evil.example')).toBeNull();
    expect(sanitizeRedirectPath('/\t/evil.example')).toBeNull();
    expect(sanitizeRedirectPath('/\n/evil.example')).toBeNull();
    expect(sanitizeRedirectPath('/\r/evil.example')).toBeNull();
    expect(sanitizeRedirectPath(decodeURIComponent('%2F%09%2Fevil.com'))).toBeNull();
    expect(sanitizeRedirectPath(decodeURIComponent('%2F%0A%2Fevil.com'))).toBeNull();
    expect(sanitizeRedirectPath('https://evil.example')).toBeNull();
    expect(sanitizeRedirectPath('/login')).toBeNull();
    expect(sanitizeRedirectPath('/login?redirectTo=/admin')).toBeNull();
    expect(sanitizeRedirectPath(null)).toBeNull();
  });

  it('checks role access per protected route prefix', () => {
    expect(canRoleAccessPath(ROLES.CUSTOMER, '/')).toBe(true);
    expect(canRoleAccessPath(ROLES.CUSTOMER, '/account/profile')).toBe(true);
    expect(canRoleAccessPath(ROLES.CUSTOMER, '/admin/dashboard')).toBe(false);
    expect(canRoleAccessPath(ROLES.STAFF, '/staff/check-in')).toBe(true);
    expect(canRoleAccessPath(ROLES.STAFF, '/manager/showtimes')).toBe(false);
    expect(canRoleAccessPath(ROLES.MANAGER, '/staff/check-in')).toBe(true);
    expect(canRoleAccessPath(ROLES.MANAGER, '/manager/reports')).toBe(true);
    expect(canRoleAccessPath(ROLES.MANAGER, '/admin/users')).toBe(false);
    expect(canRoleAccessPath(ROLES.ADMIN, '/admin/users')).toBe(true);
  });

  it('builds login redirect URLs preserving query params except for home', () => {
    expect(buildLoginPath({ pathname: '/', search: '' })).toBe(PATHS.login);
    expect(buildLoginPath({ pathname: '/staff/check-in', search: '?room=1' })).toBe(
      '/login?redirectTo=%2Fstaff%2Fcheck-in%3Froom%3D1',
    );
  });

  it('maps each role to its default landing path', () => {
    expect(getHomePathForRole(ROLES.CUSTOMER)).toBe(PATHS.home);
    expect(getHomePathForRole(ROLES.STAFF)).toBe(PATHS.staffCheckIn);
    expect(getHomePathForRole(ROLES.MANAGER)).toBe(PATHS.managerShowtimes);
    expect(getHomePathForRole(ROLES.ADMIN)).toBe(PATHS.adminDashboard);
    expect(getHomePathForRole('unknown')).toBe(PATHS.home);
  });

  it('parses and normalizes URL movie filters safely', () => {
    expect(parseMovieFilters(new URLSearchParams('q=Dune&format=IMAX'))).toEqual({
      query: 'Dune',
      format: 'imax',
    });
    expect(parseMovieFilters(new URLSearchParams('format=unknown'))).toEqual({
      query: '',
      format: 'all',
    });
    expect(parseMovieFilters(new URLSearchParams(`q=${'a'.repeat(150)}`)).query).toHaveLength(100);
  });

  it('filters movies by query and format', () => {
    const movies = [
      { id: '1', title: 'Dune 2', cinema: 'Quận 1', format: 'IMAX 3D' },
      { id: '2', title: 'Mai', cinema: 'Thủ Đức', format: '2D' },
    ];

    expect(filterMovies(movies, { query: '', format: 'all' })).toHaveLength(2);
    expect(filterMovies(movies, { query: '', format: 'imax' }).map((m) => m.id)).toEqual(['1']);
    expect(filterMovies(movies, { query: 'thủ đức', format: 'all' }).map((m) => m.id)).toEqual(['2']);
  });

  it('does not retry 4xx client/auth errors in TanStack Query but retries transient errors', () => {
    expect(shouldRetryQuery(0, { status: 401 })).toBe(false);
    expect(shouldRetryQuery(0, { status: 403 })).toBe(false);
    expect(shouldRetryQuery(0, { status: 404 })).toBe(false);
    expect(shouldRetryQuery(0, { status: 422 })).toBe(false);
    expect(shouldRetryQuery(0, { status: 500 })).toBe(true);
    expect(shouldRetryQuery(1, { status: 503 })).toBe(true);
    expect(shouldRetryQuery(2, { status: 503 })).toBe(false);
  });
});
