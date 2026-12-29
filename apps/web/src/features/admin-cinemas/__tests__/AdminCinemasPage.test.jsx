import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { authStore } from '@/features/auth/auth-store';
import { AdminCinemasPage } from '@/pages/AdminCinemasPage';

const CINEMA_1 = {
  id: '11111111-1111-4111-8111-111111111101',
  name: 'CineVN Landmark 81',
  slug: 'cinevn-landmark-81',
  address: '720A Điện Biên Phủ, Bình Thạnh, TP. Hồ Chí Minh',
  city: 'TP. Hồ Chí Minh',
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const AUDITORIUM_1 = {
  id: '22222222-2222-4222-8222-222222222201',
  cinemaId: CINEMA_1.id,
  name: 'Phòng 1 - IMAX',
  format: 'IMAX',
  rowCount: 2,
  colCount: 2,
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const AUDITORIUM_2 = {
  id: '22222222-2222-4222-8222-222222222209',
  cinemaId: CINEMA_1.id,
  name: 'Phòng 2 - 2D',
  format: '2D',
  rowCount: 2,
  colCount: 2,
  isActive: true,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const INITIAL_SEATS = [
  {
    id: '33333333-3333-4333-8333-333333333301',
    auditoriumId: AUDITORIUM_1.id,
    rowLabel: 'A',
    seatNumber: 1,
    seatType: 'standard',
    coupleGroup: null,
    isActive: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333302',
    auditoriumId: AUDITORIUM_1.id,
    rowLabel: 'A',
    seatNumber: 2,
    seatType: 'standard',
    coupleGroup: null,
    isActive: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333303',
    auditoriumId: AUDITORIUM_1.id,
    rowLabel: 'B',
    seatNumber: 1,
    seatType: 'standard',
    coupleGroup: null,
    isActive: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333304',
    auditoriumId: AUDITORIUM_1.id,
    rowLabel: 'B',
    seatNumber: 2,
    seatType: 'standard',
    coupleGroup: null,
    isActive: true,
  },
];

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/admin/cinemas']}>
          <AdminCinemasPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('AdminCinemasPage', () => {
  let fetchMock;
  let cinemasDb;
  let auditoriumsDb;
  let seatsDb;

  beforeEach(() => {
    cinemasDb = [CINEMA_1];
    auditoriumsDb = [AUDITORIUM_1, AUDITORIUM_2];
    seatsDb = [...INITIAL_SEATS];

    authStore.setSession({
      user: { id: 'admin-1', email: 'admin@cinemavn.vn', fullName: 'Quản trị', role: 'admin', cinemaId: null },
      accessToken: 'test-admin-jwt',
    });

    fetchMock = vi.fn(async (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      const method = (init.method ?? 'GET').toUpperCase();
      const body = init.body ? JSON.parse(init.body) : null;

      if (url.pathname.endsWith('/cinemas') && method === 'GET') {
        const city = url.searchParams.get('city');
        const filtered = city ? cinemasDb.filter((c) => c.city === city) : cinemasDb;
        return jsonResponse({
          data: filtered,
          meta: { page: 1, pageSize: 10, total: filtered.length, totalPages: filtered.length > 0 ? 1 : 0 },
        });
      }

      if (url.pathname.endsWith('/cinemas') && method === 'POST') {
        const created = {
          id: '11111111-1111-4111-8111-111111111102',
          ...body,
          createdAt: '2026-12-22T10:00:00.000Z',
          updatedAt: '2026-12-22T10:00:00.000Z',
        };
        cinemasDb = [created, ...cinemasDb];
        return jsonResponse({ data: created }, 201);
      }

      if (url.pathname.includes('/cinemas/') && method === 'DELETE') {
        const id = url.pathname.split('/').pop();
        cinemasDb = cinemasDb.filter((c) => c.id !== id);
        return new Response(null, { status: 204 });
      }

      if (url.pathname.endsWith('/auditoriums') && method === 'GET') {
        const cinemaId = url.searchParams.get('cinemaId');
        const list = cinemaId ? auditoriumsDb.filter((a) => a.cinemaId === cinemaId) : auditoriumsDb;
        return jsonResponse({
          data: list,
          meta: { page: 1, pageSize: 100, total: list.length, totalPages: 1 },
        });
      }

      if (url.pathname.endsWith('/auditoriums') && method === 'POST') {
        const created = {
          id: '22222222-2222-4222-8222-222222222202',
          ...body,
          createdAt: '2026-12-22T10:00:00.000Z',
          updatedAt: '2026-12-22T10:00:00.000Z',
        };
        auditoriumsDb = [...auditoriumsDb, created];
        return jsonResponse({ data: created }, 201);
      }

      if (url.pathname.endsWith('/seats') && method === 'GET') {
        return jsonResponse({
          data: {
            auditorium: auditoriumsDb[0],
            summary: { total: seatsDb.length, active: seatsDb.length, standard: seatsDb.length, vip: 0, couple: 0 },
            matrix: [],
            seats: seatsDb,
          },
        });
      }

      if (url.pathname.endsWith('/seats/layout') && method === 'PUT') {
        seatsDb = body.seats.map((s, idx) => ({
          id: `33333333-3333-4333-8333-3333333333${String(idx + 1).padStart(2, '0')}`,
          auditoriumId: AUDITORIUM_1.id,
          ...s,
        }));
        return jsonResponse({
          data: {
            auditorium: auditoriumsDb[0],
            summary: { total: seatsDb.length, active: seatsDb.length, standard: 0, vip: 2, couple: 2 },
            matrix: [],
            seats: seatsDb,
          },
        });
      }

      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    authStore.clearSession();
  });

  it('hiển thị bảng cụm rạp, kiểm chứng lỗi form cạnh trường nhập và tạo cụm rạp mới', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('CineVN Landmark 81')).toBeInTheDocument();
    expect(screen.queryByText('Không có mục nào')).not.toBeInTheDocument();
    // Kiểm chứng bộ lọc Thành phố có mặt trong toolbar
    expect(screen.getByLabelText('Thành phố')).toBeInTheDocument();

    // Xác nhận gửi Bearer token từ authStore
    const firstCallHeaders = fetchMock.mock.calls[0][1].headers;
    expect(firstCallHeaders.get('Authorization')).toBe('Bearer test-admin-jwt');

    await user.click(screen.getByRole('button', { name: /Thêm cụm rạp/i }));
    const dialog = await screen.findByRole('dialog');

    // Submit rỗng -> hiển thị lỗi Zod ngay cạnh từng trường
    await user.click(within(dialog).getByRole('button', { name: /Tạo cụm rạp/i }));
    expect(await within(dialog).findByText('Tên cụm rạp tối thiểu 2 ký tự')).toBeInTheDocument();
    expect(within(dialog).getByText('Địa chỉ tối thiểu 5 ký tự')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Tên cụm rạp/i), 'CineVN Quận 7');
    expect(within(dialog).getByLabelText(/Đường dẫn tĩnh/i)).toHaveValue('cinevn-quan-7');

    await user.type(within(dialog).getByLabelText(/Tỉnh \/ Thành phố/i), 'TP. Hồ Chí Minh');
    await user.type(within(dialog).getByLabelText(/Địa chỉ chi tiết/i), '1058 Nguyễn Văn Linh, Quận 7');

    await user.click(within(dialog).getByRole('button', { name: /Tạo cụm rạp/i }));

    expect(await screen.findByText('Đã tạo cụm rạp mới')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(await within(table).findByText('CineVN Quận 7')).toBeInTheDocument();
  });

  it('cho phép tạo phòng chiếu IMAX mới thuộc cụm rạp đang chọn', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Phòng 1 - IMAX')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Thêm phòng chiếu/i }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText(/Tên phòng chiếu/i), 'Phòng 2 - IMAX');
    await user.selectOptions(within(dialog).getByLabelText(/Định dạng chiếu/i), 'IMAX');
    await user.click(within(dialog).getByRole('button', { name: /Tạo phòng chiếu/i }));

    expect(await screen.findByText('Đã tạo phòng chiếu mới')).toBeInTheDocument();
    expect(await screen.findByText('Phòng 2 - IMAX')).toBeInTheDocument();

    const postAudCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith('/auditoriums') && init?.method === 'POST',
    );
    expect(postAudCall).toBeDefined();
    expect(JSON.parse(postAudCall[1].body)).toMatchObject({
      cinemaId: CINEMA_1.id,
      name: 'Phòng 2 - IMAX',
      format: 'IMAX',
      generateSeats: true,
    });
  });

  it('cho phép chỉnh sửa sơ đồ ghế (VIP, ghế đôi) và lưu qua API', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('button', { name: /Ghế A1 - Thường/i })).toBeInTheDocument();

    // Mặc định brush đang là VIP -> bấm ghế A1 chuyển thành VIP
    await user.click(screen.getByRole('button', { name: /Ghế A1 - Thường/i }));
    expect(screen.getByRole('button', { name: /Ghế A1 - VIP/i })).toBeInTheDocument();

    // Đổi chế độ sang Ghế đôi -> bấm B1 tự ghép cặp B1-B2
    await user.click(screen.getByRole('radio', { name: /Ghế đôi/i }));
    await user.click(screen.getByRole('button', { name: /Ghế B1 - Thường/i }));
    expect(screen.getByRole('button', { name: /Ghế B1 - Ghế đôi \(B-1-2\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ghế B2 - Ghế đôi \(B-1-2\)/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Lưu sơ đồ ghế/i }));
    expect(await screen.findByText('Đã lưu sơ đồ ghế thành công')).toBeInTheDocument();

    const putCall = fetchMock.mock.calls.find(([, init]) => (init?.method ?? 'GET') === 'PUT');
    expect(putCall).toBeDefined();
    const putBody = JSON.parse(putCall[1].body);
    expect(putBody.seats.find((s) => s.rowLabel === 'A' && s.seatNumber === 1).seatType).toBe('vip');
    expect(putBody.seats.find((s) => s.rowLabel === 'B' && s.seatNumber === 2).coupleGroup).toBe('B-1-2');
  });

  it('hiển thị hộp thoại xác nhận trước khi xóa cụm rạp', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('CineVN Landmark 81')).toBeInTheDocument();
    expect(screen.queryByText('Không có mục nào')).not.toBeInTheDocument();
    // Kiểm chứng bộ lọc Thành phố có mặt trong toolbar
    expect(screen.getByLabelText('Thành phố')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Xóa cụm rạp CineVN Landmark 81/i }));

    const confirmDialog = await screen.findByRole('dialog');
    expect(within(confirmDialog).getByText(/Xác nhận xóa cụm rạp/i)).toBeInTheDocument();

    // Chưa gọi DELETE trước khi bấm xác nhận
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);

    await user.click(within(confirmDialog).getByRole('button', { name: /^Xóa cụm rạp$/i }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
    });
    expect(await screen.findByText('Đã xóa cụm rạp')).toBeInTheDocument();
  });

  it('cảnh báo xác nhận trước khi đổi phòng chiếu nếu sơ đồ ghế đang có thay đổi chưa lưu', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('button', { name: /Ghế A1 - Thường/i })).toBeInTheDocument();
    // Sửa ghế A1 -> tạo bản nháp chưa lưu
    await user.click(screen.getByRole('button', { name: /Ghế A1 - Thường/i }));
    expect(screen.getByText('Chưa lưu')).toBeInTheDocument();

    // Bấm chuyển sang Phòng 2 - 2D -> phải bật hộp thoại xác nhận mất bản nháp
    await user.click(screen.getByRole('button', { name: /^Sơ đồ ghế$/i }));
    const confirmDialog = await screen.findByRole('dialog');
    expect(within(confirmDialog).getByText(/Bỏ thay đổi sơ đồ ghế chưa lưu/i)).toBeInTheDocument();

    await user.click(within(confirmDialog).getByRole('button', { name: /Bỏ thay đổi và chuyển/i }));
    expect(await screen.findByText('Sơ đồ ghế: Phòng 2 - 2D')).toBeInTheDocument();
  });

  it('di chuyển focus và chọn chế độ ghế liên tiếp bằng phím mũi tên trong radiogroup', async () => {
    const user = userEvent.setup();
    renderPage();

    const vipRadio = await screen.findByRole('radio', { name: /Ghế VIP/i });
    const coupleRadio = screen.getByRole('radio', { name: /Ghế đôi/i });
    const maintenanceRadio = screen.getByRole('radio', { name: /Bảo trì/i });
    const standardRadio = screen.getByRole('radio', { name: /Ghế thường/i });

    vipRadio.focus();
    expect(vipRadio).toHaveFocus();
    expect(vipRadio).toHaveAttribute('aria-checked', 'true');

    await user.keyboard('{ArrowRight}');
    expect(coupleRadio).toHaveFocus();
    expect(coupleRadio).toHaveAttribute('aria-checked', 'true');

    await user.keyboard('{ArrowRight}');
    expect(maintenanceRadio).toHaveFocus();
    expect(maintenanceRadio).toHaveAttribute('aria-checked', 'true');

    await user.keyboard('{ArrowRight}');
    expect(standardRadio).toHaveFocus();
    expect(standardRadio).toHaveAttribute('aria-checked', 'true');

    await user.keyboard('{ArrowLeft}');
    expect(maintenanceRadio).toHaveFocus();
    expect(maintenanceRadio).toHaveAttribute('aria-checked', 'true');
  });
});
