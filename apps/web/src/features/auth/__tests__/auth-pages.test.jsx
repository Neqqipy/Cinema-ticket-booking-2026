import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { createAuthStore } from '@/features/auth/auth-store';
import { createQueryClient } from '@/lib/query-client';
import { createAppRoutes } from '@/routes/routes';

const USER = { id: 'u-1', role: 'customer', fullName: 'Nguyễn An', email: 'an@example.com' };
const PROFILE = { ...USER, phone: '0901234567', emailVerified: true, createdAt: '2026-12-20T08:00:00Z' };

const ok = (data, status = 200) => ({ status, body: { data } });
const fail = (status, code, message, details) => ({ status, body: { error: { code, message, details } } });

describe('auth and account pages', () => {
  let handlers;
  let requests;

  beforeEach(() => {
    requests = [];
    handlers = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init = {}) => {
        const { pathname, search } = new URL(url);
        const key = `${init.method ?? 'GET'} ${pathname.replace('/api/v1', '')}`;
        const request = { key, search, body: init.body ? JSON.parse(init.body) : undefined };
        requests.push(request);
        const { status, body } = (await handlers[key]?.(request)) ?? fail(404, 'NOT_FOUND', 'Không có dữ liệu');
        return new Response(status === 204 ? null : JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  const sent = (key) => requests.filter((request) => request.key === key);

  function renderAt(path, { session = null, restore } = {}) {
    const authStore = createAuthStore(session);
    if (restore) authStore.trackRestore(restore(authStore));
    const router = createMemoryRouter(createAppRoutes(authStore), { initialEntries: [path] });
    render(<App router={router} authStore={authStore} queryClient={createQueryClient()} defaultTheme="light" />);
    return { router, authStore, user: userEvent.setup() };
  }
  const signedIn = { session: { user: USER, accessToken: 'jwt' } };

  async function submitLogin(user, password = 'MatKhau123') {
    await user.type(await screen.findByLabelText(/^Email/), 'an@example.com');
    await user.type(screen.getByLabelText(/^Mật khẩu/), password);
    await user.click(screen.getByRole('button', { name: 'Đăng nhập ngay' }));
  }

  it('logs in through the API and returns to the requested page', async () => {
    handlers['POST /auth/login'] = () => ok({ accessToken: 'jwt', expiresIn: 900, user: USER });
    handlers['GET /auth/me'] = () => ok(PROFILE);
    const { router, authStore, user } = renderAt('/login?redirectTo=%2Faccount%2Fprofile');

    await submitLogin(user);

    expect(await screen.findByRole('heading', { name: 'Hồ sơ cá nhân' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/account/profile');
    expect(authStore.getAccessToken()).toBe('jwt');
  });

  it('shows the server message for wrong credentials and clears the password', async () => {
    handlers['POST /auth/login'] = () => fail(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
    const { user } = renderAt('/login');

    await submitLogin(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Email hoặc mật khẩu không đúng');
    expect(screen.getByLabelText(/^Mật khẩu/)).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Gửi lại email' })).not.toBeInTheDocument();
  });

  it('offers to resend the verification email when the account is not verified', async () => {
    handlers['POST /auth/login'] = () => fail(403, 'EMAIL_NOT_VERIFIED', 'Vui lòng xác thực email trước khi đăng nhập');
    handlers['POST /auth/resend-verification'] = () => ok({ message: 'Liên kết mới sẽ được gửi' }, 202);
    const { user } = renderAt('/login');

    await submitLogin(user);
    await user.click(await screen.findByRole('button', { name: 'Gửi lại email' }));

    expect(await screen.findByText(/bạn sẽ nhận được email mới/)).toBeInTheDocument();
    expect(sent('POST /auth/resend-verification')[0].body).toEqual({ email: 'an@example.com' });
  });

  it('validates registration, maps a duplicate email to its field, then shows the next step', async () => {
    handlers['POST /auth/register'] = ({ body }) =>
      body.email === 'cu@example.com' ? fail(409, 'EMAIL_ALREADY_EXISTS', 'Email này đã được đăng ký') : ok(USER, 201);
    const { user } = renderAt('/register');

    const submit = await screen.findByRole('button', { name: 'Tạo tài khoản' });
    await user.type(screen.getByLabelText(/^Họ và tên/), 'Nguyễn An');
    await user.type(screen.getByLabelText(/^Email/), 'cu@example.com');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'MatKhau123');
    await user.type(screen.getByLabelText(/^Nhập lại mật khẩu/), 'khac');
    await user.click(submit);
    expect(await screen.findByText('Mật khẩu nhập lại không khớp')).toBeInTheDocument();
    expect(sent('POST /auth/register')).toHaveLength(0);

    await user.clear(screen.getByLabelText(/^Nhập lại mật khẩu/));
    await user.type(screen.getByLabelText(/^Nhập lại mật khẩu/), 'MatKhau123');
    await user.click(submit);
    expect(await screen.findByText(/Email này đã được đăng ký/)).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^Email/));
    await user.type(screen.getByLabelText(/^Email/), 'moi@example.com');
    await user.click(submit);
    expect(await screen.findByRole('heading', { name: 'Kiểm tra email của bạn' })).toBeInTheDocument();
    expect(sent('POST /auth/register').at(-1).body).not.toHaveProperty('confirmPassword');
  });

  it('verifies the email token exactly once', async () => {
    handlers['POST /auth/verify-email'] = () => ok(PROFILE);
    renderAt('/verify-email?token=abc');

    expect(await screen.findByRole('heading', { name: 'Xác thực email thành công!' })).toBeInTheDocument();
    expect(sent('POST /auth/verify-email').map((request) => request.body)).toEqual([{ token: 'abc' }]);
  });

  it('offers a new link when the verification link is no longer valid', async () => {
    handlers['POST /auth/verify-email'] = () => fail(400, 'EMAIL_VERIFICATION_INVALID', 'Liên kết đã hết hạn');
    renderAt('/verify-email?token=cu');

    expect(await screen.findByRole('heading', { name: 'Link không còn dùng được' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gửi link mới' })).toBeInTheDocument();
  });

  it('keeps a protected page after reload while the session is being restored', async () => {
    handlers['GET /auth/me'] = () => ok(PROFILE);
    const { router } = renderAt('/account/profile', {
      restore: async (store) => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        store.setSession({ user: USER, accessToken: 'jwt' });
      },
    });

    expect(await screen.findByRole('heading', { name: 'Hồ sơ cá nhân' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/account/profile');
  });

  it('saves the profile and updates the name in the header', async () => {
    handlers['GET /auth/me'] = () => ok(PROFILE);
    handlers['PATCH /auth/me'] = ({ body }) => ok({ ...PROFILE, ...body });
    const { user } = renderAt('/account/profile', signedIn);

    const name = await screen.findByLabelText(/^Họ và tên/);
    await user.clear(name);
    await user.type(name, 'Trần Bình');
    await user.clear(screen.getByLabelText(/^Số điện thoại/));
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    expect(await screen.findByText('Đã lưu hồ sơ')).toBeInTheDocument();
    expect(sent('PATCH /auth/me')[0].body).toEqual({ fullName: 'Trần Bình', phone: null });
    expect(screen.getByRole('link', { name: 'Trần Bình' })).toBeInTheDocument();
  });

  it('lists bookings, opens the QR code and filters checked-in tickets', async () => {
    const booking = {
      bookingCode: 'CVN-ABCD2345',
      status: 'confirmed',
      qrPayload: 'CVN-ABCD2345.sig',
      checkedInAt: null,
      customer: { name: 'An', emailMasked: 'a***@e***.com', phoneMasked: null },
      showtime: {
        id: 's1',
        startsAt: '2026-12-26T12:30:00Z',
        format: '2D',
        movie: { title: 'Mai', ageRating: 'T18', durationMinutes: 131, posterUrl: null },
        cinema: { name: 'CineVN Nguyễn Văn Cừ', address: 'Quận 5' },
        auditorium: { name: 'Phòng 1' },
      },
      tickets: [{ seatId: 'a1', seatCode: 'A1' }],
      concessions: [],
      totalAmountVnd: 95000,
      ticketsTotalVnd: 95000,
      createdAt: '2026-12-25T15:00:00Z',
    };
    handlers['GET /bookings/me'] = ({ search }) => {
      const empty = search.includes('checkedIn=true');
      return {
        status: 200,
        body: { data: empty ? [] : [booking], meta: { page: 1, total: empty ? 0 : 1, totalPages: empty ? 0 : 1 } },
      };
    };
    const { router, user } = renderAt('/account/bookings', signedIn);

    await user.click(await screen.findByRole('button', { name: 'Xem mã QR vé CVN-ABCD2345' }));
    expect(await screen.findByRole('img', { name: 'Mã QR vé CVN-ABCD2345' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Đóng' }));

    await user.click(screen.getByRole('button', { name: 'Đã soát vé' }));
    expect(await screen.findByText('Không có vé nào ở mục này')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?status=checked_in');
  });

  it('keeps the session and warns when sign-out cannot reach the server', async () => {
    handlers['GET /auth/me'] = () => ok(PROFILE);
    handlers['POST /auth/logout'] = () => fail(503, 'UNAVAILABLE', 'Lỗi');
    const { authStore, user } = renderAt('/account/profile', signedIn);

    await user.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
    expect(await screen.findByText('Chưa đăng xuất được')).toBeInTheDocument();
    expect(authStore.getUser()).not.toBeNull();

    handlers['POST /auth/logout'] = () => ({ status: 204 });
    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await waitFor(() => expect(authStore.getUser()).toBeNull());
  });
});
