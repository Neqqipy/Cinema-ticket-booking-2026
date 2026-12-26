import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { createAuthStore } from '@/features/auth/auth-store';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ROLES } from '@/features/auth/roles';
import { createQueryClient } from '@/lib/query-client';
import { ManagerBookingsPage } from '@/pages/ManagerBookingsPage';
import { ManagerShowtimesPage } from '@/pages/ManagerShowtimesPage';

const CINEMA_ID = '550e8400-e29b-41d4-a716-446655440001';
const AUDITORIUM_ID = '550e8400-e29b-41d4-a716-446655440002';
const MOVIE_ID = '550e8400-e29b-41d4-a716-446655440003';
const SHOWTIME_ID = '550e8400-e29b-41d4-a716-446655440004';

function makeJsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderOpsPage(element, { role = ROLES.MANAGER, cinemaId = CINEMA_ID, initialEntry = '/' } = {}) {
  const authStore = createAuthStore({
    accessToken: 'manager-jwt-token',
    user: {
      id: 'mgr-1',
      email: 'manager@cinevn.local',
      fullName: 'Quản lý cụm rạp',
      role,
      cinemaId,
      emailVerified: true,
    },
  });
  const queryClient = createQueryClient();

  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ThemeProvider defaultTheme="light">
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <AuthProvider store={authStore}>{element}</AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('ManagerShowtimesPage and ManagerBookingsPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('creates a showtime with Vietnam +07:00 offset converted to UTC ISO and transitions draft -> on_sale', async () => {
    const user = userEvent.setup();
    const submittedBodies = [];
    const transitionedCalls = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init = {}) => {
        const str = String(url);
        const method = (init.method ?? 'GET').toUpperCase();

        if (str.includes('/cinemas')) {
          return makeJsonResponse({
            data: [{ id: CINEMA_ID, name: 'CineVN Nguyễn Văn Cừ' }],
            meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
          });
        }
        if (str.includes('/auditoriums')) {
          return makeJsonResponse({
            data: [{ id: AUDITORIUM_ID, cinemaId: CINEMA_ID, name: 'Phòng 1 - 2D', format: '2D', isActive: true }],
            meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
          });
        }
        if (str.includes('/movies')) {
          return makeJsonResponse({
            data: [{ id: MOVIE_ID, title: 'Đất Rừng Phương Nam', durationMinutes: 110, status: 'now_showing' }],
            meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
          });
        }
        if (str.includes(`/showtimes/${SHOWTIME_ID}/status`) && method === 'PATCH') {
          const parsed = JSON.parse(init.body);
          transitionedCalls.push(parsed);
          return makeJsonResponse({
            data: {
              id: SHOWTIME_ID,
              movieId: MOVIE_ID,
              auditoriumId: AUDITORIUM_ID,
              cinemaId: CINEMA_ID,
              startsAt: '2027-06-01T12:00:00.000Z',
              endsAt: '2027-06-01T14:05:00.000Z',
              format: '2D',
              status: parsed.status,
            },
          });
        }
        if (str.includes('/showtimes') && method === 'POST') {
          const parsed = JSON.parse(init.body);
          submittedBodies.push(parsed);
          return makeJsonResponse({ data: { id: 'new-st', ...parsed, status: 'draft' } }, 201);
        }
        if (str.includes('/showtimes') && method === 'GET') {
          return makeJsonResponse({
            data: [
              {
                id: SHOWTIME_ID,
                movieId: MOVIE_ID,
                auditoriumId: AUDITORIUM_ID,
                cinemaId: CINEMA_ID,
                startsAt: '2027-06-01T12:00:00.000Z',
                endsAt: '2027-06-01T14:05:00.000Z',
                format: '2D',
                status: 'draft',
              },
            ],
            meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
          });
        }
        return makeJsonResponse({ data: [] });
      }),
    );

    renderOpsPage(<ManagerShowtimesPage />);

    expect(await screen.findByRole('heading', { name: 'Vận hành suất chiếu cụm rạp' })).toBeInTheDocument();
    expect(await screen.findByText('Đất Rừng Phương Nam')).toBeInTheDocument();

    // Chuyển trạng thái draft -> on_sale
    await user.click(screen.getByRole('button', { name: 'Mở bán' }));
    await waitFor(() => {
      expect(transitionedCalls).toEqual([{ status: 'on_sale' }]);
    });

    // Mở form tạo suất chiếu mới
    await user.click(screen.getByRole('button', { name: 'Tạo suất chiếu' }));
    const dialog = await screen.findByRole('dialog');
    const dateTimeInput = within(dialog).getByLabelText(/Giờ bắt đầu/i);
    await user.clear(dateTimeInput);
    await user.type(dateTimeInput, '2027-06-02T19:30');

    await user.click(within(dialog).getByRole('button', { name: 'Tạo suất chiếu' }));

    await waitFor(() => {
      expect(submittedBodies).toHaveLength(1);
    });
    expect(submittedBodies[0]).toMatchObject({
      cinemaId: CINEMA_ID,
      auditoriumId: AUDITORIUM_ID,
      movieId: MOVIE_ID,
      startsAt: '2027-06-02T12:30:00.000Z',
      format: '2D',
    });
  });

  it('loads and displays ManagerBookingsPage with seats and Intl VND formatting', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const str = String(url);
        if (str.includes('/cinemas')) {
          return makeJsonResponse({
            data: [{ id: CINEMA_ID, name: 'CineVN Nguyễn Văn Cừ' }],
            meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
          });
        }
        if (str.includes('/showtimes/bookings')) {
          return makeJsonResponse({
            data: [
              {
                id: 'bk-1',
                bookingCode: 'CNM-20261225-A1B2',
                showtimeId: SHOWTIME_ID,
                cinemaId: CINEMA_ID,
                auditoriumId: AUDITORIUM_ID,
                auditoriumName: 'Phòng 1 - 2D',
                movieId: MOVIE_ID,
                movieTitle: 'Đất Rừng Phương Nam',
                showtimeStartsAt: '2026-12-25T12:00:00.000Z',
                showtimeStatus: 'on_sale',
                userId: null,
                customerName: 'Nguyễn Văn An',
                customerEmail: 'an@example.com',
                customerPhone: '0901234567',
                totalAmountVnd: 190000,
                status: 'confirmed',
                seatCount: 2,
                seats: ['A1', 'A2'],
                checkedInAt: '2026-12-25T11:45:00.000Z',
                createdAt: '2026-12-25T09:00:00.000Z',
                updatedAt: '2026-12-25T11:45:00.000Z',
              },
            ],
            meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
          });
        }
        return makeJsonResponse({ data: [] });
      }),
    );

    renderOpsPage(<ManagerBookingsPage />);

    expect(await screen.findByRole('heading', { name: 'Danh sách đặt chỗ cụm rạp' })).toBeInTheDocument();
    expect(await screen.findByText('CNM-20261225-A1B2')).toBeInTheDocument();
    expect(screen.getByText('Nguyễn Văn An')).toBeInTheDocument();
    expect(screen.getAllByText('190.000 ₫').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('A1')).toBeInTheDocument();
    expect(screen.getByText('A2')).toBeInTheDocument();
    expect(screen.getByText('Đã check-in')).toBeInTheDocument();
  });

  it('ignores non-UUID showtimeId query param and blocks invalid fromDate > toDate range', async () => {
    const user = userEvent.setup();
    const bookingUrls = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const str = String(url);
        if (str.includes('/cinemas')) {
          return makeJsonResponse({
            data: [{ id: CINEMA_ID, name: 'CineVN Nguyễn Văn Cừ' }],
            meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
          });
        }
        if (str.includes('/showtimes/bookings')) {
          bookingUrls.push(str);
          return makeJsonResponse({ data: [], meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 } });
        }
        return makeJsonResponse({ data: [] });
      }),
    );

    renderOpsPage(<ManagerBookingsPage />, { initialEntry: '/manager/bookings?showtimeId=khong-hop-le' });

    await waitFor(() => {
      expect(bookingUrls.length).toBeGreaterThanOrEqual(1);
    });
    expect(bookingUrls.every((url) => !url.includes('showtimeId=khong-hop-le'))).toBe(true);

    const countBefore = bookingUrls.length;
    await user.type(screen.getByLabelText('Ngày tạo đơn từ'), '2026-12-28');
    await user.type(screen.getByLabelText('Đến ngày'), '2026-12-20');

    expect(await screen.findByRole('alert')).toHaveTextContent('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.');
    expect(bookingUrls.length).toBe(countBefore + 1);
  });
});
