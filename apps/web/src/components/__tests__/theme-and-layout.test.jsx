import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '@/App';
import { THEME_STORAGE_KEY, ThemeProvider } from '@/contexts/ThemeContext';

describe('Theme system and responsive layouts', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('toggles Light and Dark Mode and persists preference to localStorage', async () => {
    const user = userEvent.setup();

    render(
      <ThemeProvider defaultTheme="light">
        <App />
      </ThemeProvider>,
    );

    const toggleButton = screen.getByRole('button', { name: 'Chuyển sang chế độ tối' });
    expect(toggleButton).toHaveAttribute('aria-pressed', 'false');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    await user.click(toggleButton);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(screen.getByRole('button', { name: 'Chuyển sang chế độ sáng' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('restores saved Dark Mode from localStorage on initial render', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');

    render(
      <ThemeProvider>
        <App />
      </ThemeProvider>,
    );

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(screen.getByRole('button', { name: 'Chuyển sang chế độ sáng' })).toBeInTheDocument();
  });

  it('renders CustomerLayout with Vietnam Intl values and switches to AdminLayout', async () => {
    const user = userEvent.setup();

    render(
      <ThemeProvider defaultTheme="light">
        <App />
      </ThemeProvider>,
    );

    expect(screen.getAllByText(/95\.000 ₫/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('20/12/2026')).toBeInTheDocument();
    expect(screen.getByText('19:30')).toBeInTheDocument();

    const adminButton = screen.getByRole('button', { name: /Quản trị/i });
    await user.click(adminButton);

    expect(screen.getByRole('heading', { name: 'Bảng điều khiển' })).toBeInTheDocument();
    expect(screen.getByText('541.700.000 ₫')).toBeInTheDocument();

    const backButton = screen.getByRole('button', { name: /Về trang Khách hàng/i });
    await user.click(backButton);

    expect(screen.getByRole('heading', { name: 'PHIM ĐANG CHIẾU' })).toBeInTheDocument();
  });
});
