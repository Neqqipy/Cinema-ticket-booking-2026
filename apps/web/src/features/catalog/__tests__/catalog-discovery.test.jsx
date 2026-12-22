import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getShowtimeDateRangeUtc, matchesTimeSlotVn, parseDiscoveryFilters } from '@/features/catalog/movie-filters';
import { MovieAutocompleteSearch } from '@/features/catalog/MovieAutocompleteSearch';
import { MoviePosterCard } from '@/features/catalog/MoviePosterCard';
import { ShowtimesDiscoveryPage } from '@/pages/ShowtimesDiscoveryPage';

const CINEMA_1 = {
  id: '11111111-1111-4111-8111-111111111101',
  name: 'CineVN Landmark 81',
  city: 'TP. Hồ Chí Minh',
  isActive: true,
};

const GENRE_1 = {
  id: '44444444-4444-4444-8444-444444444401',
  name: 'Hành động',
  slug: 'hanh-dong',
};

const MOVIE_NOW_1 = {
  id: '55555555-5555-4555-8555-555555555501',
  title: 'Đất Rừng Phương Nam',
  slug: 'dat-rung-phuong-nam',
  durationMinutes: 110,
  ageRating: 'K',
  language: 'Tiếng Việt',
  posterUrl: '/images/posters/dat-rung.jpg',
  status: 'now_showing',
  genres: [GENRE_1],
};

const MOVIE_NOW_2 = {
  id: '55555555-5555-4555-8555-555555555502',
  title: 'Dune: Hành Tinh Cát 2',
  slug: 'dune-2',
  durationMinutes: 166,
  ageRating: 'T16',
  language: 'Tiếng Anh',
  posterUrl: '/images/posters/dune-2.jpg',
  status: 'now_showing',
  genres: [GENRE_1],
};

const MOVIE_SOON_1 = {
  id: '55555555-5555-4555-8555-555555555503',
  title: 'Avatar 3',
  slug: 'avatar-3',
  durationMinutes: 180,
  ageRating: 'T13',
  language: 'Tiếng Anh',
  posterUrl: '/images/posters/avatar-3.jpg',
  status: 'coming_soon',
  genres: [GENRE_1],
};

// 19:30 UTC+7 = 12:30Z (evening), 09:00 UTC+7 = 02:00Z (morning)
const SHOWTIME_EVENING_IMAX = {
  id: '66666666-6666-4666-8666-666666666601',
  movieId: MOVIE_NOW_2.id,
  auditoriumId: '22222222-2222-4222-8222-222222222201',
  cinemaId: CINEMA_1.id,
  startsAt: '2026-12-22T12:30:00.000Z',
  endsAt: '2026-12-22T15:30:00.000Z',
  format: 'IMAX',
  status: 'on_sale',
};

