import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getBookingStatusMeta,
  normalizeBookingCodeInput,
  validateBookingCodeInput,
} from '@/features/booking-lookup/booking-lookup-utils';
import { ApiClientError } from '@/lib/api-client';
import { BookingLookupPage } from '@/pages/BookingLookupPage';

vi.mock('@/features/booking-lookup/booking-lookup-api', () => ({
  lookupBookingByCode: vi.fn(),
}));

import { lookupBookingByCode } from '@/features/booking-lookup/booking-lookup-api';

const SAMPLE_BOOKING = {
  bookingCode: 'CVN-ABCD2345',
  status: 'confirmed',
  customer: {
    name: 'Nguyễn Văn An',
    emailMasked: 'ng***n@e***.com',
    phoneMasked: '090****567',
  },
  showtime: {
    id: '55555555-5555-4555-8555-555555555501',
    startsAt: '2026-12-26T12:30:00.000Z',
    endsAt: '2026-12-26T14:40:00.000Z',
    format: '2D',
    status: 'on_sale',
    movie: {
      id: '11111111-1111-4111-8111-111111111101',
      slug: 'mai-2026',
      title: 'Mai',
      posterUrl: null,
      ageRating: 'T18',
      durationMinutes: 131,
    },
    cinema: {
      id: '22222222-2222-4222-8222-222222222201',
      name: 'CineVN Nguyễn Văn Cừ',
      address: '227 Nguyễn Văn Cừ, Quận 5',
      city: 'TP. Hồ Chí Minh',
    },
    auditorium: {
      id: '33333333-3333-4333-8333-333333333301',
      name: 'Phòng 1',
    },
  },
  tickets: [
    {
      seatId: '44444444-4444-4444-8444-444444444401',
      rowLabel: 'A',
      seatNumber: 1,
      seatCode: 'A1',
      seatType: 'standard',
      coupleGroup: null,
      priceVnd: 95000,
    },
    {
      seatId: '44444444-4444-4444-8444-444444444402',
      rowLabel: 'A',
      seatNumber: 2,
      seatCode: 'A2',
      seatType: 'standard',
      coupleGroup: null,
      priceVnd: 95000,
    },
  ],
  concessions: [
    {
      concessionId: '77777777-7777-4777-8777-777777777701',
      code: 'COMBO_SOLO',
      name: 'Combo Solo',
      quantity: 1,
      unitPriceVnd: 89000,
      lineTotalVnd: 89000,
    },
  ],
  ticketsTotalVnd: 190000,
  concessionsTotalVnd: 89000,
  totalAmountVnd: 279000,
  qrPayload: `CVN-ABCD2345.${'a'.repeat(64)}`,
  checkedInAt: null,
  createdAt: '2026-12-25T15:00:00.000Z',
};

function renderPage(initialEntry = '/booking-lookup') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/booking-lookup" element={<BookingLookupPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('booking-lookup-utils (#40)', () => {
  it('chuẩn hóa và kiểm tra mã đặt chỗ hợp lệ / không hợp lệ', () => {
    expect(normalizeBookingCodeInput('  cvn-1234 ')).toBe('CVN-1234');
    expect(validateBookingCodeInput('  cvn-abcd2345 ')).toEqual({ valid: true, bookingCode: 'CVN-ABCD2345' });
    expect(validateBookingCodeInput('').valid).toBe(false);
    expect(validateBookingCodeInput('AB').valid).toBe(false);
    expect(validateBookingCodeInput('CVN@123').valid).toBe(false);
    expect(getBookingStatusMeta('confirmed').label).toBe('Đã xác nhận');
    expect(getBookingStatusMeta('cancelled').label).toBe('Đã hủy');
  });
});

describe('BookingLookupPage (#40)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('báo lỗi validation khi submit mã rỗng hoặc sai định dạng mà không gọi API', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng nhập mã đặt chỗ');
    expect(lookupBookingByCode).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Mã đặt chỗ/i), '!!');
    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('từ 3 đến 32 ký tự');
    expect(lookupBookingByCode).not.toHaveBeenCalled();
  });

  it('tra cứu thành công, hiển thị thông tin vé đã mask PII và cho phép sao chép mã đặt chỗ', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    lookupBookingByCode.mockResolvedValueOnce(SAMPLE_BOOKING);

    renderPage();
    await user.type(screen.getByLabelText(/Mã đặt chỗ/i), 'cvn-abcd2345');
    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));

    await waitFor(() => {
      expect(screen.getByTestId('lookup-booking-code')).toHaveTextContent('CVN-ABCD2345');
    });

    expect(lookupBookingByCode).toHaveBeenCalledWith(expect.objectContaining({ bookingCode: 'CVN-ABCD2345' }));
    expect(screen.getByText('Mai')).toBeInTheDocument();
    expect(screen.getByText('CineVN Nguyễn Văn Cừ')).toBeInTheDocument();
    expect(screen.getByText('Phòng 1')).toBeInTheDocument();
    expect(screen.getByText('A1')).toBeInTheDocument();
    expect(screen.getByText('A2')).toBeInTheDocument();
    expect(screen.getByTestId('lookup-masked-email')).toHaveTextContent('ng***n@e***.com');
    expect(screen.getByTestId('lookup-masked-phone')).toHaveTextContent('090****567');
    expect(screen.getByText('279.000 ₫')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Sao chép mã đặt chỗ/i }));
    expect(writeText).toHaveBeenCalledWith('CVN-ABCD2345');
    expect(screen.getByRole('button', { name: /Đã sao chép mã đặt chỗ/i })).toBeInTheDocument();
  });

  it('hiển thị thông báo lỗi role="alert" khi API trả 404 hoặc 429', async () => {
    const user = userEvent.setup();
    lookupBookingByCode.mockRejectedValueOnce(
      new ApiClientError('Không tìm thấy đơn đặt vé phù hợp với mã đặt chỗ', {
        status: 404,
        code: 'BOOKING_NOT_FOUND',
      }),
    );

    renderPage();
    await user.type(screen.getByLabelText(/Mã đặt chỗ/i), 'CVN-NOTFOUND');
    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Không tìm thấy đơn đặt vé phù hợp với mã đặt chỗ');
    });
  });

  it('tự động tra cứu khi mở URL có sẵn query ?code=CVN-ABCD2345', async () => {
    lookupBookingByCode.mockResolvedValueOnce(SAMPLE_BOOKING);

    renderPage('/booking-lookup?code=cvn-abcd2345');

    await waitFor(() => {
      expect(screen.getByTestId('lookup-booking-code')).toHaveTextContent('CVN-ABCD2345');
    });
    expect(lookupBookingByCode).toHaveBeenCalledWith(expect.objectContaining({ bookingCode: 'CVN-ABCD2345' }));
  });
});
