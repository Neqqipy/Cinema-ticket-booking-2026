import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { AuthStoreContext } from '@/features/auth/auth-context';
import { createAuthStore } from '@/features/auth/auth-store';
import { BookingProvider } from '@/features/booking/BookingProvider';
import { resolvePaymentCheckoutUrl, sanitizeBookingErrorMessage } from '@/features/booking/checkout-api';
import { BookingResultCard } from '@/features/booking/BookingResultCard';
import { BookingCheckoutPage } from '@/pages/BookingCheckoutPage';

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn(async () => 'data:image/png;base64,MOCK_QR'),
  },
}));

const SHOWTIME_ID = '55555555-5555-4555-8555-555555555501';
const SEAT_1 = '33333333-3333-4333-8333-333333333301';
const SEAT_2 = '33333333-3333-4333-8333-333333333302';
const CONCESSION_ID = '77777777-7777-4777-8777-777777777701';
const HOLD_TOKEN = '9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d';

const SAMPLE_CONCESSIONS = [
  {
    id: CONCESSION_ID,
    code: 'COMBO_SOLO',
    name: 'Combo Solo',
    description: '1 Bắp Lớn + 1 Nước Lớn',
    priceVnd: 89000,
    imageUrl: null,
    isAvailable: true,
  },
];

const SAMPLE_PRICING_RULES = [
  {
    id: '66666666-6666-4666-8666-666666666601',
    format: '2D',
    seatType: 'standard',
    dayType: 'weekday',
    timeSlot: 'evening',
    startTime: '00:00:00',
    endTime: '24:00:00',
    priceVnd: 95000,
    priority: 0,
    isActive: true,
  },
  {
    id: '66666666-6666-4666-8666-666666666602',
    format: '2D',
    seatType: 'standard',
    dayType: 'weekend',
    timeSlot: 'evening',
    startTime: '00:00:00',
    endTime: '24:00:00',
    priceVnd: 95000,
    priority: 0,
    isActive: true,
  },
];

function createActiveBookingState({ expiresAt } = {}) {
  return {
    showtime: {
      id: SHOWTIME_ID,
      format: '2D',
      startsAt: '2026-12-26T12:00:00.000Z',
      status: 'on_sale',
    },
    selectedSeats: [
      { id: SEAT_1, code: 'A1', seatType: 'standard', coupleGroup: null, priceVnd: 0 },
      { id: SEAT_2, code: 'A2', seatType: 'standard', coupleGroup: null, priceVnd: 0 },
    ],
    hold: {
      holdToken: HOLD_TOKEN,
      showtimeId: SHOWTIME_ID,
      expiresAt: expiresAt ?? new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      seatIds: [SEAT_1, SEAT_2],
    },
  };
}

function createJsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function renderCheckoutPage({ initialBookingState, user = null } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const store = createAuthStore(user ? { user, accessToken: 'valid.customer.jwt' } : null);

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthStoreContext.Provider value={store}>
          <BookingProvider user={user} initialState={initialBookingState}>
            <MemoryRouter initialEntries={[`/showtimes/${SHOWTIME_ID}/checkout`]}>
              <Routes>
                <Route path="/showtimes/:showtimeId/checkout" element={<BookingCheckoutPage />} />
                <Route path="/showtimes/:showtimeId/seats" element={<div>Trang sơ đồ ghế</div>} />
                <Route path="/booking-lookup" element={<div>Trang tra cứu vé</div>} />
              </Routes>
            </MemoryRouter>
          </BookingProvider>
        </AuthStoreContext.Provider>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('checkout-api helpers', () => {
  it('resolvePaymentCheckoutUrl ghép đúng origin và chặn giao thức nguy hiểm / open redirect', () => {
    expect(resolvePaymentCheckoutUrl('/checkout/123?token=abc')).toBe('http://localhost:3001/checkout/123?token=abc');
    expect(resolvePaymentCheckoutUrl('javascript:alert(1)')).toBeNull();
    expect(resolvePaymentCheckoutUrl('//evil.example/phish')).toBeNull();
    expect(resolvePaymentCheckoutUrl('https://evil.example/phish')).toBeNull();
    expect(resolvePaymentCheckoutUrl('')).toBeNull();
  });

  it('sanitizeBookingErrorMessage loại bỏ mã quy tắc nội bộ BR-xx', () => {
    expect(sanitizeBookingErrorMessage('BR-01 Ghế không hợp lệ (BR-05)')).toBe('Ghế không hợp lệ');
  });
});

describe('BookingCheckoutPage (#37)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hiển thị màn hình khôi phục rõ ràng khi F5 hoặc vào thẳng URL chưa có phiên giữ ghế', () => {
    renderCheckoutPage({ initialBookingState: undefined });

    expect(screen.getByText(/Phiên giữ ghế đã hết hạn hoặc bị làm mới/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Quay lại sơ đồ ghế/i })).toHaveAttribute(
      'href',
      `/showtimes/${SHOWTIME_ID}/seats`,
    );
  });

  it('khóa nút thanh toán và cảnh báo khi phiên giữ ghế đã hết hạn TTL', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/concessions')) return createJsonResponse({ data: SAMPLE_CONCESSIONS });
      if (String(url).includes('/pricing-rules')) return createJsonResponse({ data: SAMPLE_PRICING_RULES });
      return createJsonResponse({ data: null });
    });

    renderCheckoutPage({
      initialBookingState: createActiveBookingState({
        expiresAt: new Date(Date.now() - 5000).toISOString(),
      }),
    });

    expect(screen.getByRole('alert')).toHaveTextContent(/Hết thời gian giữ ghế/i);
    expect(screen.getByRole('button', { name: /Xác nhận đặt vé/i })).toBeDisabled();
  });

  it('Customer tự điền thông tin, chọn combo bắp nước cập nhật tổng tiền và nhận màn hình vé QR sau khi đặt', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
      const target = String(url);
      if (target.includes('/concessions')) return createJsonResponse({ data: SAMPLE_CONCESSIONS });
      if (target.includes('/pricing-rules')) return createJsonResponse({ data: SAMPLE_PRICING_RULES });
      if (target.includes('/bookings') && options?.method === 'POST') {
        expect(options.headers.get('X-Hold-Token')).toBe(HOLD_TOKEN);
        expect(options.headers.get('Authorization')).toBe('Bearer valid.customer.jwt');
        const sent = JSON.parse(options.body);
        expect(sent.concessions).toEqual([{ concessionId: CONCESSION_ID, quantity: 1 }]);
        expect(sent.customer.email).toBe('an@example.com');
        return createJsonResponse(
          {
            data: {
              id: '88888888-8888-4888-8888-888888888801',
              bookingCode: 'CVN-7K9P2M4X',
              userId: '11111111-1111-4111-8111-111111111111',
              showtimeId: SHOWTIME_ID,
              customerName: 'Nguyễn Văn An',
              customerEmail: 'an@example.com',
              customerPhone: '0901234567',
              status: 'pending_payment',
              tickets: [
                { seatId: SEAT_1, rowLabel: 'A', seatNumber: 1, seatCode: 'A1', seatType: 'standard', priceVnd: 95000 },
                { seatId: SEAT_2, rowLabel: 'A', seatNumber: 2, seatCode: 'A2', seatType: 'standard', priceVnd: 95000 },
              ],
              concessions: [
                {
                  concessionId: CONCESSION_ID,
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
              payment: {
                id: '99999999-9999-4999-8999-999999999901',
                status: 'pending',
                amountVnd: 279000,
                checkoutUrl: '/checkout/99999999-9999-4999-8999-999999999901?token=signed-jwt',
              },
              createdAt: '2026-12-26T02:00:00.000Z',
            },
          },
          201,
        );
      }
      return createJsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderCheckoutPage({
      initialBookingState: createActiveBookingState(),
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        fullName: 'Nguyễn Văn An',
        email: 'an@example.com',
        phone: '0901234567',
        role: 'customer',
      },
    });

    expect(screen.getByLabelText(/Họ và tên/i)).toHaveValue('Nguyễn Văn An');
    expect(screen.getByLabelText(/Email nhận vé/i)).toHaveValue('an@example.com');

    const plusBtn = await screen.findByRole('button', { name: /Tăng số lượng Combo Solo/i });
    await user.click(plusBtn);

    await waitFor(() => {
      expect(screen.getByText(/279\.000/)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Xác nhận đặt vé/i }));
    expect(await screen.findByText(/Xác nhận thanh toán\?/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Đồng ý thanh toán/i }));

    expect(await screen.findByTestId('booking-code')).toHaveTextContent('CVN-7K9P2M4X');
    expect(screen.getByText('Mã QR thanh toán')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mở cổng thanh toán ngay/i })).toHaveAttribute(
      'href',
      'http://localhost:3001/checkout/99999999-9999-4999-8999-999999999901?token=signed-jwt',
    );

    await user.click(screen.getByRole('button', { name: /Phóng to QR/i }));
    expect(await screen.findByRole('button', { name: /Đóng mã QR/i })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalled();
  });

  it('Guest Checkout kiểm chứng lỗi form inline và hiển thị lỗi server (502) không lộ mã nội bộ', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
      const target = String(url);
      if (target.includes('/concessions')) return createJsonResponse({ data: [] });
      if (target.includes('/pricing-rules')) return createJsonResponse({ data: SAMPLE_PRICING_RULES });
      if (target.includes('/bookings') && options?.method === 'POST') {
        return createJsonResponse(
          {
            error: { code: 'PAYMENT_SERVICE_UNAVAILABLE', message: 'BR-09 Không thể kết nối cổng thanh toán lúc này' },
          },
          502,
        );
      }
      return createJsonResponse({ data: null });
    });

    renderCheckoutPage({ initialBookingState: createActiveBookingState() });

    // Submit rỗng -> hiển thị lỗi kiểm chứng Zod inline
    await user.click(screen.getByRole('button', { name: /Xác nhận đặt vé/i }));
    expect(await screen.findByText(/Họ tên tối thiểu 2 ký tự/i)).toBeInTheDocument();

    // Nhập đầy đủ thông tin Guest hợp lệ -> xác nhận popup -> gặp 502 từ server -> tự xóa hold và chuyển màn hình khôi phục
    await user.type(screen.getByLabelText(/Họ và tên/i), 'Trần Khách Vãng Lai');
    await user.type(screen.getByLabelText(/Email nhận vé/i), 'guest@example.com');
    await user.click(screen.getByRole('button', { name: /Xác nhận đặt vé/i }));
    await user.click(await screen.findByRole('button', { name: /Đồng ý thanh toán/i }));

    const alerts = await screen.findAllByText(/Không thể kết nối cổng thanh toán lúc này/i);
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0].textContent).not.toContain('BR-09');
    expect(screen.getByRole('link', { name: /Quay lại sơ đồ ghế/i })).toHaveAttribute(
      'href',
      `/showtimes/${SHOWTIME_ID}/seats`,
    );
    expect(screen.queryByRole('button', { name: /Xác nhận đặt vé/i })).not.toBeInTheDocument();
  });

  it('không hiển thị 0 ₫ khi API bảng giá lỗi mà hiển thị tạm tính ở bước thanh toán', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/concessions')) return createJsonResponse({ data: [] });
      if (String(url).includes('/pricing-rules')) {
        return createJsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'Lỗi bảng giá' } }, 500);
      }
      return createJsonResponse({ data: null });
    });

    renderCheckoutPage({ initialBookingState: createActiveBookingState() });

    const placeholders = await screen.findAllByText('Tạm tính ở bước thanh toán');
    expect(placeholders.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: /Thử tải lại bảng giá/i })).toBeInTheDocument();
  });

  it('kiểm chứng biểu mẫu Guest (email sai, SĐT sai) và không gọi API đặt vé khi dữ liệu không hợp lệ', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/concessions')) return createJsonResponse({ data: SAMPLE_CONCESSIONS });
      if (String(url).includes('/pricing-rules')) return createJsonResponse({ data: SAMPLE_PRICING_RULES });
      return createJsonResponse({ data: null });
    });

    renderCheckoutPage({ initialBookingState: createActiveBookingState() });

    await user.type(screen.getByLabelText(/Họ và tên/i), '   ');
    await user.type(screen.getByLabelText(/Email nhận vé/i), 'khong-phai-email');
    await user.type(screen.getByLabelText(/Số điện thoại/i), '12345');
    await user.click(screen.getByRole('button', { name: /Xác nhận đặt vé/i }));

    expect(await screen.findByText(/Họ tên tối thiểu 2 ký tự/i)).toBeInTheDocument();
    expect(screen.getByText(/Email không hợp lệ/i)).toBeInTheDocument();
    expect(screen.getByText(/Số điện thoại không hợp lệ/i)).toBeInTheDocument();

    const bookingPostCalls = fetchMock.mock.calls.filter(
      ([url, options]) => String(url).includes('/bookings') && options?.method === 'POST',
    );
    expect(bookingPostCalls).toHaveLength(0);
  });

  it('hiển thị lỗi từ server 422 VALIDATION_ERROR và hỗ trợ tăng/giảm combo bắp nước về 0', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
      const target = String(url);
      if (target.includes('/concessions')) return createJsonResponse({ data: SAMPLE_CONCESSIONS });
      if (target.includes('/pricing-rules')) return createJsonResponse({ data: SAMPLE_PRICING_RULES });
      if (target.includes('/bookings') && options?.method === 'POST') {
        return createJsonResponse(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Dữ liệu đặt vé không hợp lệ',
              details: [{ field: 'customer.email', message: 'Email không được chấp nhận bởi máy chủ' }],
            },
          },
          422,
        );
      }
      return createJsonResponse({ data: null });
    });

    renderCheckoutPage({ initialBookingState: createActiveBookingState() });

    const plusBtn = await screen.findByRole('button', { name: /Tăng số lượng Combo Solo/i });
    await user.click(plusBtn);
    await waitFor(() => {
      expect(screen.getByText(/279\.000/)).toBeInTheDocument();
    });

    const minusBtn = screen.getByRole('button', { name: /Giảm số lượng Combo Solo/i });
    await user.click(minusBtn);
    await waitFor(() => {
      expect(screen.queryByText(/279\.000/)).not.toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/Họ và tên/i), 'Nguyễn Văn Khách');
    await user.type(screen.getByLabelText(/Email nhận vé/i), 'khach@example.com');
    await user.click(screen.getByRole('button', { name: /Xác nhận đặt vé/i }));
    await user.click(await screen.findByRole('button', { name: /Đồng ý thanh toán/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Dữ liệu đặt vé không hợp lệ/i).length).toBeGreaterThan(0);
    });
  });

  it('hiển thị lỗi 409 HOLD_EXPIRED_OR_INVALID từ server rõ ràng khi phiên giữ ghế hết hạn lúc xác nhận', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
      const target = String(url);
      if (target.includes('/concessions')) return createJsonResponse({ data: [] });
      if (target.includes('/pricing-rules')) return createJsonResponse({ data: SAMPLE_PRICING_RULES });
      if (target.includes('/bookings') && options?.method === 'POST') {
        return createJsonResponse(
          {
            error: {
              code: 'HOLD_EXPIRED_OR_INVALID',
              message: 'Phiên giữ ghế đã hết hạn, vui lòng chọn lại ghế',
            },
          },
          409,
        );
      }
      return createJsonResponse({ data: null });
    });

    renderCheckoutPage({ initialBookingState: createActiveBookingState() });

    await user.type(screen.getByLabelText(/Họ và tên/i), 'Lê Minh Tú');
    await user.type(screen.getByLabelText(/Email nhận vé/i), 'tu@example.com');
    await user.click(screen.getByRole('button', { name: /Xác nhận đặt vé/i }));
    await user.click(await screen.findByRole('button', { name: /Đồng ý thanh toán/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Phiên giữ ghế đã hết hạn, vui lòng chọn lại ghế/i).length).toBeGreaterThan(0);
    });
  });

  it('BookingResultCard ẩn QR thanh toán khi đơn chuyển sang expired và hiển thị Vé tham dự khi confirmed', async () => {
    const user = userEvent.setup();
    const baseBooking = {
      bookingCode: 'CVN-TEST1234',
      status: 'pending_payment',
      customerName: 'Nguyễn Văn An',
      customerEmail: 'an@example.com',
      totalAmountVnd: 190000,
      tickets: [{ seatCode: 'A1' }, { seatCode: 'A2' }],
      concessions: [],
      payment: { checkoutUrl: 'http://localhost:3001/checkout/tx-1?token=abc' },
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      createJsonResponse({ data: { ...baseBooking, status: 'expired' } }),
    );

    const { unmount } = render(
      <MemoryRouter>
        <BookingResultCard booking={baseBooking} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Mã QR thanh toán')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Kiểm tra thanh toán/i }));

    expect(await screen.findByText('Đơn đặt vé đã hết hạn')).toBeInTheDocument();
    expect(screen.getByText('Đã hết hạn')).toBeInTheDocument();
    expect(screen.queryByText('Mã QR thanh toán')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Mở cổng thanh toán ngay/i })).not.toBeInTheDocument();
    unmount();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      createJsonResponse({ data: { ...baseBooking, status: 'confirmed', qrPayload: 'CINEVN:CVN-TEST1234' } }),
    );

    render(
      <MemoryRouter>
        <BookingResultCard booking={baseBooking} />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /Kiểm tra thanh toán/i }));

    expect(await screen.findByText('Thanh toán thành công')).toBeInTheDocument();
    expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
    expect(screen.getByText('Vé tham dự')).toBeInTheDocument();
    expect(screen.queryByText(/Vui lòng mở cổng thanh toán/i)).not.toBeInTheDocument();
  });

  it('BookingResultCard hiện thông báo khi kiểm tra bị 429, tự chạy lại sau 60 giây và chuyển sang Thanh toán thành công', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const baseBooking = {
      bookingCode: 'CVN-RATE4290',
      status: 'pending_payment',
      customerName: 'Nguyễn Văn An',
      customerEmail: 'an@example.com',
      totalAmountVnd: 190000,
      tickets: [{ seatCode: 'A1' }],
      concessions: [],
      payment: { checkoutUrl: 'http://localhost:3001/checkout/tx-429?token=abc' },
    };

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(createJsonResponse({ error: { code: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu' } }, 429))
      .mockResolvedValueOnce(
        createJsonResponse({ data: { ...baseBooking, status: 'confirmed', qrPayload: 'CINEVN:CVN-RATE4290' } }),
      );

    try {
      render(
        <MemoryRouter>
          <BookingResultCard booking={baseBooking} />
        </MemoryRouter>,
      );

      await user.click(screen.getByRole('button', { name: /Kiểm tra thanh toán/i }));

      expect(await screen.findByRole('alert')).toHaveTextContent(/Chưa kiểm tra được trạng thái thanh toán/i);
      expect(screen.getByText('Chờ hoàn tất thanh toán')).toBeInTheDocument();
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Trong thời gian nghỉ 60s không gọi polling 15s
      await vi.advanceTimersByTimeAsync(45_000);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Đủ 60s tự gọi lại và nhận trạng thái confirmed -> Thanh toán thành công
      await vi.advanceTimersByTimeAsync(15_500);
      expect(await screen.findByText('Thanh toán thành công')).toBeInTheDocument();
      expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
