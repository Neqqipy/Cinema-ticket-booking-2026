import { AREA_ROLES, hasAnyRole, ROLES } from '@/features/auth/roles';

export const PATHS = Object.freeze({
  home: '/',
  showtimes: '/showtimes',
  showtimeSeats: '/showtimes/:showtimeId/seats',
  showtimeCheckout: '/showtimes/:showtimeId/checkout',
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

const PROTECTED_PREFIX_ROLES = Object.freeze([
  [PATHS.accountProfile, AREA_ROLES.profile],
  [PATHS.account, AREA_ROLES.account],
  [PATHS.staff, AREA_ROLES.staff],
  [PATHS.manager, AREA_ROLES.manager],
  [PATHS.admin, AREA_ROLES.admin],
]);

export function getHomePathForRole(role) {
  return ROLE_HOME_PATHS[role] ?? PATHS.home;
}

function hasControlChars(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function matchesPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function canRoleAccessPath(role, path) {
  const pathname = path.split(/[?#]/, 1)[0];
  const matched = PROTECTED_PREFIX_ROLES.find(([prefix]) => matchesPrefix(pathname, prefix));
  if (!matched) {
    return true;
  }
  return hasAnyRole({ role }, matched[1]);
}

/**
 * Chỉ chấp nhận đường dẫn nội bộ dạng `/abc` để chặn open redirect qua `?redirectTo=`
 * (bao gồm `//evil.com`, `/\evil.com` và ký tự điều khiển như `%09`, `%0A` mà trình duyệt tự bỏ).
 */
export function sanitizeRedirectPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null;
  }
  if (hasControlChars(value)) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(value, 'https://cinevn.local');
  } catch {
    return null;
  }

  if (
    parsed.origin !== 'https://cinevn.local' ||
    !parsed.pathname.startsWith('/') ||
    parsed.pathname.startsWith('//')
  ) {
    return null;
  }
  if (parsed.pathname === PATHS.login) {
    return null;
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

export function buildShowtimeSeatsPath(showtimeId) {
  return `/showtimes/${encodeURIComponent(showtimeId)}/seats`;
}

export function buildShowtimeCheckoutPath(showtimeId) {
  return `/showtimes/${encodeURIComponent(showtimeId)}/checkout`;
}

export function buildLoginPath(location) {
  const target = `${location.pathname}${location.search ?? ''}`;
  const safeTarget = sanitizeRedirectPath(target);
  if (!safeTarget || safeTarget === PATHS.home) {
    return PATHS.login;
  }
  return `${PATHS.login}?${new URLSearchParams({ redirectTo: safeTarget })}`;
}
