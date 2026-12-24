import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { authStore } from '@/features/auth/auth-store';
import { AdminMoviesPage } from '@/pages/AdminMoviesPage';

const GENRE_1 = {
  id: '44444444-4444-4444-8444-444444444401',
  name: 'Hành động',
  slug: 'hanh-dong',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const MOVIE_1 = {
  id: '55555555-5555-4555-8555-555555555501',
  title: 'Lật Mặt 8: Vòng Tay Nắng',
  slug: 'lat-mat-8-vong-tay-nang',
  description: 'Phim gia đình',
  director: 'Lý Hải',
  castMembers: 'Đoàn Thế Vinh',
  durationMinutes: 135,
  releaseDate: '2026-12-18',
  ageRating: 'T13',
  language: 'Tiếng Việt',
  posterUrl: '/images/posters/lat-mat-8.jpg',
  status: 'now_showing',
  genres: [GENRE_1],
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/admin/movies']}>
          <AdminMoviesPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('AdminMoviesPage (#29)', () => {
  let fetchMock;
  let moviesDb;
  let genresDb;

  beforeEach(() => {
    moviesDb = [MOVIE_1];
    genresDb = [GENRE_1];

    authStore.setSession({
      user: { id: 'admin-1', email: 'admin@cinemavn.vn', fullName: 'Quản trị', role: 'admin', cinemaId: null },
      accessToken: 'admin-jwt-29',
    });

    fetchMock = vi.fn(async (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      const method = (init.method ?? 'GET').toUpperCase();
      const body = init.body ? JSON.parse(init.body) : null;

      if (url.pathname.endsWith('/movies') && method === 'GET') {
        return jsonResponse({
          data: moviesDb,
          meta: { page: 1, pageSize: 10, total: moviesDb.length, totalPages: 1 },
        });
      }

      if (url.pathname.endsWith('/movies') && method === 'POST') {
        const created = {
          id: '55555555-5555-4555-8555-555555555502',
          ...body,
          genres: genresDb.filter((g) => (body.genreIds ?? []).includes(g.id)),
          createdAt: '2026-12-22T10:00:00.000Z',
          updatedAt: '2026-12-22T10:00:00.000Z',
        };
        moviesDb = [created, ...moviesDb];
        return jsonResponse({ data: created }, 201);
      }

      if (url.pathname.includes('/movies/') && method === 'DELETE') {
        return jsonResponse(
          { error: { code: 'CONFLICT', message: 'Không thể xóa phim đang có suất chiếu tham chiếu.' } },
          409,
        );
      }

      if (url.pathname.endsWith('/showtimes') && method === 'GET') {
        return jsonResponse({
          data: [
            { id: 'st-1', movieId: MOVIE_1.id, format: '2D' },
            { id: 'st-2', movieId: MOVIE_1.id, format: 'IMAX' },
          ],
          meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 },
        });
      }

      if (url.pathname.endsWith('/genres') && method === 'GET') {
        return jsonResponse({
          data: genresDb,
          meta: { page: 1, pageSize: 100, total: genresDb.length, totalPages: 1 },
        });
      }

      if (url.pathname.endsWith('/genres') && method === 'POST') {
        const created = {
          id: '44444444-4444-4444-8444-444444444402',
          ...body,
          createdAt: '2026-12-22T10:00:00.000Z',
          updatedAt: '2026-12-22T10:00:00.000Z',
        };
        genresDb = [...genresDb, created];
        return jsonResponse({ data: created }, 201);
      }

      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    authStore.clearSession();
  });

  it('hiển thị danh sách phim, chặn trường rỗng / URL poster không hợp lệ và thêm phim mới', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Lật Mặt 8: Vòng Tay Nắng')).toBeInTheDocument();
    expect(screen.getByText(/Hiển thị/i)).toHaveTextContent('Hiển thị 1 - 1 trên 1 mục');
    expect(screen.getByLabelText('Định dạng')).toBeInTheDocument();
    const initialTable = screen.getByRole('table');
    expect(await within(initialTable).findByText('IMAX')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Thêm phim mới/i }));
    const dialog = await screen.findByRole('dialog');

    // Bỏ trống trường bắt buộc -> báo lỗi ngay
    await user.click(within(dialog).getByRole('button', { name: /Tạo phim mới/i }));
    expect(await within(dialog).findByText('Tên phim không được để trống')).toBeInTheDocument();

    // Nhập URL poster độc hại javascript: -> báo lỗi kiểm chứng URL
    await user.type(within(dialog).getByLabelText(/Tên phim/i), 'Avatar: Lửa Và Tro Tàn');
    await user.type(within(dialog).getByLabelText(/Đường dẫn ảnh Poster/i), 'javascript:alert(1)');
    await user.click(within(dialog).getByRole('button', { name: /Tạo phim mới/i }));
    expect(
      await within(dialog).findByText(/URL poster chỉ chấp nhận http\(s\):\/\/ hợp lệ hoặc đường dẫn bắt đầu bằng \//i),
    ).toBeInTheDocument();

    // Sửa lại URL hợp lệ và tạo phim thành công
    const posterInput = within(dialog).getByLabelText(/Đường dẫn ảnh Poster/i);
    await user.clear(posterInput);
    await user.type(posterInput, '/images/posters/avatar-3.jpg');
    await user.click(within(dialog).getByRole('button', { name: /Tạo phim mới/i }));

    expect(await screen.findByText('Đã thêm phim mới')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(await within(table).findByText('Avatar: Lửa Và Tro Tàn')).toBeInTheDocument();
  });

  it('cho phép mở hộp thoại quản lý Thể loại từ biểu mẫu phim và tạo thể loại mới', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: /Thêm phim mới/i }));
    const movieDialog = await screen.findByRole('dialog');
    await user.click(within(movieDialog).getByRole('button', { name: /Quản lý thể loại/i }));

    const dialogsAfterManager = await screen.findAllByRole('dialog');
    const managerDialog = dialogsAfterManager[dialogsAfterManager.length - 1];
    expect(within(managerDialog).getByText('Hành động')).toBeInTheDocument();

    await user.click(within(managerDialog).getByRole('button', { name: /Thêm thể loại mới/i }));
    const dialogs = await screen.findAllByRole('dialog');
    const formDialog = dialogs[dialogs.length - 1];
    await user.type(within(formDialog).getByLabelText(/Tên thể loại/i), 'Viễn tưởng');
    expect(within(formDialog).getByLabelText(/Đường dẫn tĩnh/i)).toHaveValue('vien-tuong');

    await user.click(within(formDialog).getByRole('button', { name: /Tạo thể loại/i }));
    expect(await screen.findByText('Đã thêm thể loại mới')).toBeInTheDocument();
  });

  it('gửi đúng query param genreSlug và hiển thị lỗi 409 thân thiện khi xóa phim đang được tham chiếu', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Lật Mặt 8: Vòng Tay Nắng')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Thể loại'), 'hanh-dong');
    const movieGetUrls = fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.includes('/movies'));
    expect(movieGetUrls.some((u) => u.includes('genreSlug=hanh-dong'))).toBe(true);

    await user.click(screen.getByRole('button', { name: /Xóa phim Lật Mặt 8/i }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: /Xóa phim/i }));

    expect(await screen.findByText('Xóa phim thất bại')).toBeInTheDocument();
    expect(await screen.findByText('Không thể xóa phim đang có suất chiếu tham chiếu.')).toBeInTheDocument();
  });
});
