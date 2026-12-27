import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { createAuthStore } from '@/features/auth/auth-store';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ROLES } from '@/features/auth/roles';
import { createQueryClient } from '@/lib/query-client';
import { AdminDashboardPage } from '@/pages/AdminDashboardPage';
import { ManagerReportsPage } from '@/pages/ManagerReportsPage';

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    ResponsiveContainer: ({ children }) => (
      <div style={{ width: 640, height: 288 }} data-testid="recharts-responsive-container">
        {children}
      </div>
    ),
  };
});

const CINEMA_NVC_ID = '550e8400-e29b-41d4-a716-446655440001';
const CINEMA_TD_ID = '550e8400-e29b-41d4-a716-446655440002';

const SAMPLE_CINEMAS = [
  { id: CINEMA_NVC_ID, name: 'CineVN Nguyễn Văn Cừ', city: 'Hồ Chí Minh' },
  { id: CINEMA_TD_ID, name: 'CineVN Thảo Điền', city: 'Hồ Chí Minh' },
];

const SAMPLE_OVERVIEW = {
  filters: {
    from: '2026-12-19',
    to: '2026-12-25',
    cinemaId: null,
    movieId: null,
    groupBy: 'day',
    timezone: 'Asia/Ho_Chi_Minh',
  },
  summary: {
    revenueVnd: 15_200_000,
    ticketsSold: 152,
    bookingCount: 64,
    showtimeCount: 10,
    seatCapacity: 240,
    occupancyRate: 63.33,
  },
  byTime: [
    {
      period: '2026-12-24',
      periodStart: '2026-12-24',
      revenueVnd: 6_400_000,
      ticketsSold: 64,
      bookingCount: 28,
      showtimeCount: 4,
      seatCapacity: 100,
      occupancyRate: 64,
    },
    {
      period: '2026-12-25',
      periodStart: '2026-12-25',
      revenueVnd: 8_800_000,
      ticketsSold: 88,
      bookingCount: 36,
      showtimeCount: 6,
      seatCapacity: 140,
      occupancyRate: 62.86,
    },
  ],
  byMovie: [
    {
      movieId: '550e8400-e29b-41d4-a716-446655440010',
      movieTitle: 'Đất Rừng Phương Nam',
      movieSlug: 'dat-rung-phuong-nam',
      revenueVnd: 9_500_000,
      ticketsSold: 95,
      bookingCount: 40,
      showtimeCount: 6,
      seatCapacity: 140,
      occupancyRate: 67.86,
    },
    {
      movieId: '550e8400-e29b-41d4-a716-446655440011',
      movieTitle: 'Lật Mặt: Chuyến Tàu Đêm',
      movieSlug: 'lat-mat-chuyen-tau-dem',
      revenueVnd: 5_700_000,
      ticketsSold: 57,
      bookingCount: 24,
      showtimeCount: 4,
      seatCapacity: 100,
      occupancyRate: 57,
    },
  ],
  byCinema: [
    {
      cinemaId: CINEMA_NVC_ID,
      cinemaName: 'CineVN Nguyễn Văn Cừ',
      cinemaSlug: 'cinemavn-nguyen-van-cu',
      city: 'Hồ Chí Minh',
      revenueVnd: 10_200_000,
      ticketsSold: 102,
      bookingCount: 44,
      showtimeCount: 6,
      seatCapacity: 140,
      occupancyRate: 72.86,
    },
    {
      cinemaId: CINEMA_TD_ID,
      cinemaName: 'CineVN Thảo Điền',
      cinemaSlug: 'cinemavn-thao-dien',
      city: 'Hồ Chí Minh',
      revenueVnd: 5_000_000,
      ticketsSold: 50,
      bookingCount: 20,
      showtimeCount: 4,
      seatCapacity: 100,
      occupancyRate: 50,
    },
  ],
};

function makeJsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderDashboard(element, { role = ROLES.ADMIN, cinemaId = null } = {}) {
  const authStore = createAuthStore({
    accessToken: 'test-jwt-token',
    user: {
      id: 'user-1',
      email: `${role}@cinevn.local`,
      fullName: 'Người dùng kiểm thử',
      role,
      cinemaId,
      emailVerified: true,
    },
  });
  const queryClient = createQueryClient();

  return render(
    <MemoryRouter>
      <ThemeProvider defaultTheme="light">
        <QueryClientProvider client={queryClient}>
          <AuthProvider store={authStore}>{element}</AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('Analytics Dashboard (AdminDashboardPage & ManagerReportsPage)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('loads real /api/v1/analytics/overview data, renders Intl VND KPIs, Recharts charts, and reacts to filters', async () => {
    const user = userEvent.setup();
    const overviewUrls = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const str = String(url);
        if (str.includes('/cinemas')) {
          return makeJsonResponse({ data: SAMPLE_CINEMAS, meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 } });
        }
        if (str.includes('/analytics/overview')) {
          overviewUrls.push(str);
          return makeJsonResponse({ data: SAMPLE_OVERVIEW });
        }
        return makeJsonResponse({ data: [] });
      }),
    );

    renderDashboard(<AdminDashboardPage />, { role: ROLES.ADMIN });

    expect(await screen.findByRole('heading', { name: 'Thống kê doanh thu và tỉ lệ lấp đầy' })).toBeInTheDocument();
    expect(await screen.findByText('15.200.000 ₫')).toBeInTheDocument();
    expect(screen.getByText('63,3%')).toBeInTheDocument();
    expect(screen.getByText('1.520.000 ₫')).toBeInTheDocument();

    // Biểu đồ Recharts được nạp qua React.lazy
    expect(await screen.findByText('Xu hướng doanh thu theo thời gian', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('Top phim bán chạy')).toBeInTheDocument();
    expect(screen.getByText('Tỉ lệ lấp đầy theo cụm rạp (%)')).toBeInTheDocument();

    // Đổi đơn vị nhóm sang Theo tuần và lọc cụm rạp
    await user.selectOptions(screen.getByLabelText('Nhóm theo'), 'week');
    await user.selectOptions(screen.getByLabelText('Chọn cụm rạp'), CINEMA_NVC_ID);

    await waitFor(() => {
      const lastUrl = overviewUrls[overviewUrls.length - 1] ?? '';
      expect(lastUrl).toContain('groupBy=week');
      expect(lastUrl).toContain(`cinemaId=${CINEMA_NVC_ID}`);
    });
  });

  it('renders 0 ₫ and empty states cleanly when overview has no bookings', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const str = String(url);
        if (str.includes('/cinemas')) {
          return makeJsonResponse({ data: SAMPLE_CINEMAS, meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 } });
        }
        return makeJsonResponse({
          data: {
            filters: {
              from: '2026-12-19',
              to: '2026-12-25',
              cinemaId: null,
              movieId: null,
              groupBy: 'day',
              timezone: 'Asia/Ho_Chi_Minh',
            },
            summary: {
              revenueVnd: 0,
              ticketsSold: 0,
              bookingCount: 0,
              showtimeCount: 0,
              seatCapacity: 0,
              occupancyRate: 0,
            },
            byTime: [],
            byMovie: [],
            byCinema: [],
          },
        });
      }),
    );

    renderDashboard(<AdminDashboardPage />, { role: ROLES.ADMIN });

    expect(await screen.findAllByText('0 ₫')).toHaveLength(2);
    expect(await screen.findByText('Chưa có dữ liệu chuỗi thời gian')).toBeInTheDocument();
    expect(screen.getByText('Chưa có dữ liệu phim trong kỳ')).toBeInTheDocument();
    expect(screen.getByText('Chưa có dữ liệu tỉ lệ lấp đầy')).toBeInTheDocument();
  });

  it('locks ManagerReportsPage to assigned cinema scope and hides cinema dropdown for Manager', async () => {
    const overviewUrls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const str = String(url);
        if (str.includes('/cinemas')) {
          return makeJsonResponse({ data: SAMPLE_CINEMAS, meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 } });
        }
        if (str.includes('/analytics/overview')) {
          overviewUrls.push(str);
          return makeJsonResponse({ data: SAMPLE_OVERVIEW });
        }
        return makeJsonResponse({ data: [] });
      }),
    );

    renderDashboard(<ManagerReportsPage />, { role: ROLES.MANAGER, cinemaId: CINEMA_NVC_ID });

    expect(await screen.findByRole('heading', { name: 'Thống kê doanh thu và tỉ lệ lấp đầy' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Chọn cụm rạp')).not.toBeInTheDocument();
    expect(await screen.findByText('CineVN Nguyễn Văn Cừ')).toBeInTheDocument();

    await waitFor(() => {
      expect(overviewUrls.some((url) => url.includes(`cinemaId=${CINEMA_NVC_ID}`))).toBe(true);
    });
  });

  it('shows validation alert when from date is after to date', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (String(url).includes('/cinemas')) {
          return makeJsonResponse({ data: SAMPLE_CINEMAS, meta: { page: 1, pageSize: 100, total: 2, totalPages: 1 } });
        }
        return makeJsonResponse({ data: SAMPLE_OVERVIEW });
      }),
    );

    renderDashboard(<AdminDashboardPage />, { role: ROLES.ADMIN });
    await screen.findByText('15.200.000 ₫');

    const fromInput = screen.getByLabelText('Từ ngày');
    const toInput = screen.getByLabelText('Đến ngày');

    await user.clear(fromInput);
    await user.type(fromInput, '2026-12-28');
    await user.clear(toInput);
    await user.type(toInput, '2026-12-20');

    expect(await screen.findByRole('alert')).toHaveTextContent('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.');
  });
});
