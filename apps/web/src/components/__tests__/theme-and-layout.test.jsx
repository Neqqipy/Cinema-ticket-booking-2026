import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { CustomerLayout } from '@/components/layout/CustomerLayout';
import { THEME_STORAGE_KEY, ThemeProvider } from '@/contexts/ThemeContext';
import { createAuthStore } from '@/features/auth/auth-store';
import { createDevSession } from '@/features/auth/dev-sessions';
import { ROLES } from '@/features/auth/roles';
import { createQueryClient } from '@/lib/query-client';
import { createAppRoutes } from '@/routes/routes';

function renderApp({ initialEntries = ['/'], session = null, defaultTheme } = {}) {
  const authStore = createAuthStore(session);
  const queryClient = createQueryClient();
  const router = createMemoryRouter(createAppRoutes(authStore), { initialEntries });

  return render(<App router={router} authStore={authStore} queryClient={queryClient} defaultTheme={defaultTheme} />);
}

describe('Theme system and responsive layouts', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('does not write localStorage on initial render and persists only on explicit toggle', async () => {
    const user = userEvent.setup();

    renderApp({ defaultTheme: 'light' });

    const toggleButton = await screen.findByRole('button', { name: 'Chuyển sang chế độ tối' });
    expect(toggleButton).toHaveAttribute('aria-pressed', 'false');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();

    await user.click(toggleButton);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(screen.getByRole('button', { name: 'Chuyển sang chế độ sáng' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('restores saved Dark Mode from localStorage on initial render', async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    renderApp();

    expect(await screen.findByRole('button', { name: 'Chuyển sang chế độ sáng' })).toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('renders CustomerLayout with Vietnam Intl values and navigates to AdminLayout for admin role', async () => {
    const user = userEvent.setup();

    renderApp({ session: createDevSession(ROLES.ADMIN), defaultTheme: 'light' });

    expect(await screen.findByRole('heading', { name: 'PHIM ĐANG CHIẾU' })).toBeInTheDocument();
    expect(screen.getAllByText(/95\.000 ₫/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('20/12/2026')).toBeInTheDocument();
    expect(screen.getByText('19:30')).toBeInTheDocument();
    expect(screen.getByText('9,2')).toBeInTheDocument();

    const adminLink = screen.getByRole('link', { name: 'Quản trị' });
    await user.click(adminLink);

    expect(await screen.findByRole('heading', { name: 'Thống kê doanh thu và tỉ lệ lấp đầy' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Bộ lọc thống kê' })).toBeInTheDocument();

    const backLink = screen.getByRole('link', { name: /Về trang Khách hàng/i });
    await user.click(backLink);

    expect(await screen.findByRole('heading', { name: 'PHIM ĐANG CHIẾU' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('renders CustomerLayout safely when navItems is empty', () => {
    render(
      <MemoryRouter>
        <ThemeProvider defaultTheme="light">
          <CustomerLayout navItems={[]}>
            <p>Nội dung trống</p>
          </CustomerLayout>
        </ThemeProvider>
      </MemoryRouter>,
    );

    const logoLinks = screen.getAllByRole('link', { name: /CineVN/i });
    expect(logoLinks).toHaveLength(2);
    logoLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', '/');
    });
    expect(screen.getByText('Nội dung trống')).toBeInTheDocument();
  });

  it('keeps local IME composition state in HeaderSearchInput and skips unchanged compositionEnd', () => {
    const onSearchChange = vi.fn();

    const { rerender } = render(
      <MemoryRouter>
        <ThemeProvider defaultTheme="light">
          <CustomerLayout navItems={[]} searchQuery="" onSearchChange={onSearchChange}>
            <p>Nội dung</p>
          </CustomerLayout>
        </ThemeProvider>
      </MemoryRouter>,
    );

    const searchInput = screen.getByRole('searchbox', { name: 'Tìm tên phim' });

    // 1. Trong lúc IME đang ghép dấu: cập nhật input cục bộ nhưng không gọi onSearchChange
    fireEvent.compositionStart(searchInput);
    fireEvent.change(searchInput, { target: { value: 'o' } });
    expect(searchInput).toHaveValue('o');
    expect(onSearchChange).not.toHaveBeenCalled();

    // 2. Props searchQuery đổi từ bên ngoài khi đang compose không được ghi đè draftValue
    rerender(
      <MemoryRouter>
        <ThemeProvider defaultTheme="light">
          <CustomerLayout navItems={[]} searchQuery="external" onSearchChange={onSearchChange}>
            <p>Nội dung</p>
          </CustomerLayout>
        </ThemeProvider>
      </MemoryRouter>,
    );
    expect(searchInput).toHaveValue('o');

    // 3. Kết thúc ghép dấu -> gọi onSearchChange đúng 1 lần với chuỗi cuối
    fireEvent.change(searchInput, { target: { value: 'ô' } });
    fireEvent.compositionEnd(searchInput, { target: { value: 'ô' } });
    expect(onSearchChange).toHaveBeenCalledTimes(1);
    expect(onSearchChange).toHaveBeenLastCalledWith('ô');

    // 4. Hủy composition với giá trị không đổi so với searchQuery -> không gọi onSearchChange
    rerender(
      <MemoryRouter>
        <ThemeProvider defaultTheme="light">
          <CustomerLayout navItems={[]} searchQuery="" onSearchChange={onSearchChange}>
            <p>Nội dung</p>
          </CustomerLayout>
        </ThemeProvider>
      </MemoryRouter>,
    );
    onSearchChange.mockClear();
    fireEvent.compositionStart(searchInput);
    fireEvent.compositionEnd(searchInput, { target: { value: '' } });
    expect(onSearchChange).not.toHaveBeenCalled();
  });
});
