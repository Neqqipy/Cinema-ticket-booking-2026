import {
  BarChart3,
  Building2,
  CalendarClock,
  Clapperboard,
  LayoutDashboard,
  QrCode,
  Tags,
  Ticket,
  Users,
} from 'lucide-react';
import { AREA_ROLES, hasAnyRole } from '@/features/auth/roles';
import { PATHS } from '@/routes/paths';

export const CUSTOMER_NAV_ITEMS = Object.freeze([
  { id: 'now-showing', label: 'Phim đang chiếu', to: PATHS.home, end: true },
  { id: 'schedule', label: 'Lịch chiếu', to: PATHS.showtimes },
  { id: 'tickets', label: 'Tra cứu vé', to: PATHS.bookingLookup },
]);

export const OPS_NAV_ITEMS = Object.freeze([
  {
    id: 'admin-dashboard',
    label: 'Bảng điều khiển',
    to: PATHS.adminDashboard,
    icon: LayoutDashboard,
    roles: AREA_ROLES.admin,
  },
  { id: 'staff-checkin', label: 'Soát vé QR', to: PATHS.staffCheckIn, icon: QrCode, roles: AREA_ROLES.staff },
  {
    id: 'manager-showtimes',
    label: 'Quản lý suất chiếu',
    to: PATHS.managerShowtimes,
    icon: CalendarClock,
    roles: AREA_ROLES.manager,
  },
  {
    id: 'manager-bookings',
    label: 'Đặt chỗ cụm rạp',
    to: PATHS.managerBookings,
    icon: Ticket,
    roles: AREA_ROLES.manager,
  },
  {
    id: 'manager-reports',
    label: 'Báo cáo cụm rạp',
    to: PATHS.managerReports,
    icon: BarChart3,
    roles: AREA_ROLES.manager,
  },
  {
    id: 'admin-cinemas',
    label: 'Cụm rạp & phòng chiếu',
    to: PATHS.adminCinemas,
    icon: Building2,
    roles: AREA_ROLES.admin,
  },
  { id: 'admin-movies', label: 'Phim & thể loại', to: PATHS.adminMovies, icon: Clapperboard, roles: AREA_ROLES.admin },
  { id: 'admin-pricing', label: 'Bảng giá & combo', to: PATHS.adminPricing, icon: Tags, roles: AREA_ROLES.admin },
  { id: 'admin-users', label: 'Người dùng', to: PATHS.adminUsers, icon: Users, roles: AREA_ROLES.admin },
]);

/** Chỉ hiển thị mục điều hướng mà vai trò hiện tại được phép mở, tránh dẫn người dùng tới trang 403. */
export function getNavItemsForUser(items, user) {
  return items.filter((item) => !item.roles || hasAnyRole(user, item.roles));
}
