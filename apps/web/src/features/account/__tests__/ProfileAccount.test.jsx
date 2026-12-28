import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { createAuthStore } from '@/features/auth/auth-store';
import { toAvatarDataUrl } from '@/lib/avatar-image';
import { createQueryClient } from '@/lib/query-client';
import { createAppRoutes } from '@/routes/routes';

const USER = { id: 'u-1', role: 'customer', fullName: 'Nguyễn An', email: 'an@example.com' };
const PROFILE = {
  ...USER,
  phone: null,
  emailVerified: true,
  createdAt: '2026-12-20T08:00:00Z',
  avatarUrl: null,
  hasPassword: true,
  googleLinked: false,
};
const IMAGE = 'data:image/jpeg;base64,/9j/4AAQ';
const ok = (data) => ({ status: 200, body: { data } });
const wrongPassword = (field) => ({
  status: 422,
  body: {
    error: {
      code: 'PASSWORD_INCORRECT',
      message: 'Mật khẩu không đúng',
      details: [{ field, message: 'Mật khẩu không đúng' }],
    },
  },
});

describe('profile account management', () => {
  let handlers;
  let requests;

  beforeAll(() => import('@/pages/ProfilePage'), 30_000);

  beforeEach(() => {
    requests = [];
    handlers = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init = {}) => {
        const key = `${init.method ?? 'GET'} ${new URL(url).pathname.replace('/api/v1', '')}`;
        const body = init.body ? JSON.parse(init.body) : undefined;
        requests.push({ key, body });
        const response = (await handlers[key]?.(body)) ?? { status: 404, body: { error: { code: 'X', message: 'X' } } };
        return new Response(response.status === 204 ? null : JSON.stringify(response.body), {
          status: response.status,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const bodyOf = (key) => requests.findLast((request) => request.key === key)?.body;

  async function renderProfile(overrides = {}) {
    const profile = { ...PROFILE, ...overrides };
    handlers['GET /auth/me'] = () => ok(profile);
    const authStore = createAuthStore({ user: USER, accessToken: 'jwt' });
    const router = createMemoryRouter(createAppRoutes(authStore), { initialEntries: ['/account/profile'] });
    render(<App router={router} authStore={authStore} queryClient={createQueryClient()} defaultTheme="light" />);
    await screen.findByRole('heading', { name: 'Bảo mật' });
    return { authStore, router, user: userEvent.setup() };
  }

  function stubGoogle() {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client');
    const initCodeClient = (config) => ({ requestCode: () => config.callback({ code: 'google-code' }) });
    vi.stubGlobal('google', { accounts: { oauth2: { initCodeClient } } });
  }

  it('shrinks and uploads an avatar, shows it in the header, then removes it', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 800, height: 600, close: () => {} }));
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => {}, drawImage });
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(IMAGE);
    handlers['PUT /auth/me/avatar'] = ({ image }) => ok({ ...PROFILE, avatarUrl: image });
    handlers['DELETE /auth/me/avatar'] = () => ok(PROFILE);
    const { user } = await renderProfile();
    expect(screen.queryByRole('button', { name: 'Xóa ảnh' })).not.toBeInTheDocument();

    await user.upload(screen.getByLabelText('Chọn ảnh đại diện'), new File(['x'], 'a.png', { type: 'image/png' }));

    expect(await screen.findByText('Đã đổi ảnh đại diện')).toBeInTheDocument();
    expect(drawImage.mock.calls[0].slice(1)).toEqual([100, 0, 600, 600, 0, 0, 256, 256]);
    expect(bodyOf('PUT /auth/me/avatar')).toEqual({ image: IMAGE });
    expect(within(screen.getByRole('banner')).getByRole('presentation')).toHaveAttribute('src', IMAGE);

    await user.click(screen.getByRole('button', { name: 'Xóa ảnh' }));
    expect(await screen.findByText('Đã xóa ảnh đại diện')).toBeInTheDocument();
    expect(document.querySelector(`img[src="${IMAGE}"]`)).toBeNull();
  });

  it('shows the phone number as stored after saving a pasted +84 number', async () => {
    handlers['PATCH /auth/me'] = (body) => ok({ ...PROFILE, ...body });
    const { user } = await renderProfile({ phone: '0901234567' });
    const phone = screen.getByLabelText(/^Số điện thoại/);
    await user.clear(phone);
    await user.click(phone);
    await user.paste('+84 0789 441 629');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    expect(await screen.findByText('Đã lưu hồ sơ')).toBeInTheDocument();
    expect(bodyOf('PATCH /auth/me').phone).toBe('0789441629');
    expect(phone).toHaveValue('789 441 629');
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
  });

  it.each([
    [{ byUser: true }, '/'],
    [undefined, '/login'],
  ])('leaves a page still on screen when the session ends (%j) for %s', async (options, pathname) => {
    const { authStore, router } = await renderProfile();
    act(() => authStore.clearSession(options));
    await waitFor(() => expect(router.state.location.pathname).toBe(pathname));
  });

  it('labels only the avatar button that is running', async () => {
    const pending = [];
    const wait = () => new Promise((resolve) => pending.push(resolve));
    vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10, close: () => {} }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => {}, drawImage: () => {} });
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(IMAGE);
    handlers['DELETE /auth/me/avatar'] = wait;
    handlers['PUT /auth/me/avatar'] = wait;
    const { user } = await renderProfile({ avatarUrl: IMAGE });

    await user.upload(screen.getByLabelText('Chọn ảnh đại diện'), new File(['x'], 'a.png', { type: 'image/png' }));
    expect(await screen.findByRole('button', { name: 'Đang lưu ảnh...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Xóa ảnh' })).toBeDisabled();
    await waitFor(() => expect(pending).toHaveLength(1));
    pending[0](ok({ ...PROFILE, avatarUrl: IMAGE }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Đổi ảnh' })).toBeEnabled());

    await user.click(screen.getByRole('button', { name: 'Xóa ảnh' }));
    expect(await screen.findByRole('button', { name: 'Đang xóa...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Đổi ảnh' })).toBeDisabled();
    await waitFor(() => expect(pending).toHaveLength(2));
    pending[1](ok(PROFILE));
    expect(await screen.findByText('Đã xóa ảnh đại diện')).toBeInTheDocument();
  });

  it('releases the decoded image even when drawing fails', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10, close }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: () => {},
      drawImage: () => {
        throw new Error('Lỗi vẽ ảnh');
      },
    });
    await expect(toAvatarDataUrl(new File(['x'], 'a.png', { type: 'image/png' }))).rejects.toThrow('Lỗi vẽ ảnh');
    expect(close).toHaveBeenCalledOnce();
  });

  it('reports an unreadable image without calling the server', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('bad')));
    const { user } = await renderProfile();
    await user.upload(screen.getByLabelText('Chọn ảnh đại diện'), new File(['x'], 'a.png', { type: 'image/png' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không đọc được ảnh này');
    expect(bodyOf('PUT /auth/me/avatar')).toBeUndefined();
  });

  it('changes the password and shows a wrong current password on its field', async () => {
    handlers['PUT /auth/me/password'] = () => wrongPassword('currentPassword');
    const { user } = await renderProfile();
    const current = screen.getByLabelText(/^Mật khẩu hiện tại/);
    await user.type(current, 'MatKhau123');
    await user.type(screen.getByLabelText(/^Mật khẩu mới/), 'MatKhauMoi1');
    await user.type(screen.getByLabelText(/^Nhập lại mật khẩu mới/), 'MatKhauMoi1');
    const submit = screen.getByRole('button', { name: 'Đổi mật khẩu' });

    await user.click(submit);
    expect(await screen.findByText('Mật khẩu không đúng')).toBeInTheDocument();
    expect(current).toHaveAttribute('aria-invalid', 'true');

    handlers['PUT /auth/me/password'] = () => ok(PROFILE);
    await user.click(submit);
    expect(await screen.findByText('Đã đổi mật khẩu')).toBeInTheDocument();
    expect(bodyOf('PUT /auth/me/password')).toEqual({ currentPassword: 'MatKhau123', newPassword: 'MatKhauMoi1' });
    expect(current).toHaveValue('');
  });

  it('lets a Google account set its first password after confirming with Google', async () => {
    stubGoogle();
    handlers['PUT /auth/me/password'] = () => ok({ ...PROFILE, googleLinked: true });
    const { user } = await renderProfile({ hasPassword: false, googleLinked: true });
    expect(screen.getByText('Đã liên kết')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Mật khẩu hiện tại/)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/^Mật khẩu mới/), 'MatKhauMoi1');
    await user.type(screen.getByLabelText(/^Nhập lại mật khẩu mới/), 'MatKhauMoi1');
    await user.click(screen.getByRole('button', { name: 'Đặt mật khẩu' }));

    expect(await screen.findByText('Đã đặt mật khẩu')).toBeInTheDocument();
    expect(bodyOf('PUT /auth/me/password')).toEqual({ googleCode: 'google-code', newPassword: 'MatKhauMoi1' });
    expect(screen.getByRole('button', { name: 'Đổi mật khẩu' })).toBeInTheDocument();
  });

  it('resends the verification email and signs out other devices', async () => {
    handlers['POST /auth/resend-verification'] = () => ({ status: 202, body: { data: {} } });
    handlers['POST /auth/logout-others'] = () => ok({ revokedSessions: 2 });
    const { user } = await renderProfile({ emailVerified: false });
    expect(screen.getByText('Email chưa xác thực')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Gửi lại email' }));
    await waitFor(() => expect(bodyOf('POST /auth/resend-verification')).toEqual({ email: USER.email }));
    await user.click(screen.getByRole('button', { name: 'Đăng xuất thiết bị khác' }));
    expect(await screen.findByText('Đã đăng xuất 2 thiết bị khác')).toBeInTheDocument();
  });

  it('deletes the account only after confirmation, then ends the session on the home page', async () => {
    handlers['DELETE /auth/me'] = () => wrongPassword('password');
    const { authStore, router, user } = await renderProfile();
    await user.click(screen.getByRole('button', { name: 'Xóa tài khoản' }));
    const dialog = within(await screen.findByRole('dialog'));

    await user.click(dialog.getByRole('button', { name: 'Xóa vĩnh viễn' }));
    expect(await dialog.findByText('Mật khẩu là bắt buộc')).toBeInTheDocument();
    expect(bodyOf('DELETE /auth/me')).toBeUndefined();

    await user.type(dialog.getByLabelText(/^Nhập mật khẩu để xác nhận/), 'MatKhau123');
    await user.click(dialog.getByRole('button', { name: 'Xóa vĩnh viễn' }));
    expect(await dialog.findByText('Mật khẩu không đúng')).toBeInTheDocument();
    expect(authStore.getUser()).not.toBeNull();

    handlers['DELETE /auth/me'] = () => ({ status: 204 });
    await user.click(dialog.getByRole('button', { name: 'Xóa vĩnh viễn' }));
    await waitFor(() => expect(authStore.getUser()).toBeNull());
    expect(router.state.location.pathname).toBe('/');
    expect(bodyOf('DELETE /auth/me')).toEqual({ password: 'MatKhau123' });
  });

  it('resets unsaved changes with Hủy and prompts confirmation before leaving when dirty', async () => {
    const { router, user } = await renderProfile({ fullName: 'Nguyễn An', phone: '0901234567' });
    const nameInput = screen.getByLabelText(/^Họ và tên/);
    const saveButton = screen.getByRole('button', { name: 'Lưu thay đổi' });

    expect(screen.queryByRole('button', { name: 'Hủy' })).not.toBeInTheDocument();

    await user.clear(nameInput);
    await user.type(nameInput, 'Nguyễn An Đang Sửa');
    expect(saveButton).toBeEnabled();

    const cancelButton = screen.getByRole('button', { name: 'Hủy' });
    await user.click(cancelButton);
    expect(nameInput).toHaveValue('Nguyễn An');
    expect(saveButton).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Hủy' })).not.toBeInTheDocument();

    const headerHomeLink = () => within(screen.getByRole('banner')).getByRole('link', { name: 'Phim đang chiếu' });

    await user.clear(nameInput);
    await user.type(nameInput, 'Chưa Lưu');
    await user.click(headerHomeLink());

    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('Bỏ thay đổi chưa lưu?')).toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: 'Ở lại tiếp tục sửa' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/account/profile');

    await user.click(headerHomeLink());
    const confirmDialog = within(await screen.findByRole('dialog'));
    await user.click(confirmDialog.getByRole('button', { name: 'Rời đi' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});
