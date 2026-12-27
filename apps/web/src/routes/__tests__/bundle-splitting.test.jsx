import { render, screen } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import App from '@/App';
import { createAuthStore } from '@/features/auth/auth-store';
import { createDevSession } from '@/features/auth/dev-sessions';
import { ROLES } from '@/features/auth/roles';
import { MoviePosterCard } from '@/features/catalog/MoviePosterCard';
import { createQueryClient } from '@/lib/query-client';
import { PATHS } from '@/routes/paths';
import { createAppRoutes } from '@/routes/routes';

const SAMPLE_MOVIE = {
  id: 'm-perf-1',
  title: 'DUNE: HÀNH TINH CÁT 2',
  slug: 'dune-hanh-tinh-cat-2',
  posterUrl: 'https://cdn.example.com/posters/dune-2.jpg',
  durationMinutes: 166,
  ageRating: 'T16',
  priceVnd: 95000,
};

describe('Tối ưu tách bundle React.lazy và tải ảnh poster', () => {
  it('tải lười OpsShell qua React.lazy + Suspense khi Admin truy cập khu vực quản trị', async () => {
    const authStore = createAuthStore(createDevSession(ROLES.ADMIN));
    const queryClient = createQueryClient();
    const router = createMemoryRouter(createAppRoutes(authStore), {
      initialEntries: [PATHS.adminDashboard],
    });

    render(<App router={router} authStore={authStore} queryClient={queryClient} defaultTheme="dark" />);

    expect(await screen.findByRole('navigation', { name: 'Điều hướng quản trị' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Thống kê doanh thu và tỉ lệ lấp đầy' })).toBeInTheDocument();
  });

  it('không gắn loading="lazy" cho poster ưu tiên màn hình đầu (LCP) và bật fetchPriority="high"', () => {
    render(
      <MemoryRouter>
        <MoviePosterCard movie={SAMPLE_MOVIE} priority />
      </MemoryRouter>,
    );

    const img = screen.getByRole('img', { name: 'Poster phim DUNE: HÀNH TINH CÁT 2' });
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img).toHaveAttribute('fetchpriority', 'high');
    expect(img).toHaveAttribute('width', '400');
    expect(img).toHaveAttribute('height', '600');
  });

  it('gắn loading="lazy" và kích thước cố định cho poster nằm dưới màn hình đầu', () => {
    render(
      <MemoryRouter>
        <MoviePosterCard movie={SAMPLE_MOVIE} priority={false} />
      </MemoryRouter>,
    );

    const img = screen.getByRole('img', { name: 'Poster phim DUNE: HÀNH TINH CÁT 2' });
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).not.toHaveAttribute('fetchpriority');
    expect(img).toHaveAttribute('width', '400');
    expect(img).toHaveAttribute('height', '600');
  });
});
