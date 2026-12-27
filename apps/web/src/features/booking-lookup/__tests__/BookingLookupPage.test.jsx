import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getBookingStatusMeta,
  normalizeBookingCodeInput,
  normalizeEmailInput,
  validateLookupFormInput,
} from '@/features/booking-lookup/booking-lookup-utils';
import { ApiClientError } from '@/lib/api-client';
import { BookingLookupPage } from '@/pages/BookingLookupPage';

vi.mock('@/features/booking-lookup/booking-lookup-api', () => ({
  lookupBookingByCode: vi.fn(),
}));

vi.mock('@/features/booking-lookup/cancel-booking-api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    cancelBookingRequest: vi.fn(),
  };
});

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,MOCK_QR_IMAGE'),
  },
}));

import { lookupBookingByCode } from '@/features/booking-lookup/booking-lookup-api';
import { canShowCancelAction, cancelBookingRequest } from '@/features/booking-lookup/cancel-booking-api';

const FUTURE_STARTS_AT = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
const FUTURE_ENDS_AT = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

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
    startsAt: FUTURE_STARTS_AT,
    endsAt: FUTURE_ENDS_AT,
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
      mutations: { retry: false },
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
  it('chuẩn hóa và kiểm tra mã đặt chỗ + email hợp lệ / không hợp lệ', () => {
    expect(normalizeBookingCodeInput('  cvn-1234 ')).toBe('CVN-1234');
    expect(normalizeEmailInput('  An@Example.COM ')).toBe('an@example.com');
    expect(validateLookupFormInput({ bookingCode: ' cvn-abcd2345 ', email: ' An@Example.com ' })).toEqual({
      valid: true,
      bookingCode: 'CVN-ABCD2345',
      email: 'an@example.com',
    });
    expect(validateLookupFormInput({ bookingCode: '', email: 'an@example.com' }).valid).toBe(false);
    expect(validateLookupFormInput({ bookingCode: 'CVN-ABCD2345', email: '' }).valid).toBe(false);
    expect(validateLookupFormInput({ bookingCode: 'CVN-ABCD2345', email: 'sai-email' }).valid).toBe(false);
    expect(getBookingStatusMeta('confirmed').label).toBe('Đã xác nhận');
    expect(getBookingStatusMeta('cancelled').label).toBe('Đã hủy');
  });

  it('canShowCancelAction ẩn nút hủy với suất đã qua hoặc còn dưới 2 giờ, hiện với suất còn >= 2 giờ (#43)', () => {
    const fixedNow = new Date('2026-12-27T10:00:00.000Z');
    const makeBooking = (startsAt, overrides = {}) => ({
      status: 'confirmed',
      checkedInAt: null,
      showtime: { startsAt },
      ...overrides,
    });

    // Suất chiếu đã qua 10 ngày trước -> ẩn
    expect(canShowCancelAction(makeBooking('2026-12-17T10:00:00.000Z'), fixedNow)).toBe(false);
    // Còn 1 giờ trước giờ chiếu -> ẩn
    expect(canShowCancelAction(makeBooking('2026-12-27T11:00:00.000Z'), fixedNow)).toBe(false);
    // Còn 3 giờ trước giờ chiếu -> hiện
    expect(canShowCancelAction(makeBooking('2026-12-27T13:00:00.000Z'), fixedNow)).toBe(true);
    // Đã soát vé hoặc đã hủy -> ẩn
    expect(
      canShowCancelAction(
        makeBooking('2026-12-27T13:00:00.000Z', { checkedInAt: '2026-12-27T09:30:00.000Z' }),
        fixedNow,
      ),
    ).toBe(false);
    expect(canShowCancelAction(makeBooking('2026-12-27T13:00:00.000Z', { status: 'cancelled' }), fixedNow)).toBe(false);
  });
});

