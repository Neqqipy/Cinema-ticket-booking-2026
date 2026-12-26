import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { ToastProvider } from '@/components/ui/toast';
import { authStore, createAuthStore } from '@/features/auth/auth-store';
import { createQueryClient } from '@/lib/query-client';
import { AdminUsersPage } from '@/pages/AdminUsersPage';
import { createAppRoutes } from '@/routes/routes';

const CINEMA_LANDMARK = {
  id: '11111111-1111-4111-8111-111111111101',
  name: 'CinemaVN Landmark 81',
  slug: 'cinemavn-landmark-81',
  address: '720A Điện Biên Phủ, Bình Thạnh',
  city: 'TP. Hồ Chí Minh',
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const CINEMA_HOANKIEM = {
  id: '11111111-1111-4111-8111-111111111102',
  name: 'CinemaVN Hoàn Kiếm',
  slug: 'cinemavn-hoan-kiem',
  address: '24 Tràng Tiền, Hoàn Kiếm',
  city: 'Hà Nội',
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const ADMIN_USER = {
  id: '550e8400-e29b-41d4-a716-446655440001',
  email: 'admin@cinemavn.vn',
  fullName: 'Quản trị hệ thống',
  phone: '0901000001',
  role: 'admin',
  cinemaId: null,
  emailVerified: true,
  emailVerifiedAt: '2026-12-20T08:00:00.000Z',
  createdAt: '2026-12-20T08:00:00.000Z',
};

const CUSTOMER_USER = {
  id: '550e8400-e29b-41d4-a716-446655440002',
  email: 'khachhang@cinemavn.vn',
  fullName: 'Nguyễn Minh Khách',
  phone: '0902000002',
  role: 'customer',
  cinemaId: null,
  emailVerified: true,
  emailVerifiedAt: '2026-12-21T09:00:00.000Z',
  createdAt: '2026-12-21T09:00:00.000Z',
};

const STAFF_UNASSIGNED = {
  id: '550e8400-e29b-41d4-a716-446655440003',
  email: 'nhanvien@cinemavn.vn',
  fullName: 'Trần Thu Nhân Viên',
  phone: null,
  role: 'staff',
  cinemaId: null,
  emailVerified: false,
  emailVerifiedAt: null,
  createdAt: '2026-12-22T10:00:00.000Z',
};

const MANAGER_ASSIGNED = {
  id: '550e8400-e29b-41d4-a716-446655440004',
  email: 'quanly@cinemavn.vn',
  fullName: 'Lê Hoàng Quản Lý',
  phone: '0904000004',
  role: 'manager',
  cinemaId: CINEMA_LANDMARK.id,
  emailVerified: true,
  emailVerifiedAt: '2026-12-23T11:00:00.000Z',
  createdAt: '2026-12-23T11:00:00.000Z',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPage(initialEntry = '/admin/users') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AdminUsersPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('AdminUsersPage (/admin/users)', () => {
  let fetchMock;
  let usersDb;
  let cinemasDb;

  beforeEach(() => {
    usersDb = [MANAGER_ASSIGNED, STAFF_UNASSIGNED, CUSTOMER_USER, ADMIN_USER];
    cinemasDb = [CINEMA_LANDMARK, CINEMA_HOANKIEM];

    authStore.setSession({
      user: {
        id: ADMIN_USER.id,
        email: ADMIN_USER.email,
        fullName: ADMIN_USER.fullName,
        role: 'admin',
        cinemaId: null,
      },
      accessToken: 'test-admin-jwt',
    });

    fetchMock = vi.fn(async (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      const method = (init.method ?? 'GET').toUpperCase();
      const body = init.body ? JSON.parse(init.body) : null;

      if (url.pathname.endsWith('/cinemas') && method === 'GET') {
        return jsonResponse({
          data: cinemasDb,
          meta: { page: 1, pageSize: 100, total: cinemasDb.length, totalPages: 1 },
        });
      }

      if (url.pathname.endsWith('/admin/users') && method === 'GET') {
        const role = url.searchParams.get('role');
        const cinemaId = url.searchParams.get('cinemaId');
        const emailVerified = url.searchParams.get('emailVerified');
        const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
        const page = Number(url.searchParams.get('page') ?? 1);
        const pageSize = Number(url.searchParams.get('pageSize') ?? 5);

        let filtered = [...usersDb];
        if (role) {
          filtered = filtered.filter((u) => u.role === role);
        }
        if (cinemaId) {
          filtered = filtered.filter((u) => u.cinemaId === cinemaId);
        }
        if (emailVerified === 'true' || emailVerified === 'false') {
          const expected = emailVerified === 'true';
          filtered = filtered.filter((u) => u.emailVerified === expected);
        }
        if (q) {
          filtered = filtered.filter((u) => u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
        }

        const start = (page - 1) * pageSize;
        const paged = filtered.slice(start, start + pageSize);
        return jsonResponse({
          data: paged,
          meta: {
            page,
            pageSize,
            total: filtered.length,
            totalPages: filtered.length === 0 ? 0 : Math.ceil(filtered.length / pageSize),
          },
        });
      }

      if (url.pathname.includes('/admin/users/') && method === 'PATCH') {
        const id = decodeURIComponent(url.pathname.split('/').pop());
        const target = usersDb.find((u) => u.id === id);
        if (!target) {
          return jsonResponse({ error: { code: 'USER_NOT_FOUND', message: 'Không tìm thấy người dùng' } }, 404);
        }
        if (id === ADMIN_USER.id && body.role && body.role !== 'admin') {
          return jsonResponse(
            {
              error: {
                code: 'SELF_ROLE_CHANGE_FORBIDDEN',
                message: 'Quản trị viên không thể tự hạ quyền của chính mình',
              },
            },
            400,
          );
        }
        if (body.cinemaId && !cinemasDb.some((c) => c.id === body.cinemaId)) {
          return jsonResponse(
            {
              error: {
                code: 'CINEMA_NOT_FOUND',
                message: 'Cụm rạp được gán không tồn tại',
              },
            },
            404,
          );
        }

        const updated = {
          ...target,
          ...(body.role !== undefined ? { role: body.role } : {}),
          ...(body.cinemaId !== undefined ? { cinemaId: body.cinemaId } : {}),
        };
        usersDb = usersDb.map((u) => (u.id === id ? updated : u));
        return jsonResponse({ data: updated });
      }

      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy' } }, 404);
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    authStore.clearSession();
  });

  it('hiển thị danh sách người dùng, nhãn tài khoản hiện tại, cụm rạp và không có nút khóa tài khoản', async () => {
    renderPage();

    expect(await screen.findByText('Lê Hoàng Quản Lý')).toBeInTheDocument();
    expect(screen.getByText('Nguyễn Minh Khách')).toBeInTheDocument();
    expect(screen.getByText('Trần Thu Nhân Viên')).toBeInTheDocument();
    expect(screen.getByText('Quản trị hệ thống')).toBeInTheDocument();

    // Xác nhận gửi Bearer token từ authStore
    const firstCallHeaders = fetchMock.mock.calls[0][1].headers;
    expect(firstCallHeaders.get('Authorization')).toBe('Bearer test-admin-jwt');

    // Hiển thị nhãn "Bạn", tên cụm rạp được gán, cảnh báo "Chưa gán cụm rạp" cho Staff chưa gán
    expect(screen.getByText('Bạn')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('CinemaVN Landmark 81')).toBeInTheDocument();
    expect(within(table).getByText('Chưa gán cụm rạp')).toBeInTheDocument();
    expect(within(table).getByText('Toàn hệ thống')).toBeInTheDocument();

    // Đảm bảo không có chức năng khóa/mở khóa tài khoản ngoài phạm vi
    expect(screen.queryByRole('button', { name: /khóa/i })).not.toBeInTheDocument();
  });

  it('hỗ trợ tìm kiếm theo email/họ tên và lọc theo vai trò, cụm rạp, trạng thái xác thực email', async () => {
    const user = userEvent.setup();
    renderPage('/admin/users?cinemaId=not-a-valid-uuid');

    expect(await screen.findByText('Lê Hoàng Quản Lý')).toBeInTheDocument();

    // Đảm bảo URL có cinemaId không phải UUID không bị gửi thô gây lỗi 422
    const initialUserCall = fetchMock.mock.calls.find(([reqUrl]) => String(reqUrl).includes('/admin/users'));
    expect(String(initialUserCall[0])).not.toContain('not-a-valid-uuid');

    // Lọc theo vai trò Quản lý rạp
    await user.selectOptions(screen.getByLabelText('Vai trò'), 'manager');
    await waitFor(() => {
      expect(screen.getByText('Lê Hoàng Quản Lý')).toBeInTheDocument();
      expect(screen.queryByText('Nguyễn Minh Khách')).not.toBeInTheDocument();
    });

    // Đặt lại bộ lọc rồi lọc theo trạng thái Chưa xác thực email
    await user.selectOptions(screen.getByLabelText('Vai trò'), '');
    await user.selectOptions(screen.getByLabelText('Xác thực email'), 'false');
    await waitFor(() => {
      expect(screen.getByText('Trần Thu Nhân Viên')).toBeInTheDocument();
      expect(screen.queryByText('Lê Hoàng Quản Lý')).not.toBeInTheDocument();
    });

    // Tìm kiếm theo email
    await user.selectOptions(screen.getByLabelText('Xác thực email'), '');
    const searchInput = screen.getByLabelText('Tìm kiếm người dùng');
    await user.type(searchInput, 'khachhang@cinemavn.vn');
    await waitFor(() => {
      expect(screen.getByText('Nguyễn Minh Khách')).toBeInTheDocument();
      expect(screen.queryByText('Trần Thu Nhân Viên')).not.toBeInTheDocument();
    });
  });

  it('cho phép Admin đổi vai trò và gán hoặc bỏ gán cụm rạp trực tiếp trên giao diện', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Nguyễn Minh Khách')).toBeInTheDocument();
    const cinemasCallsBefore = fetchMock.mock.calls.filter(([reqUrl]) => String(reqUrl).includes('/cinemas')).length;

    // 1. Nâng quyền Khách hàng -> Quản lý rạp & gán cụm rạp CinemaVN Hoàn Kiếm
    await user.click(screen.getByRole('button', { name: 'Phân quyền người dùng Nguyễn Minh Khách' }));
    const dialog = await screen.findByRole('dialog');

    await user.selectOptions(within(dialog).getByLabelText(/Vai trò tài khoản/i), 'manager');
    await user.selectOptions(within(dialog).getByLabelText(/Cụm rạp phụ trách/i), CINEMA_HOANKIEM.id);
    await user.click(within(dialog).getByRole('button', { name: 'Lưu phân quyền' }));

    expect(await screen.findByText('Đã cập nhật phân quyền')).toBeInTheDocument();
    const patchCall = fetchMock.mock.calls.find(
      ([reqUrl, init]) => String(reqUrl).includes(`/admin/users/${CUSTOMER_USER.id}`) && init?.method === 'PATCH',
    );
    expect(patchCall).toBeDefined();
    expect(JSON.parse(patchCall[1].body)).toEqual({
      role: 'manager',
      cinemaId: CINEMA_HOANKIEM.id,
    });

    const table = screen.getByRole('table');
    expect(await within(table).findByText('CinemaVN Hoàn Kiếm')).toBeInTheDocument();

    // Xác nhận chỉ invalidate danh sách /admin/users, không gọi thừa lại GET /cinemas
    const cinemasCallsAfter = fetchMock.mock.calls.filter(([reqUrl]) => String(reqUrl).includes('/cinemas')).length;
    expect(cinemasCallsAfter).toBe(cinemasCallsBefore);

    // 2. Bỏ gán cụm rạp (cinemaId -> null) và chuyển về Khách hàng
    await user.click(screen.getByRole('button', { name: 'Phân quyền người dùng Nguyễn Minh Khách' }));
    const secondDialog = await screen.findByRole('dialog');

    await user.selectOptions(within(secondDialog).getByLabelText(/Vai trò tài khoản/i), 'customer');
    await user.selectOptions(within(secondDialog).getByLabelText(/Cụm rạp phụ trách/i), '');
    await user.click(within(secondDialog).getByRole('button', { name: 'Lưu phân quyền' }));

    await waitFor(() => {
      const patchCalls = fetchMock.mock.calls.filter(
        ([reqUrl, init]) => String(reqUrl).includes(`/admin/users/${CUSTOMER_USER.id}`) && init?.method === 'PATCH',
      );
      expect(patchCalls).toHaveLength(2);
      expect(JSON.parse(patchCalls[1][1].body)).toEqual({
        role: 'customer',
        cinemaId: null,
      });
    });
  });

  it('hiển thị thông báo lỗi rõ ràng từ API khi Admin tự hạ quyền của chính mình', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Quản trị hệ thống')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Phân quyền người dùng Quản trị hệ thống' }));
    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText('Tài khoản của bạn')).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText(/Vai trò tài khoản/i), 'customer');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu phân quyền' }));

    const alertBox = await within(dialog).findByRole('alert');
    expect(alertBox).toHaveTextContent('Quản trị viên không thể tự hạ quyền của chính mình');
    // Hộp thoại vẫn mở để Admin điều chỉnh lại
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('hiển thị đúng icon Clock cho tài khoản chưa xác thực email trong hộp thoại phân quyền', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Trần Thu Nhân Viên')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Phân quyền người dùng Trần Thu Nhân Viên' }));
    const dialog = await screen.findByRole('dialog');

    const unverifiedBadge = within(dialog).getByText('Chưa xác thực').closest('[data-slot="badge"]');
    expect(unverifiedBadge).not.toBeNull();
    expect(unverifiedBadge.querySelector('svg.lucide-clock')).not.toBeNull();
    expect(unverifiedBadge.querySelector('svg.lucide-circle-check')).toBeNull();
  });

  it('phân biệt rõ trạng thái lỗi API với danh sách rỗng và cho phép bấm Thử lại', async () => {
    const user = userEvent.setup();
    let shouldFail = true;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input) => {
        const url = new URL(typeof input === 'string' ? input : input.url);
        if (url.pathname.endsWith('/cinemas')) {
          return jsonResponse({ data: cinemasDb, meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 } });
        }
        if (shouldFail) {
          return jsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'Máy chủ đang bảo trì tạm thời' } }, 503);
        }
        return jsonResponse({ data: [], meta: { page: 1, pageSize: 5, total: 0, totalPages: 0 } });
      }),
    );

    renderPage();

    expect(await screen.findByText('Máy chủ đang bảo trì tạm thời')).toBeInTheDocument();
    expect(screen.queryByText('Chưa có người dùng nào')).not.toBeInTheDocument();

    shouldFail = false;
    await user.click(screen.getByRole('button', { name: /Thử lại/i }));

    expect(await screen.findByText('Chưa có người dùng nào')).toBeInTheDocument();
  });

  it('tải đúng trang AdminUsersPage qua Data Router tại đường dẫn /admin/users', async () => {
    const localAuthStore = createAuthStore({
      user: {
        id: ADMIN_USER.id,
        email: ADMIN_USER.email,
        fullName: ADMIN_USER.fullName,
        role: 'admin',
        cinemaId: null,
      },
      accessToken: 'test-admin-jwt',
    });
    const queryClient = createQueryClient();
    const router = createMemoryRouter(createAppRoutes(localAuthStore), {
      initialEntries: ['/admin/users'],
    });

    render(<App router={router} authStore={localAuthStore} queryClient={queryClient} defaultTheme="dark" />);

    expect(await screen.findByRole('heading', { name: 'Quản lý Người dùng & Phân quyền' })).toBeInTheDocument();
    expect(await screen.findByText('Lê Hoàng Quản Lý')).toBeInTheDocument();
  });
});
