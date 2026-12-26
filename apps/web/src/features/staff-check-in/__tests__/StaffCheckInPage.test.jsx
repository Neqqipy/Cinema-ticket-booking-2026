import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { authStore } from '@/features/auth/auth-store';
import { getTodayVnDate } from '@/features/catalog/movie-filters';
import { StaffCheckInPage } from '@/pages/StaffCheckInPage';

const TODAY_VN = getTodayVnDate();

const CINEMA_1 = {
  id: '11111111-1111-4111-8111-111111111101',
  name: 'CinemaVN Nguyễn Văn Cừ',
};

const MOVIE_1 = {
  id: '22222222-2222-4222-8222-222222222201',
  title: 'Đất Rừng Phương Nam',
};

const AUDITORIUM_1 = {
  id: '33333333-3333-4333-8333-333333333301',
  cinemaId: CINEMA_1.id,
  name: 'Phòng 01 - 2D',
};

const SHOWTIME_1 = {
  id: '44444444-4444-4444-8444-444444444401',
  movieId: MOVIE_1.id,
  auditoriumId: AUDITORIUM_1.id,
  cinemaId: CINEMA_1.id,
  startsAt: new Date(`${TODAY_VN}T19:00:00+07:00`).toISOString(),
  endsAt: new Date(`${TODAY_VN}T21:15:00+07:00`).toISOString(),
  format: '2D',
  status: 'on_sale',
};

const VALID_QR_SIG = 'b'.repeat(64);

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function getFeedbackCard() {
  const candidates = [...screen.queryAllByRole('status'), ...screen.queryAllByRole('alert')];
  return candidates.find((el) => el.dataset.slot === 'check-in-feedback') ?? null;
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <AuthProvider store={authStore}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <MemoryRouter initialEntries={['/staff/check-in']}>
            <StaffCheckInPage />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    </AuthProvider>,
  );
}

