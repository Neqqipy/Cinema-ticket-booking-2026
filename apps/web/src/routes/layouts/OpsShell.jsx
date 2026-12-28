import { Outlet, useMatches } from 'react-router';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/features/auth/auth-context';
import { ROLE_LABELS } from '@/features/auth/roles';
import { useSignOut } from '@/features/auth/use-sign-out';
import { getNavItemsForUser, OPS_NAV_ITEMS } from '@/routes/navigation';
import { PATHS } from '@/routes/paths';

function useCurrentRouteHandle() {
  const matches = useMatches();
  const match = matches.findLast((item) => item.handle?.title);
  return match?.handle ?? {};
}

export function OpsShell() {
  const { user } = useAuth();
  const signOut = useSignOut();
  const { title, description } = useCurrentRouteHandle();

  return (
    <AdminLayout
      title={title ?? 'CineVN Ops'}
      subtitle={description}
      navItems={getNavItemsForUser(OPS_NAV_ITEMS, user)}
      backTo={PATHS.home}
      profileTo={PATHS.accountProfile}
      user={user}
      roleLabel={user ? ROLE_LABELS[user.role] : undefined}
      onSignOut={signOut}
    >
      <Outlet />
    </AdminLayout>
  );
}
