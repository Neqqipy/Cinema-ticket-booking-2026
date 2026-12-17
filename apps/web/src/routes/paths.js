import { ROLES } from '@/features/auth/roles';

export const PATHS = Object.freeze({
  home: '/',
  showtimes: '/showtimes',
  bookingLookup: '/booking-lookup',
  login: '/login',
  register: '/register',
  verifyEmail: '/verify-email',
  forbidden: '/forbidden',
  account: '/account',
  accountProfile: '/account/profile',
  accountBookings: '/account/bookings',
  staff: '/staff',
  staffCheckIn: '/staff/check-in',
  manager: '/manager',
  managerShowtimes: '/manager/showtimes',
  managerBookings: '/manager/bookings',
  managerReports: '/manager/reports',
  admin: '/admin',
  adminDashboard: '/admin/dashboard',
  adminCinemas: '/admin/cinemas',
  adminMovies: '/admin/movies',
  adminPricing: '/admin/pricing',
  adminUsers: '/admin/users',
});

const ROLE_HOME_PATHS = Object.freeze({
  [ROLES.CUSTOMER]: PATHS.home,
  [ROLES.STAFF]: PATHS.staffCheckIn,
  [ROLES.MANAGER]: PATHS.managerShowtimes,
  [ROLES.ADMIN]: PATHS.adminDashboard,
});

export function getHomePathForRole(role) {
  return ROLE_HOME_PATHS[role] ?? PATHS.home;
}

/**
 * Chỉ chấp nhận đường dẫn nội bộ dạng `/abc` để chặn open redirect qua `?redirectTo=`
 * (ví dụ `//evil.com`, `/\evil.com` hay `https://evil.com`).
 */
export function sanitizeRedirectPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null;
  }
  if (value === PATHS.login || value.startsWith(`${PATHS.login}?`)) {
    return null;
  }
  return value;
}

export function buildLoginPath(location) {
  const target = `${location.pathname}${location.search ?? ''}`;
  const safeTarget = sanitizeRedirectPath(target);
  if (!safeTarget || safeTarget === PATHS.home) {
    return PATHS.login;
  }
  return `${PATHS.login}?${new URLSearchParams({ redirectTo: safeTarget })}`;
}
