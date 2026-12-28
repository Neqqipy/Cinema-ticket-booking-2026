import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getShowtimeDateRangeUtc,
  isValidCalendarDate,
  matchesTimeSlotVn,
  movieFiltersLoader,
  parseDiscoveryFilters,
} from '@/features/catalog/movie-filters';
import { MovieAutocompleteSearch } from '@/features/catalog/MovieAutocompleteSearch';
import { MoviePosterCard } from '@/features/catalog/MoviePosterCard';
import { HomePage } from '@/pages/HomePage';
import { MovieDetailPage } from '@/pages/MovieDetailPage';
import { ShowtimesDiscoveryPage } from '@/pages/ShowtimesDiscoveryPage';

const CINEMA_1 = {
  id: '11111111-1111-4111-8111-111111111101',
  name: 'CineVN Landmark 81',
  city: 'TP. Hồ Chí Minh',
  isActive: true,
};

const CINEMA_2 = {
  id: '11111111-1111-4111-8111-111111111102',
  name: 'CineVN Bà Triệu',
  city: 'Hà Nội',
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

// 19:30 UTC+7 = 12:30Z (evening), 09:00 UTC+7 = 02:00Z (morning) ở ngày tương lai để không bị lọc quá khứ
const FUTURE_DATE = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const SHOWTIME_EVENING_IMAX = {
  id: '66666666-6666-4666-8666-666666666601',
  movieId: MOVIE_NOW_2.id,
  auditoriumId: '22222222-2222-4222-8222-222222222201',
  cinemaId: CINEMA_1.id,
  startsAt: `${FUTURE_DATE}T12:30:00.000Z`,
  endsAt: `${FUTURE_DATE}T15:30:00.000Z`,
  format: 'IMAX',
  status: 'on_sale',
};

const SHOWTIME_MORNING_2D = {
  id: '66666666-6666-4666-8666-666666666602',
  movieId: MOVIE_NOW_1.id,
  auditoriumId: '22222222-2222-4222-8222-222222222202',
  cinemaId: CINEMA_1.id,
  startsAt: `${FUTURE_DATE}T02:00:00.000Z`,
  endsAt: `${FUTURE_DATE}T04:05:00.000Z`,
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
  let failAutocomplete;
  let failShowtimes;

  beforeEach(() => {
    failAutocomplete = false;
    failShowtimes = false;

    fetchMock = vi.fn(async (input) => {
      const url = new URL(typeof input === 'string' ? input : input.url);

      if (url.pathname.endsWith('/movies/autocomplete')) {
        if (failAutocomplete) {
          return jsonResponse({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Lỗi máy chủ gợi ý' } }, 503);
        }
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        const items = [MOVIE_NOW_1, MOVIE_NOW_2, MOVIE_SOON_1]
          .filter((m) => m.title.toLowerCase().includes(q))
          .map(({ id, title, slug, posterUrl, ageRating, status, durationMinutes }) => ({
            id,
            title,
            slug,
            posterUrl,
            ageRating,
            status,
            durationMinutes,
          }));
        return jsonResponse({ data: items });
      }

      if (url.pathname.endsWith('/movies/search')) {
        const status = url.searchParams.get('status') ?? 'now_showing';
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        const genreId = url.searchParams.get('genreId');
        const pool = status === 'coming_soon' ? [MOVIE_SOON_1] : [MOVIE_NOW_1, MOVIE_NOW_2];
        const items = pool.filter((m) => {
          const matchesQ = !q || m.title.toLowerCase().includes(q);
          const matchesGenre = !genreId || m.genres.some((g) => g.id === genreId);
          return matchesQ && matchesGenre;
        });
        return jsonResponse({
          data: items,
          meta: { page: 1, pageSize: 24, total: items.length, totalPages: 1, timezone: 'Asia/Ho_Chi_Minh' },
        });
      }

      if (url.pathname.endsWith('/movies/dune-2')) {
        return jsonResponse({
          data: {
            ...MOVIE_NOW_2,
            director: 'Denis Villeneuve',
            description: 'Hành trình trở lại hành tinh cát Arrakis.',
            trailerUrl: 'https://www.youtube.com/watch?v=example',
          },
        });
      }

      if (url.pathname.endsWith('/cinemas')) {
        return jsonResponse({ data: [CINEMA_1, CINEMA_2], meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 } });
      }

      if (url.pathname.endsWith('/genres')) {
        return jsonResponse({ data: [GENRE_1], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } });
      }

      if (url.pathname.endsWith('/showtimes')) {
        if (failShowtimes) {
          return jsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'Lỗi tải suất chiếu' } }, 500);
        }
        const format = url.searchParams.get('format');
        const cinemaId = url.searchParams.get('cinemaId');
        const all = [SHOWTIME_EVENING_IMAX, SHOWTIME_MORNING_2D];
        const items = all.filter((s) => {
          if (format && s.format !== format) return false;
          if (cinemaId && s.cinemaId !== cinemaId) return false;
          return true;
        });
        return jsonResponse({ data: items, meta: { page: 1, pageSize: 100, total: items.length, totalPages: 1 } });
      }

      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('phân tích bộ lọc đa tiêu chí, chặn ngày lịch không tồn tại và chuyển đổi khung giờ UTC chính xác', () => {
    const parsed = parseDiscoveryFilters(
      new URLSearchParams(
        `q=Dune&cinemaId=${CINEMA_1.id}&date=2026-12-22&format=imax&timeSlot=evening&genreId=${GENRE_1.id}&status=coming_soon`,
      ),
    );
    expect(parsed).toEqual({
      q: 'Dune',
      cinemaId: CINEMA_1.id,
      date: '2026-12-22',
      format: 'IMAX',
      timeSlot: 'evening',
      genreId: GENRE_1.id,
      status: 'coming_soon',
    });

    expect(
      parseDiscoveryFilters(new URLSearchParams('cinemaId=bad&date=2026-02-31&format=4DX&timeSlot=bad&genreId=slug')),
    ).toEqual({
      q: '',
      cinemaId: '',
      date: '',
      format: 'all',
      timeSlot: 'all',
      genreId: '',
      status: 'now_showing',
    });

    expect(isValidCalendarDate('2026-02-31')).toBe(false);
    expect(isValidCalendarDate('2026-12-22')).toBe(true);

    const range = getShowtimeDateRangeUtc('2026-12-22', 'evening');
    expect(range).toEqual({
      from: '2026-12-22T10:00:00.000Z',
      to: '2026-12-22T13:59:59.999Z',
    });
    expect(getShowtimeDateRangeUtc('2026-02-31', 'evening')).toEqual({ from: undefined, to: undefined });

    expect(matchesTimeSlotVn('2026-12-22T12:30:00.000Z', 'evening')).toBe(true);
    expect(matchesTimeSlotVn('2026-12-22T02:00:00.000Z', 'morning')).toBe(true);
    expect(matchesTimeSlotVn('2026-12-22T02:00:00.000Z', 'evening')).toBe(false);
  });

  it('MovieAutocompleteSearch hiển thị durationMinutes theo DTO, không dùng type=search, chọn bàn phím và xử lý lỗi', async () => {
    const user = userEvent.setup();
    const onSelectMovie = vi.fn();

    render(
      <MemoryRouter>
        <QueryClientProvider client={createTestQueryClient()}>
          <MovieAutocompleteSearch debounceMs={10} onSelectMovie={onSelectMovie} />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const input = screen.getByRole('combobox');
    expect(input).toHaveAttribute('type', 'text');

    await user.type(input, 'Dune');

    const option = await screen.findByRole('option', { name: /Dune: Hành Tinh Cát 2/i });
    expect(option).toHaveTextContent('166 phút');

    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelectMovie).toHaveBeenCalledWith(expect.objectContaining({ id: MOVIE_NOW_2.id }));

    // Kiểm tra trạng thái lỗi mạng của autocomplete
    failAutocomplete = true;
    await user.clear(input);
    await user.type(input, 'Avatar');
    expect(await screen.findByText(/Không thể tải gợi ý lúc này/i)).toBeInTheDocument();
  });

  it('MovieAutocompleteSearch giới hạn chiều cao có thanh cuộn (max-h-80 overflow-y-auto), đặt z-30 và cuộn mục đang chọn bằng bàn phím', async () => {
    const user = userEvent.setup();
    const scrollIntoViewMock = vi.fn();
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    try {
      render(
        <MemoryRouter>
          <QueryClientProvider client={createTestQueryClient()}>
            <MovieAutocompleteSearch debounceMs={10} />
          </QueryClientProvider>
        </MemoryRouter>,
      );

      const input = screen.getByRole('combobox');
      await user.type(input, 'a');

      const listbox = await screen.findByRole('listbox', { name: 'Gợi ý phim và cụm rạp' });
      expect(listbox).toHaveClass('max-h-80', 'overflow-y-auto');
      expect(listbox.parentElement).toHaveClass('z-30');
      await screen.findByText('Đất Rừng Phương Nam');

      const options = screen.getAllByRole('option');
      expect(options.length).toBeGreaterThanOrEqual(2);

      await user.keyboard('{ArrowDown}');
      expect(input).toHaveAttribute('aria-activedescendant', options[0].id);

      await user.keyboard('{ArrowDown}');
      expect(input).toHaveAttribute('aria-activedescendant', options[1].id);
      expect(scrollIntoViewMock).toHaveBeenCalledWith({ block: 'nearest' });
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    }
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
        <MoviePosterCard movie={MOVIE_NOW_2} priority showtimes={[SHOWTIME_EVENING_IMAX]} />
      </MemoryRouter>,
    );
    expect(screen.getByAltText('Poster phim Dune: Hành Tinh Cát 2')).toHaveAttribute('loading', 'eager');
    expect(screen.getByText('IMAX')).toHaveClass('text-white');
  });

  it('ShowtimesDiscoveryPage gửi đúng query params (genreId, cinemaId, format, from, to) và cache khi chuyển tab', async () => {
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

    // Lọc Thể loại (genreId UUID), Cụm rạp (cinemaId UUID), Định dạng IMAX
    await user.selectOptions(screen.getByLabelText('Thể loại'), GENRE_1.id);
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), CINEMA_1.id);
    await user.selectOptions(screen.getByLabelText('Định dạng chiếu'), 'IMAX');

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Đất Rừng Phương Nam' })).not.toBeInTheDocument();
    });
    expect(screen.getAllByRole('heading', { name: 'Dune: Hành Tinh Cát 2' }).length).toBeGreaterThanOrEqual(1);

    const calledUrls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(calledUrls.some((u) => u.includes('/movies/search') && u.includes(`genreId=${GENRE_1.id}`))).toBe(true);
    expect(
      calledUrls.some(
        (u) => u.includes('/showtimes') && u.includes(`cinemaId=${CINEMA_1.id}`) && u.includes('format=IMAX'),
      ),
    ).toBe(true);

    // Đặt lại bộ lọc để kiểm chứng cache khi chuyển tab Đang chiếu <-> Sắp chiếu
    await user.click(screen.getByRole('button', { name: /Đặt lại bộ lọc/i }));
    expect((await screen.findAllByRole('heading', { name: 'Đất Rừng Phương Nam' })).length).toBeGreaterThanOrEqual(1);

    const countNowShowingCalls = () =>
      fetchMock.mock.calls.filter(
        ([url]) =>
          String(url).includes('/movies/search') &&
          String(url).includes('status=now_showing') &&
          !String(url).includes('format=') &&
          !String(url).includes('genreId='),
      ).length;

    const beforeSwitch = countNowShowingCalls();

    await user.click(screen.getByRole('tab', { name: 'Phim sắp chiếu' }));
    expect((await screen.findAllByRole('heading', { name: 'Avatar 3' })).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Suất chiếu đang mở bán/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Phim đang chiếu' }));
    expect((await screen.findAllByRole('heading', { name: 'Đất Rừng Phương Nam' })).length).toBeGreaterThanOrEqual(1);

    expect(countNowShowingCalls()).toBe(beforeSwitch);
  });

  it('ShowtimesDiscoveryPage hiển thị thông báo lỗi rõ khi API suất chiếu gặp sự cố', async () => {
    failShowtimes = true;

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/showtimes']}>
          <ShowtimesDiscoveryPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Không thể tải danh sách suất chiếu')).toBeInTheDocument();
  });

  it('HomePage hỗ trợ lọc 3D, truyền showtimes vào poster card và giữ tên phim ở Hero khi đổi sang Phim sắp chiếu', async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        { path: '/', loader: movieFiltersLoader, element: <HomePage /> },
        { path: '/showtimes', element: <ShowtimesDiscoveryPage /> },
      ],
      { initialEntries: ['/'] },
    );

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('button', { name: '3D' })).toBeInTheDocument();
    expect((await screen.findAllByText('Dune: Hành Tinh Cát 2')).length).toBeGreaterThanOrEqual(2);

    // Chuyển sang Phim sắp chiếu: phim sắp chiếu hiện ra nhưng tên phim trong Hero vẫn giữ nguyên (không rơi về "Suất chiếu IMAX")
    await user.click(screen.getByRole('tab', { name: 'Phim sắp chiếu' }));
    expect((await screen.findAllByRole('heading', { name: 'Avatar 3' })).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Dune: Hành Tinh Cát 2')).toBeInTheDocument();
    expect(screen.queryByText('Suất chiếu IMAX')).not.toBeInTheDocument();
  });

  it('MovieDetailPage (/movies/:slug) hiển thị thông tin chi tiết phim, nút Xem Trailer hợp lệ và danh sách suất chiếu', async () => {
    const router = createMemoryRouter([{ path: '/movies/:slug', element: <MovieDetailPage /> }], {
      initialEntries: ['/movies/dune-2'],
    });

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: /Dune: Hành Tinh Cát 2/i })).toBeInTheDocument();
    expect(screen.getByText('Denis Villeneuve')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Xem Trailer/i })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=example',
    );
    expect((await screen.findAllByText(/CineVN Landmark 81/i)).length).toBeGreaterThanOrEqual(1);
  });

  it('MovieDetailPage giữ lại thanh bộ lọc và nút Xóa bộ lọc khi tổ hợp lọc trả về rỗng', async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter([{ path: '/movies/:slug', element: <MovieDetailPage /> }], {
      initialEntries: ['/movies/dune-2'],
    });

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: /Dune: Hành Tinh Cát 2/i })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /19:30/i })).toBeInTheDocument();

    // Chọn rạp không có suất chiếu của phim này -> API trả về rỗng
    const cinemaSelect = screen.getByLabelText('Lọc theo cụm rạp');
    await user.selectOptions(cinemaSelect, CINEMA_2.id);

    expect(await screen.findByText('Không có suất chiếu khớp bộ lọc')).toBeInTheDocument();
    expect(screen.queryByText('Chưa có suất chiếu đang mở bán cho phim này')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Lọc theo cụm rạp')).toBeInTheDocument();
    expect(screen.getByLabelText('Lọc theo định dạng chiếu')).toBeInTheDocument();

    // Bấm "Xóa bộ lọc" -> suất chiếu hiện lại
    const clearButtons = screen.getAllByRole('button', { name: 'Xóa bộ lọc' });
    await user.click(clearButtons[0]);

    expect(await screen.findByRole('link', { name: /19:30/i })).toBeInTheDocument();
  });

  it('ShowtimesDiscoveryPage chuyển đổi và di chuyển focus giữa các tab trạng thái bằng phím mũi tên nhiều lần', async () => {
    const user = userEvent.setup();

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/showtimes']}>
          <ShowtimesDiscoveryPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const nowShowingTab = await screen.findByRole('tab', { name: 'Phim đang chiếu' });
    const comingSoonTab = screen.getByRole('tab', { name: 'Phim sắp chiếu' });

    nowShowingTab.focus();
    expect(nowShowingTab).toHaveFocus();
    expect(nowShowingTab).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowRight}');
    expect(comingSoonTab).toHaveFocus();
    expect(comingSoonTab).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowRight}');
    expect(nowShowingTab).toHaveFocus();
    expect(nowShowingTab).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowLeft}');
    expect(comingSoonTab).toHaveFocus();
    expect(comingSoonTab).toHaveAttribute('aria-selected', 'true');
  });
});
