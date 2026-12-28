import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { CustomerLayout } from '@/components/layout/CustomerLayout';
import { AssistantWidget } from '@/features/assistant/AssistantWidget';
import { useAuth } from '@/features/auth/auth-context';
import { AREA_ROLES, hasAnyRole } from '@/features/auth/roles';
import { useSignOut } from '@/features/auth/use-sign-out';
import { BookingProvider } from '@/features/booking/BookingProvider';
import { CUSTOMER_NAV_ITEMS } from '@/routes/navigation';
import { buildLoginPath, getHomePathForRole, PATHS } from '@/routes/paths';

/** Ô tìm kiếm trên header ghi vào `?q=` của trang chủ, nơi hiển thị danh sách phim. */
function useHeaderSearch() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const onHome = location.pathname === PATHS.home;

  const searchQuery = onHome ? (searchParams.get('q') ?? '') : '';

  const onSearchChange = (value) => {
    const nextParams = new URLSearchParams(onHome ? searchParams : undefined);
    if (value) {
      nextParams.set('q', value);
    } else {
      nextParams.delete('q');
    }
    const search = nextParams.toString();
    navigate({ pathname: PATHS.home, search: search ? `?${search}` : '' }, { replace: onHome });
  };

  return { searchQuery, onSearchChange };
}

export function PublicShell() {
  const { user, isRestoring } = useAuth();
  const location = useLocation();
  const signOut = useSignOut();
  const { searchQuery, onSearchChange } = useHeaderSearch();

  return (
    <CustomerLayout
      navItems={CUSTOMER_NAV_ITEMS}
      searchQuery={searchQuery}
      onSearchChange={onSearchChange}
      user={user}
      isRestoring={isRestoring}
      accountPath={hasAnyRole(user, AREA_ROLES.account) ? PATHS.accountProfile : undefined}
      opsPath={hasAnyRole(user, AREA_ROLES.ops) ? getHomePathForRole(user.role) : undefined}
      loginPath={location.pathname === PATHS.login ? `${PATHS.login}${location.search}` : buildLoginPath(location)}
      onSignOut={signOut}
    >
      <BookingProvider user={user}>
        <Outlet />
      </BookingProvider>
      <AssistantWidget key={user?.id ?? 'guest'} />
    </CustomerLayout>
  );
}
