import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import App from '@/App';
import { createAuthStore } from '@/features/auth/auth-store';
import { createDevSession } from '@/features/auth/dev-sessions';
import { ROLES } from '@/features/auth/roles';
import { createQueryClient } from '@/lib/query-client';
import { PATHS } from '@/routes/paths';
import { createAppRoutes } from '@/routes/routes';

function renderAt(path, { session = null } = {}) {
  const authStore = createAuthStore(session);
  const queryClient = createQueryClient();
  const router = createMemoryRouter(createAppRoutes(authStore), {
    initialEntries: [path],
  });

  const view = render(<App router={router} authStore={authStore} queryClient={queryClient} defaultTheme="light" />);

  return { ...view, router, authStore, queryClient };
}

describe('React Router 8 Data Router and role-based route protection', () => {
  it('allows guests on public routes and renders 404 for unknown paths', async () => {
    const { router } = renderAt(PATHS.showtimes);
    expect(await screen.findByRole('heading', { name: 'Lịch chiếu theo rạp và ngày' })).toBeInTheDocument();

    await act(async () => {
      await router.navigate('/duong-dan-khong-ton-tai');
    });
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
  });

  it.each([
    [PATHS.accountProfile, '/login?redirectTo=%2Faccount%2Fprofile'],
    [PATHS.staffCheckIn, '/login?redirectTo=%2Fstaff%2Fcheck-in'],
    [PATHS.managerShowtimes, '/login?redirectTo=%2Fmanager%2Fshowtimes'],
    [PATHS.adminDashboard, '/login?redirectTo=%2Fadmin%2Fdashboard'],
  ])('redirects unauthenticated access from %s to login with redirectTo', async (targetPath, expectedUrl) => {
    const { router } = renderAt(targetPath);

    expect(await screen.findByRole('heading', { name: 'Đăng nhập CineVN' })).toBeInTheDocument();
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(expectedUrl);
  });

  it('restricts customer to /account and blocks ops routes with 403', async () => {
    const { router } = renderAt(PATHS.account, { session: createDevSession(ROLES.CUSTOMER) });

    expect(await screen.findByRole('heading', { name: 'Hồ sơ cá nhân' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.accountProfile);

    await act(async () => {
      await router.navigate(PATHS.staffCheckIn);
    });
    expect(await screen.findByRole('heading', { name: 'Bạn không có quyền truy cập khu vực này' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.forbidden);
  });

  it('allows staff into /staff/check-in and blocks /manager and /admin with 403', async () => {
    const { router } = renderAt(PATHS.staff, { session: createDevSession(ROLES.STAFF) });

    expect(await screen.findByRole('heading', { name: 'Soát vé QR và danh sách khán giả' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.staffCheckIn);

    await act(async () => {
      await router.navigate(PATHS.managerShowtimes);
    });
    expect(await screen.findByRole('heading', { name: 'Bạn không có quyền truy cập khu vực này' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.forbidden);

    await act(async () => {
      await router.navigate(PATHS.adminDashboard);
    });
    expect(router.state.location.pathname).toBe(PATHS.forbidden);
  });

  it('allows manager into /staff and /manager but blocks /admin with 403', async () => {
    const { router } = renderAt(PATHS.manager, { session: createDevSession(ROLES.MANAGER) });

    expect(await screen.findByRole('heading', { name: 'Vận hành suất chiếu cụm rạp' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.managerShowtimes);

    await act(async () => {
      await router.navigate(PATHS.staffCheckIn);
    });
    expect(await screen.findByRole('heading', { name: 'Soát vé QR và danh sách khán giả' })).toBeInTheDocument();

    await act(async () => {
      await router.navigate(PATHS.adminUsers);
    });
    expect(await screen.findByRole('heading', { name: 'Bạn không có quyền truy cập khu vực này' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.forbidden);
  });

  it('allows admin across /admin, /manager, and /staff routes', async () => {
    const { router } = renderAt(PATHS.admin, { session: createDevSession(ROLES.ADMIN) });

    expect(await screen.findByRole('heading', { name: 'Thống kê doanh thu và tỉ lệ lấp đầy' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.adminDashboard);

    await act(async () => {
      await router.navigate(PATHS.managerReports);
    });
    expect(await screen.findByRole('heading', { name: 'Thống kê doanh thu và tỉ lệ lấp đầy' })).toBeInTheDocument();
  });

  it.each([ROLES.STAFF, ROLES.MANAGER, ROLES.ADMIN])(
    'allows %s on /account/profile without Vé của tôi tab and blocks /account/bookings with 403',
    async (role) => {
      const { router } = renderAt(PATHS.accountProfile, { session: createDevSession(role) });

      expect(await screen.findByRole('heading', { name: 'Hồ sơ cá nhân' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe(PATHS.accountProfile);
      expect(screen.queryByRole('link', { name: /Vé của tôi/i })).not.toBeInTheDocument();

      await act(async () => {
        await router.navigate(PATHS.accountBookings);
      });
      expect(
        await screen.findByRole('heading', { name: 'Bạn không có quyền truy cập khu vực này' }),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe(PATHS.forbidden);
    },
  );

  it('submits login action in dev mode and redirects back to requested protected route', async () => {
    const user = userEvent.setup();
    const { router } = renderAt(PATHS.managerShowtimes);

    expect(await screen.findByRole('heading', { name: 'Đăng nhập CineVN' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Quản lý rạp' }));

    expect(await screen.findByRole('heading', { name: 'Vận hành suất chiếu cụm rạp' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.managerShowtimes);
  });

  it('redirects already authenticated users away from /login to their role home', async () => {
    const { router } = renderAt(PATHS.login, { session: createDevSession(ROLES.STAFF) });

    expect(await screen.findByRole('heading', { name: 'Soát vé QR và danh sách khán giả' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.staffCheckIn);
  });

  it('ignores redirectTo containing control characters without hitting ErrorBoundary', async () => {
    const { router } = renderAt('/login?redirectTo=%2F%09%2Fevil.com', {
      session: createDevSession(ROLES.STAFF),
    });

    expect(await screen.findByRole('heading', { name: 'Soát vé QR và danh sách khán giả' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.staffCheckIn);
  });

  it('falls back to role home after login when redirectTo targets an unauthorized area', async () => {
    const user = userEvent.setup();
    const { router } = renderAt('/login?redirectTo=%2Fadmin%2Fdashboard');

    expect(await screen.findByRole('heading', { name: 'Đăng nhập CineVN' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Khách hàng' }));

    expect(await screen.findByRole('heading', { name: 'PHIM ĐANG CHIẾU' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.home);
  });

  it('renders 404 inside OpsShell for unknown paths under /admin', async () => {
    renderAt('/admin/khong-co', { session: createDevSession(ROLES.ADMIN) });

    expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Về trang Khách hàng/i })).toBeInTheDocument();
  });

  it('loads and updates URL movie filters through Data Router loader', async () => {
    const user = userEvent.setup();
    const { router } = renderAt('/?format=imax');

    expect(await screen.findByRole('heading', { name: 'PHIM ĐANG CHIẾU' })).toBeInTheDocument();
    expect(screen.queryByText('ĐÀO, PHỞ VÀ PIANO')).not.toBeInTheDocument();
    expect(screen.getAllByText('DUNE: HÀNH TINH CÁT 2').length).toBeGreaterThanOrEqual(2);

    await user.click(screen.getByRole('button', { name: '2D' }));
    expect((await screen.findAllByText('ĐÀO, PHỞ VÀ PIANO')).length).toBeGreaterThanOrEqual(1);
    expect(router.state.location.search).toBe('?format=2d');
  });

  it('clears TanStack Query cache and redirects reactively when session is cleared', async () => {
    const { router, authStore, queryClient } = renderAt(PATHS.adminDashboard, {
      session: createDevSession(ROLES.ADMIN),
    });

    expect(await screen.findByRole('heading', { name: 'Thống kê doanh thu và tỉ lệ lấp đầy' })).toBeInTheDocument();
    queryClient.setQueryData(['admin', 'summary'], { revenue: 100 });
    expect(queryClient.getQueryData(['admin', 'summary'])).toEqual({ revenue: 100 });

    act(() => {
      authStore.clearSession();
    });

    expect(await screen.findByRole('heading', { name: 'Đăng nhập CineVN' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATHS.login);
    expect(queryClient.getQueryData(['admin', 'summary'])).toBeUndefined();
  });
});
