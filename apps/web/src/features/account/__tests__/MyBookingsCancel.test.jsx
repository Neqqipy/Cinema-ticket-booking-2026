import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { MyBookingsPage } from '@/pages/MyBookingsPage';

vi.mock('@/features/account/my-bookings-api', () => ({
  fetchMyBookings: vi.fn(),
}));

vi.mock('@/features/booking-lookup/cancel-booking-api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    cancelBookingRequest: vi.fn(),
  };
});

import { fetchMyBookings } from '@/features/account/my-bookings-api';
import { cancelBookingRequest } from '@/features/booking-lookup/cancel-booking-api';

const FUTURE_STARTS_AT = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
const PAST_STARTS_AT = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

function createBooking(bookingCode, startsAt) {
  return {
    bookingCode,
    status: 'confirmed',
    checkedInAt: null,
    totalAmountVnd: 190000,
    qrPayload: `${bookingCode}.${'a'.repeat(64)}`,
    showtime: {
      id: '55555555-5555-4555-8555-555555555501',
      startsAt,
      endsAt: startsAt,
      format: '2D',
      status: 'on_sale',
      movie: { id: '1', slug: 'mai', title: 'Mai', ageRating: 'T18', durationMinutes: 131, posterUrl: null },
      cinema: { id: '2', name: 'CineVN Nguyễn Văn Cừ', address: '227 Nguyễn Văn Cừ', city: 'TP.HCM' },
      auditorium: { id: '3', name: 'Phòng 1' },
    },
    tickets: [{ seatId: 's1', seatCode: 'A1', priceVnd: 95000 }],
    concessions: [],
  };
}

function renderMyBookings() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/account/bookings']}>
          <Routes>
            <Route path="/account/bookings" element={<MyBookingsPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('MyBookingsPage - Hủy vé (#43)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('chỉ hiển thị nút Hủy vé cho suất còn >= 2 giờ, mở hộp thoại xác nhận và làm mới danh sách sau khi hủy', async () => {
    const user = userEvent.setup();
    const futureBooking = createBooking('CVN-MY43FUT', FUTURE_STARTS_AT);
    const pastBooking = createBooking('CVN-MY43OLD', PAST_STARTS_AT);

    fetchMyBookings
      .mockResolvedValueOnce({
        bookings: [futureBooking, pastBooking],
        meta: { page: 1, pageSize: 10, total: 2, totalPages: 1 },
      })
      .mockResolvedValueOnce({
        bookings: [{ ...futureBooking, status: 'cancelled', qrPayload: null }, pastBooking],
        meta: { page: 1, pageSize: 10, total: 2, totalPages: 1 },
      });

    cancelBookingRequest.mockResolvedValueOnce({
      bookingCode: 'CVN-MY43FUT',
      status: 'cancelled',
      refundAmountVnd: 190000,
      refunded: true,
      refundStatus: 'refunded',
      releasedSeatCount: 1,
      cancelledAt: new Date().toISOString(),
    });

    renderMyBookings();

    // Chỉ đơn tương lai có nút Hủy vé; đơn quá giờ chiếu không có
    const cancelBtn = await screen.findByRole('button', { name: 'Hủy vé CVN-MY43FUT' });
    expect(cancelBtn).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy vé CVN-MY43OLD' })).not.toBeInTheDocument();

    await user.click(cancelBtn);
    expect(await screen.findByText(/Xác nhận hủy vé/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xác nhận hủy & Hoàn tiền' }));

    await waitFor(() => {
      expect(cancelBookingRequest).toHaveBeenCalledWith({
        bookingCode: 'CVN-MY43FUT',
        email: undefined,
        reason: '',
      });
    });

    await waitFor(() => {
      expect(fetchMyBookings).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText(/Hủy vé thành công/i)).toBeInTheDocument();
  });
});