const SHOWTIME_MORNING_2D = {
  id: '66666666-6666-4666-8666-666666666602',
  movieId: MOVIE_NOW_1.id,
  auditoriumId: '22222222-2222-4222-8222-222222222202',
  cinemaId: CINEMA_1.id,
  startsAt: '2026-12-22T02:00:00.000Z',
  endsAt: '2026-12-22T04:05:00.000Z',
  format: '2D',
  status: 'on_sale',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

describe('Catalog discovery, autocomplete & CLS-safe posters (#27)', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn(async (input) => {
      const url = new URL(typeof input === 'string' ? input : input.url);

      if (url.pathname.endsWith('/movies/autocomplete')) {
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        const items = [MOVIE_NOW_1, MOVIE_NOW_2, MOVIE_SOON_1].filter((m) => m.title.toLowerCase().includes(q));
        return jsonResponse({ data: items });
      }

      if (url.pathname.endsWith('/movies/search')) {
        const status = url.searchParams.get('status') ?? 'now_showing';
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        const pool = status === 'coming_soon' ? [MOVIE_SOON_1] : [MOVIE_NOW_1, MOVIE_NOW_2];
        const items = pool.filter((m) => !q || m.title.toLowerCase().includes(q));
        return jsonResponse({
          data: items,
          meta: { page: 1, pageSize: 24, total: items.length, totalPages: 1, timezone: 'Asia/Ho_Chi_Minh' },
        });
      }

      if (url.pathname.endsWith('/cinemas')) {
        return jsonResponse({ data: [CINEMA_1], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } });
      }

      if (url.pathname.endsWith('/genres')) {
        return jsonResponse({ data: [GENRE_1], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } });
      }

      if (url.pathname.endsWith('/showtimes')) {
        const format = url.searchParams.get('format');
        const all = [SHOWTIME_EVENING_IMAX, SHOWTIME_MORNING_2D];
        const items = format ? all.filter((s) => s.format === format) : all;
        return jsonResponse({ data: items, meta: { page: 1, pageSize: 100, total: items.length, totalPages: 1 } });
      }

      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('phân tích bộ lọc đa tiêu chí và chuyển đổi khung giờ Asia/Ho_Chi_Minh sang UTC chính xác', () => {
    const parsed = parseDiscoveryFilters(
      new URLSearchParams(
        `q=Dune&cinemaId=${CINEMA_1.id}&date=2026-12-22&format=imax&timeSlot=evening&genre=hanh-dong&status=coming_soon`,
      ),
    );
    expect(parsed).toEqual({
      q: 'Dune',
      cinemaId: CINEMA_1.id,
      date: '2026-12-22',
      format: 'IMAX',
      timeSlot: 'evening',
      genre: 'hanh-dong',
      status: 'coming_soon',
    });

    expect(parseDiscoveryFilters(new URLSearchParams('cinemaId=bad&date=99-99&format=4DX&timeSlot=bad'))).toEqual({
      q: '',
      cinemaId: '',
      date: '',
      format: 'all',
      timeSlot: 'all',
      genre: '',
      status: 'now_showing',
    });

    const range = getShowtimeDateRangeUtc('2026-12-22', 'evening');
    expect(range).toEqual({
      from: '2026-12-22T10:00:00.000Z',
      to: '2026-12-22T13:59:59.000Z',
    });

    expect(matchesTimeSlotVn('2026-12-22T12:30:00.000Z', 'evening')).toBe(true);
    expect(matchesTimeSlotVn('2026-12-22T02:00:00.000Z', 'morning')).toBe(true);
    expect(matchesTimeSlotVn('2026-12-22T02:00:00.000Z', 'evening')).toBe(false);
  });

  it('MovieAutocompleteSearch hiển thị gợi ý sau debounce và hỗ trợ chọn bằng bàn phím', async () => {
    const user = userEvent.setup();
    const onSelectMovie = vi.fn();

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MovieAutocompleteSearch debounceMs={10} onSelectMovie={onSelectMovie} />
      </QueryClientProvider>,
    );

    const input = screen.getByRole('combobox');
    await user.type(input, 'Dune');

    const option = await screen.findByRole('option', { name: /Dune: Hành Tinh Cát 2/i });
    expect(option).toBeInTheDocument();

    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelectMovie).toHaveBeenCalledWith(expect.objectContaining({ id: MOVIE_NOW_2.id }));
  });

  it('MoviePosterCard gắn kích thước cố định, alt đầy đủ và loading="lazy" cho ảnh ngoài màn hình đầu', () => {
    const { rerender } = render(
      <MemoryRouter>
        <MoviePosterCard movie={MOVIE_NOW_1} priority={false} />
      </MemoryRouter>,
    );

    const lazyImg = screen.getByAltText('Poster phim Đất Rừng Phương Nam');
    expect(lazyImg).toHaveAttribute('loading', 'lazy');
    expect(lazyImg).toHaveAttribute('width', '400');
    expect(lazyImg).toHaveAttribute('height', '600');

    rerender(
      <MemoryRouter>
        <MoviePosterCard movie={MOVIE_NOW_2} priority />
      </MemoryRouter>,
    );
    expect(screen.getByAltText('Poster phim Dune: Hành Tinh Cát 2')).toHaveAttribute('loading', 'eager');
  });

  it('ShowtimesDiscoveryPage cập nhật đúng suất chiếu theo bộ lọc và cache TanStack Query không gọi trùng khi chuyển tab', async () => {
    const user = userEvent.setup();

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/showtimes']}>
          <ShowtimesDiscoveryPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect((await screen.findAllByText('Dune: Hành Tinh Cát 2')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Đất Rừng Phương Nam').length).toBeGreaterThanOrEqual(1);

    // Lọc định dạng IMAX -> chỉ còn Dune 2 có suất IMAX
    await user.selectOptions(screen.getByLabelText('Định dạng chiếu'), 'IMAX');
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Đất Rừng Phương Nam' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: 'Dune: Hành Tinh Cát 2' })).toBeInTheDocument();

    // Đặt lại bộ lọc để kiểm chứng cache khi chuyển tab Đang chiếu <-> Sắp chiếu
    await user.click(screen.getByRole('button', { name: /Đặt lại bộ lọc/i }));
    expect(await screen.findByRole('heading', { name: 'Đất Rừng Phương Nam' })).toBeInTheDocument();

    const countNowShowingCalls = () =>
      fetchMock.mock.calls.filter(
        ([url]) =>
          String(url).includes('/movies/search') &&
          String(url).includes('status=now_showing') &&
          !String(url).includes('format='),
      ).length;

    const beforeSwitch = countNowShowingCalls();

    await user.click(screen.getByRole('tab', { name: 'Phim sắp chiếu' }));
    expect(await screen.findByRole('heading', { name: 'Avatar 3' })).toBeInTheDocument();
    // Khi chuyển sang Phim sắp chiếu, không hiển thị suất chiếu của phim đang chiếu
    expect(screen.queryByText(/Suất chiếu đang mở bán/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Phim đang chiếu' }));
    expect(await screen.findByRole('heading', { name: 'Đất Rừng Phương Nam' })).toBeInTheDocument();

    // Không gọi lại API status=now_showing vì TanStack Query đã cache
    expect(countNowShowingCalls()).toBe(beforeSwitch);
  });
});