describe('StaffCheckInPage (#38)', () => {
  let attendeesDb;
  let fetchMock;
  let attendeeCalls;

  beforeEach(() => {
    attendeeCalls = [];
    attendeesDb = [
      {
        bookingId: '55555555-5555-4555-8555-555555555501',
        bookingCode: 'CVN-20261225-0001',
        showtimeId: SHOWTIME_1.id,
        customerName: 'Nguyễn Văn An',
        totalAmountVnd: 190000,
        status: 'confirmed',
        seatCount: 2,
        seats: ['A1', 'A2'],
        checkedInAt: null,
        checkedInBy: null,
        checkedInByName: null,
        createdAt: '2026-12-25T02:00:00.000Z',
      },
      {
        bookingId: '55555555-5555-4555-8555-555555555502',
        bookingCode: 'CVN-20261225-0002',
        showtimeId: SHOWTIME_1.id,
        customerName: 'Trần Thị Bình',
        totalAmountVnd: 95000,
        status: 'pending_payment',
        seatCount: 1,
        seats: ['B3'],
        checkedInAt: null,
        checkedInBy: null,
        checkedInByName: null,
        createdAt: '2026-12-25T03:00:00.000Z',
      },
    ];

    authStore.setSession({
      user: {
        id: 'staff-1',
        email: 'staff.nvc@cinemavn.demo',
        fullName: 'Lê Thu Soát',
        role: 'staff',
        cinemaId: CINEMA_1.id,
      },
      accessToken: 'staff-jwt-38',
    });

    fetchMock = vi.fn(async (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      const method = (init.method ?? 'GET').toUpperCase();
      const body = init.body ? JSON.parse(init.body) : null;

      if (url.pathname.endsWith('/cinemas') && method === 'GET') {
        return jsonResponse({ data: [CINEMA_1], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } });
      }
      if (url.pathname.endsWith('/movies') && method === 'GET') {
        return jsonResponse({ data: [MOVIE_1], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } });
      }
      if (url.pathname.endsWith('/auditoriums') && method === 'GET') {
        return jsonResponse({ data: [AUDITORIUM_1], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } });
      }
      if (url.pathname.endsWith('/showtimes') && method === 'GET') {
        return jsonResponse({ data: [SHOWTIME_1], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } });
      }

      if (url.pathname.endsWith(`/staff/showtimes/${SHOWTIME_1.id}/attendees`) && method === 'GET') {
        attendeeCalls.push(Object.fromEntries(url.searchParams.entries()));
        const bookingCodeFilter = (url.searchParams.get('bookingCode') ?? '').toUpperCase();
        const checkedInFilter = url.searchParams.get('checkedIn');

        const filtered = attendeesDb.filter((item) => {
          if (bookingCodeFilter && !item.bookingCode.startsWith(bookingCodeFilter)) {
            return false;
          }
          if (checkedInFilter === 'true' && !item.checkedInAt) {
            return false;
          }
          if (checkedInFilter === 'false' && item.checkedInAt) {
            return false;
          }
          return true;
        });

        const confirmed = attendeesDb.filter((item) => item.status === 'confirmed');
        const checkedInList = confirmed.filter((item) => Boolean(item.checkedInAt));

        return jsonResponse({
          data: filtered,
          summary: {
            totalBookings: attendeesDb.length,
            totalConfirmed: confirmed.length,
            checkedInCount: checkedInList.length,
            pendingCheckInCount: confirmed.length - checkedInList.length,
            totalSeatsConfirmed: confirmed.reduce((sum, item) => sum + item.seatCount, 0),
            checkedInSeatsCount: checkedInList.reduce((sum, item) => sum + item.seatCount, 0),
          },
          meta: { page: 1, pageSize: 10, total: filtered.length, totalPages: filtered.length ? 1 : 0 },
        });
      }

      if (url.pathname.endsWith('/staff/check-in') && method === 'POST') {
        const rawQr = body?.qrPayload;
        if (rawQr && rawQr.endsWith('bad')) {
          return jsonResponse({ error: { code: 'INVALID_QR_SIGNATURE', message: 'Chữ ký mã QR không hợp lệ' } }, 422);
        }

        const code = (body?.bookingCode ?? rawQr?.split('.')[0] ?? '').toUpperCase();
        if (code === 'CVN-OTHER-9999') {
          return jsonResponse(
            { error: { code: 'BOOKING_NOT_FOUND', message: 'Không tìm thấy vé thuộc cụm rạp này' } },
            404,
          );
        }

        const row = attendeesDb.find((item) => item.bookingCode === code);
        if (!row) {
          return jsonResponse(
            { error: { code: 'BOOKING_NOT_FOUND', message: 'Không tìm thấy vé thuộc cụm rạp này' } },
            404,
          );
        }

        if (row.status === 'pending_payment') {
          return jsonResponse(
            {
              error: {
                code: 'BOOKING_NOT_PAID',
                message: 'Vé chưa hoàn tất thanh toán nên không thể soát vào rạp',
              },
            },
            409,
          );
        }

        if (row.checkedInAt) {
          return jsonResponse(
            {
              error: {
                code: 'ALREADY_CHECKED_IN',
                message: 'Vé đã được soát lúc 14:15:00 25/12/2026',
                details: [{ field: 'checkedInAt', message: row.checkedInAt }],
              },
            },
            409,
          );
        }

        row.checkedInAt = '2026-12-25T07:15:00.000Z';
        row.checkedInBy = 'staff-1';
        row.checkedInByName = 'Lê Thu Soát';

        return jsonResponse({
          data: {
            bookingId: row.bookingId,
            bookingCode: row.bookingCode,
            showtimeId: SHOWTIME_1.id,
            cinemaId: CINEMA_1.id,
            cinemaName: CINEMA_1.name,
            auditoriumId: AUDITORIUM_1.id,
            auditoriumName: AUDITORIUM_1.name,
            movieId: MOVIE_1.id,
            movieTitle: MOVIE_1.title,
            showtimeStartsAt: SHOWTIME_1.startsAt,
            showtimeEndsAt: SHOWTIME_1.endsAt,
            showtimeStatus: SHOWTIME_1.status,
            customerName: row.customerName,
            totalAmountVnd: row.totalAmountVnd,
            status: row.status,
            seatCount: row.seatCount,
            seats: row.seats,
            concessions: [{ name: 'Combo Bắp Nước Đôi', quantity: 1 }],
            checkedInAt: row.checkedInAt,
            checkedInBy: row.checkedInBy,
            checkedInByName: row.checkedInByName,
          },
        });
      }

      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not mocked' } }, 404);
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    authStore.clearSession();
  });

  it('checks in a valid booking code, displays ticket feedback, and updates attendee row to Đã vào rạp immediately', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Soát vé QR và danh sách khán giả' })).toBeInTheDocument();
    expect(await screen.findByText('CVN-20261225-0001')).toBeInTheDocument();

    const table = screen.getByRole('table');
    expect(within(table).getByText('Chưa vào rạp')).toBeInTheDocument();

    const codeInput = screen.getByLabelText('Mã đặt chỗ hoặc dữ liệu mã QR');
    await user.type(codeInput, 'cvn-20261225-0001');
    await user.click(screen.getByRole('button', { name: 'Xác nhận vào rạp' }));

    await waitFor(() => {
      const card = getFeedbackCard();
      expect(card).toHaveAttribute('data-feedback-kind', 'success');
      expect(within(card).getByText('Hợp lệ - Đã vào rạp')).toBeInTheDocument();
      expect(within(card).getByText('Combo Bắp Nước Đôi x1')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('Đã vào rạp')).toBeInTheDocument();
    });

    // Quét lại cùng mã vừa soát phải báo rõ Đã sử dụng
    await user.type(codeInput, 'CVN-20261225-0001');
    await user.click(screen.getByRole('button', { name: 'Xác nhận vào rạp' }));

    await waitFor(() => {
      const card = getFeedbackCard();
      expect(card).toHaveAttribute('data-feedback-kind', 'already_used');
      expect(within(card).getByText('Vé đã được sử dụng')).toBeInTheDocument();
    });
  });

  it('renders distinct feedback states for wrong cinema (404), unpaid booking (409), and signed QR payload', async () => {
    const user = userEvent.setup();
    renderPage();

    const codeInput = await screen.findByLabelText('Mã đặt chỗ hoặc dữ liệu mã QR');

    // Sai cụm rạp -> 404
    await user.type(codeInput, 'CVN-OTHER-9999');
    await user.click(screen.getByRole('button', { name: 'Xác nhận vào rạp' }));

    await waitFor(() => {
      const card = getFeedbackCard();
      expect(card).toHaveAttribute('data-feedback-kind', 'wrong_cinema');
      expect(within(card).getByText('Sai cụm rạp hoặc không tìm thấy vé')).toBeInTheDocument();
    });

    // Vé chưa thanh toán -> 409
    await user.clear(codeInput);
    await user.type(codeInput, 'CVN-20261225-0002');
    await user.click(screen.getByRole('button', { name: 'Xác nhận vào rạp' }));

    await waitFor(() => {
      const card = getFeedbackCard();
      expect(card).toHaveAttribute('data-feedback-kind', 'invalid');
      expect(within(card).getByText('Vé chưa thanh toán')).toBeInTheDocument();
    });

    // Gửi chuỗi QR đã ký HMAC
    await user.clear(codeInput);
    await user.type(codeInput, `CVN-20261225-0001.${VALID_QR_SIG}`);
    await user.click(screen.getByRole('button', { name: 'Xác nhận vào rạp' }));

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        ([callUrl, callInit]) =>
          String(callUrl).endsWith('/staff/check-in') &&
          callInit?.method === 'POST' &&
          String(callInit.body).includes('qrPayload'),
      );
      expect(postCall).toBeTruthy();
    });
  });

  it('filters and searches attendee list via DataTable and supports quick row check-in', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('CVN-20261225-0001')).toBeInTheDocument();

    const statusSelect = screen.getByLabelText('Tình trạng vào rạp');
    await user.selectOptions(statusSelect, 'false');

    await waitFor(() => {
      expect(attendeeCalls.some((q) => q.checkedIn === 'false')).toBe(true);
    });

    const quickButton = screen.getAllByRole('button', { name: 'Soát vé' })[0];
    await user.click(quickButton);

    await waitFor(() => {
      const card = getFeedbackCard();
      expect(card).toHaveAttribute('data-feedback-kind', 'success');
      expect(within(card).getByText('Hợp lệ - Đã vào rạp')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(within(screen.getByRole('table')).queryByText('CVN-20261225-0001')).not.toBeInTheDocument();
    });

    await user.selectOptions(statusSelect, 'true');

    await waitFor(() => {
      expect(attendeeCalls.some((q) => q.checkedIn === 'true')).toBe(true);
      expect(within(screen.getByRole('table')).getByText('CVN-20261225-0001')).toBeInTheDocument();
      expect(within(screen.getByRole('table')).getByText('Đã vào rạp')).toBeInTheDocument();
    });
  });

  it('shows warning when staff account is missing cinemaId and handles denied camera permission gracefully', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi
          .fn()
          .mockRejectedValue(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })),
      },
    });

    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Bật camera quét QR' }));

    expect(await screen.findByText(/Trình duyệt đã từ chối quyền camera/i)).toBeInTheDocument();

    act(() => {
      authStore.setSession({
        user: {
          id: 'staff-no-cinema',
          email: 's@cinemavn.demo',
          fullName: 'Staff Lỗi',
          role: 'staff',
          cinemaId: null,
        },
        accessToken: 'token',
      });
    });

    expect(await screen.findByText('Tài khoản chưa được phân công cụm rạp')).toBeInTheDocument();
  });
});