describe('BookingLookupPage (#40)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('báo lỗi validation khi thiếu mã đặt chỗ hoặc sai email mà không gọi API', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng nhập mã đặt chỗ');
    expect(lookupBookingByCode).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Mã đặt chỗ/i), 'CVN-ABCD2345');
    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng nhập email');
    expect(lookupBookingByCode).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Email đặt vé/i), 'khong-hop-le');
    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('không đúng định dạng');
    expect(lookupBookingByCode).not.toHaveBeenCalled();
  });

  it('tra cứu thành công qua POST, hiển thị ảnh mã QR, thông tin đã mask PII và cho phép sao chép mã', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    lookupBookingByCode.mockResolvedValueOnce(SAMPLE_BOOKING);

    renderPage();
    await user.type(screen.getByLabelText(/Mã đặt chỗ/i), 'cvn-abcd2345');
    await user.type(screen.getByLabelText(/Email đặt vé/i), 'NguyenVanAn@Example.COM');
    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));

    await waitFor(() => {
      expect(screen.getByTestId('lookup-booking-code')).toHaveTextContent('CVN-ABCD2345');
    });

    expect(lookupBookingByCode).toHaveBeenCalledWith({
      bookingCode: 'CVN-ABCD2345',
      email: 'nguyenvanan@example.com',
    });
    expect(await screen.findByTestId('lookup-qr-image')).toHaveAttribute('src', 'data:image/png;base64,MOCK_QR_IMAGE');
    expect(screen.getByText('Mai')).toBeInTheDocument();
    expect(screen.getByText('CineVN Nguyễn Văn Cừ')).toBeInTheDocument();
    expect(screen.getByTestId('lookup-masked-email')).toHaveTextContent('ng***n@e***.com');
    expect(screen.getByTestId('lookup-masked-phone')).toHaveTextContent('090****567');
    expect(screen.getByText('279.000 ₫')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Sao chép mã đặt chỗ/i }));
    expect(writeText).toHaveBeenCalledWith('CVN-ABCD2345');
    expect(screen.getByRole('button', { name: /Đã sao chép mã đặt chỗ/i })).toBeInTheDocument();
  });

  it('hiển thị thông báo lỗi role="alert" khi đúng mã nhưng sai email (404)', async () => {
    const user = userEvent.setup();
    lookupBookingByCode.mockRejectedValueOnce(
      new ApiClientError('Không tìm thấy đơn đặt vé phù hợp với mã đặt chỗ và email', {
        status: 404,
        code: 'BOOKING_NOT_FOUND',
      }),
    );

    renderPage();
    await user.type(screen.getByLabelText(/Mã đặt chỗ/i), 'CVN-ABCD2345');
    await user.type(screen.getByLabelText(/Email đặt vé/i), 'sai@example.com');
    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Không tìm thấy đơn đặt vé phù hợp với mã đặt chỗ và email');
    });
  });

  it('chỉ điền sẵn mã đặt chỗ từ ?code=... và không tự gửi khi chưa nhập email', () => {
    renderPage('/booking-lookup?code=cvn-abcd2345');

    expect(screen.getByLabelText(/Mã đặt chỗ/i)).toHaveValue('CVN-ABCD2345');
    expect(screen.getByLabelText(/Email đặt vé/i)).toHaveValue('');
    expect(lookupBookingByCode).not.toHaveBeenCalled();
  });

  it('mở hộp thoại xác nhận hủy vé cho Guest và cập nhật trạng thái Đã hủy sau khi xác nhận (#43)', async () => {
    const user = userEvent.setup();
    lookupBookingByCode.mockResolvedValueOnce(SAMPLE_BOOKING);
    cancelBookingRequest.mockResolvedValueOnce({
      bookingCode: 'CVN-ABCD2345',
      status: 'cancelled',
      refundAmountVnd: 279000,
      refunded: true,
      refundStatus: 'refunded',
      releasedSeatCount: 2,
      cancelledAt: '2026-12-26T10:00:00.000Z',
    });

    renderPage();
    await user.type(screen.getByLabelText(/Mã đặt chỗ/i), 'CVN-ABCD2345');
    await user.type(screen.getByLabelText(/Email đặt vé/i), 'nguyenvanan@example.com');
    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));

    const cancelBtn = await screen.findByRole('button', { name: /Hủy vé & Hoàn tiền/i });
    await user.click(cancelBtn);

    expect(await screen.findByText(/Xác nhận hủy vé/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Lý do hủy vé/i), 'Bận việc');
    await user.click(screen.getByRole('button', { name: 'Xác nhận hủy & Hoàn tiền' }));

    await waitFor(() => {
      expect(cancelBookingRequest).toHaveBeenCalledWith({
        bookingCode: 'CVN-ABCD2345',
        email: 'nguyenvanan@example.com',
        reason: 'Bận việc',
      });
    });

    expect(await screen.findByRole('status')).toHaveTextContent(/Đã hủy vé/i);
    expect(screen.queryByRole('button', { name: /Hủy vé & Hoàn tiền/i })).not.toBeInTheDocument();
  });

  it('hiển thị lỗi trong hộp thoại hủy vé khi server từ chối hủy sát giờ chiếu (409)', async () => {
    const user = userEvent.setup();
    lookupBookingByCode.mockResolvedValueOnce(SAMPLE_BOOKING);
    cancelBookingRequest.mockRejectedValueOnce(
      new ApiClientError('Chỉ được hủy vé trước giờ chiếu tối thiểu 2 giờ', {
        status: 409,
        code: 'BOOKING_CANCEL_CUTOFF_PASSED',
      }),
    );

    renderPage();
    await user.type(screen.getByLabelText(/Mã đặt chỗ/i), 'CVN-ABCD2345');
    await user.type(screen.getByLabelText(/Email đặt vé/i), 'nguyenvanan@example.com');
    await user.click(screen.getByRole('button', { name: /Tra cứu vé/i }));

    await user.click(await screen.findByRole('button', { name: /Hủy vé & Hoàn tiền/i }));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận hủy & Hoàn tiền' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Chỉ được hủy vé trước giờ chiếu tối thiểu 2 giờ');
  });
});
