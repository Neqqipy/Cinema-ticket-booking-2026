import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { createAuthStore } from '@/features/auth/auth-store';
import { BookingProvider } from '@/features/booking/BookingProvider';
import { SeatMap } from '@/features/booking/SeatMap';
import { SeatMapApiError, createSeatHold } from '@/features/booking/seat-map-api';
import { SeatSelectionPage } from '@/pages/SeatSelectionPage';

const SHOWTIME_ID = '55555555-5555-4555-8555-555555555501';

function buildSampleSeats() {
  return [
    // Cố tình đặt lộn xộn thứ tự để kiểm tra chuẩn hóa & sort theo (rowLabel, seatNumber)
    {
      id: 'A4',
      rowLabel: 'A',
      seatNumber: 4,
      seatType: 'standard',
      coupleGroup: null,
      isActive: true,
      status: 'booked',
      heldByMe: false,
    },
    {
      id: 'A1',
      rowLabel: 'A',
      seatNumber: 1,
      seatType: 'standard',
      coupleGroup: null,
      isActive: true,
      status: 'available',
      heldByMe: false,
    },
    {
      id: 'A3',
      rowLabel: 'A',
      seatNumber: 3,
      seatType: 'standard',
      coupleGroup: null,
      isActive: true,
      status: 'available',
      heldByMe: false,
    },
    {
      id: 'A2',
      rowLabel: 'A',
      seatNumber: 2,
      seatType: 'standard',
      coupleGroup: null,
      isActive: true,
      status: 'available',
      heldByMe: false,
    },
    {
      id: 'B1',
      rowLabel: 'B',
      seatNumber: 1,
      seatType: 'vip',
      coupleGroup: null,
      isActive: true,
      status: 'available',
      heldByMe: false,
    },
    {
      id: 'B2',
      rowLabel: 'B',
      seatNumber: 2,
      seatType: 'vip',
      coupleGroup: null,
      isActive: true,
      status: 'held',
      heldByMe: false,
    },
    {
      id: 'B3',
      rowLabel: 'B',
      seatNumber: 3,
      seatType: 'vip',
      coupleGroup: null,
      isActive: true,
      status: 'held',
      heldByMe: true,
    },
    {
      id: 'B4',
      rowLabel: 'B',
      seatNumber: 4,
      seatType: 'vip',
      coupleGroup: null,
      isActive: false,
      status: 'unavailable',
      heldByMe: false,
    },
    {
      id: 'H1',
      rowLabel: 'H',
      seatNumber: 1,
      seatType: 'couple',
      coupleGroup: ' H-01 ',
      isActive: true,
      status: 'available',
      heldByMe: false,
    },
    {
      id: 'H2',
      rowLabel: 'H',
      seatNumber: 2,
      seatType: 'couple',
      coupleGroup: 'H-01',
      isActive: true,
      status: 'available',
      heldByMe: false,
    },
    {
      id: 'H3',
      rowLabel: 'H',
      seatNumber: 3,
      seatType: 'couple',
      coupleGroup: 'H-02',
      isActive: true,
      status: 'available',
      heldByMe: false,
    },
    {
      id: 'H4',
      rowLabel: 'H',
      seatNumber: 4,
      seatType: 'couple',
      coupleGroup: 'H-02',
      isActive: true,
      status: 'available',
      heldByMe: false,
    },
  ];
}

function StatefulSeatMap({ seats = buildSampleSeats(), initialSelected = [], maxSeatsPerSelection }) {
  const [selected, setSelected] = useState(initialSelected);
  return (
    <SeatMap
      seats={seats}
      selectedSeatIds={selected}
      onSelectionChange={setSelected}
      maxSeatsPerSelection={maxSeatsPerSelection}
    />
  );
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('SeatMap component (Task #23)', () => {
  it('hiển thị màn hình chiếu, chú giải 7 trạng thái, sắp xếp chuẩn sơ đồ ghế và chuẩn hóa coupleGroup', () => {
    render(<StatefulSeatMap />);

    expect(screen.getByText(/màn hình chiếu/i)).toBeInTheDocument();
    const legend = screen.getByRole('list', { name: /chú giải trạng thái ghế/i });
    for (const label of ['Ghế thường', 'Ghế VIP', 'Ghế đôi', 'Đang chọn', 'Đang giữ', 'Đã bán', 'Bảo trì']) {
      expect(within(legend).getByText(label)).toBeInTheDocument();
    }

    const rowA = screen.getByRole('row', { name: 'Hàng A' });
    const rowAButtons = within(rowA).getAllByRole('button');
    expect(rowAButtons.map((btn) => btn.getAttribute('data-seat-code'))).toEqual(['A1', 'A2', 'A3', 'A4']);

    expect(screen.getByRole('button', { name: 'Ghế B1, Ghế VIP, Còn trống' })).toHaveAttribute(
      'data-seat-state',
      'vip',
    );
    expect(screen.getByRole('button', { name: 'Ghế B2, Ghế VIP, Đang giữ bởi người khác' })).toHaveAttribute(
      'data-seat-state',
      'held',
    );
    expect(screen.getByRole('button', { name: 'Ghế A4, Ghế thường, Đã bán' })).toHaveAttribute(
      'data-seat-state',
      'booked',
    );
    expect(screen.getByRole('button', { name: 'Ghế B4, Ghế VIP, Bảo trì' })).toHaveAttribute(
      'data-seat-state',
      'unavailable',
    );
  });

  it('click ghế đôi tự chọn và bỏ đồng thời cả cặp 2 ghế', async () => {
    const user = userEvent.setup();
    render(<StatefulSeatMap />);

    const h1 = screen.getByRole('button', { name: 'Ghế H1, Ghế đôi, Còn trống' });
    const h2 = screen.getByRole('button', { name: 'Ghế H2, Ghế đôi, Còn trống' });

    await user.click(h1);
    expect(h1).toHaveAttribute('aria-pressed', 'true');
    expect(h2).toHaveAttribute('aria-pressed', 'true');

    await user.click(h2);
    expect(h1).toHaveAttribute('aria-pressed', 'false');
    expect(h2).toHaveAttribute('aria-pressed', 'false');
  });

  it('báo lỗi ghế lẻ BR-01 ngay lập tức trong vùng role="alert"', async () => {
    const user = userEvent.setup();
    render(<StatefulSeatMap />);

    // Chọn A2 để trống đúng 1 ghế lẻ A1 ở đầu hàng
    await user.click(screen.getByRole('button', { name: 'Ghế A2, Ghế thường, Còn trống' }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/không được để trống 1 ghế lẻ A1/i);

    // Chọn thêm A1 và A3 (lấp trọn đoạn A1..A3 trước ghế A4 đã bán) thì hết vi phạm và ẩn cảnh báo
    await user.click(screen.getByRole('button', { name: 'Ghế A1, Ghế thường, Còn trống' }));
    await user.click(screen.getByRole('button', { name: 'Ghế A3, Ghế thường, Còn trống' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('chặn chọn ghế đã bán, đang giữ bởi người khác, bảo trì nhưng vẫn cho phép thao tác ghế heldByMe', async () => {
    const user = userEvent.setup();
    render(<StatefulSeatMap />);

    const bookedSeat = screen.getByRole('button', { name: 'Ghế A4, Ghế thường, Đã bán' });
    const otherHeldSeat = screen.getByRole('button', { name: 'Ghế B2, Ghế VIP, Đang giữ bởi người khác' });
    const unavailableSeat = screen.getByRole('button', { name: 'Ghế B4, Ghế VIP, Bảo trì' });
    const myHeldSeat = screen.getByRole('button', { name: 'Ghế B3, Ghế VIP, Còn trống' });

    await user.click(bookedSeat);
    await user.click(otherHeldSeat);
    await user.click(unavailableSeat);
    expect(bookedSeat).toHaveAttribute('aria-disabled', 'true');
    expect(otherHeldSeat).toHaveAttribute('aria-disabled', 'true');
    expect(unavailableSeat).toHaveAttribute('aria-disabled', 'true');

    await user.click(myHeldSeat);
    expect(myHeldSeat).toHaveAttribute('aria-pressed', 'true');
  });

  it('hỗ trợ điều hướng bàn phím (Arrow*, Home, End) và chọn ghế bằng Enter/Space', async () => {
    const user = userEvent.setup();
    render(<StatefulSeatMap />);

    const a1 = screen.getByRole('button', { name: 'Ghế A1, Ghế thường, Còn trống' });
    const a2 = screen.getByRole('button', { name: 'Ghế A2, Ghế thường, Còn trống' });
    const a4 = screen.getByRole('button', { name: 'Ghế A4, Ghế thường, Đã bán' });
    const b2 = screen.getByRole('button', { name: 'Ghế B2, Ghế VIP, Đang giữ bởi người khác' });

    act(() => {
      a1.focus();
    });
    expect(a1).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(a2).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(b2).toHaveFocus();

    await user.keyboard('{ArrowUp}{End}');
    expect(a4).toHaveFocus();

    await user.keyboard('{Home}');
    expect(a1).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(a1).toHaveAttribute('aria-pressed', 'true');

    await user.keyboard(' ');
    expect(a1).toHaveAttribute('aria-pressed', 'false');
  });

  it('báo cảnh báo tiếng Việt trong role="alert" khi chọn vượt quá maxSeats và ẩn khi bỏ chọn bớt', async () => {
    const user = userEvent.setup();
    render(<StatefulSeatMap maxSeatsPerSelection={2} />);

    const a1 = screen.getByRole('button', { name: 'Ghế A1, Ghế thường, Còn trống' });
    const a2 = screen.getByRole('button', { name: 'Ghế A2, Ghế thường, Còn trống' });
    const a3 = screen.getByRole('button', { name: 'Ghế A3, Ghế thường, Còn trống' });

    await user.click(a1);
    await user.click(a2);
    await user.click(a3);

    expect(a1).toHaveAttribute('aria-pressed', 'true');
    expect(a2).toHaveAttribute('aria-pressed', 'true');
    expect(a3).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(/tối đa 2 ghế/i);

    await user.click(a1);
    expect(a1).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('alert')).not.toHaveTextContent(/tối đa 2 ghế/i);
  });
});

describe('SeatSelectionPage & seat-map-api (đồng bộ polling & giữ/nhả ghế)', () => {
  it('tự đồng bộ trạng thái ghế khi polling cập nhật tab khác vừa giữ ghế và hỗ trợ giữ/nhả ghế', async () => {
    const user = userEvent.setup();
    let seatsState = [
      {
        id: 'A1',
        rowLabel: 'A',
        seatNumber: 1,
        seatType: 'standard',
        coupleGroup: null,
        isActive: true,
        status: 'available',
        heldByMe: false,
        holdExpiresAt: null,
      },
      {
        id: 'A2',
        rowLabel: 'A',
        seatNumber: 2,
        seatType: 'standard',
        coupleGroup: null,
        isActive: true,
        status: 'available',
        heldByMe: false,
        holdExpiresAt: null,
      },
      {
        id: 'A3',
        rowLabel: 'A',
        seatNumber: 3,
        seatType: 'standard',
        coupleGroup: null,
        isActive: true,
        status: 'available',
        heldByMe: false,
        holdExpiresAt: null,
      },
    ];

    const fetchMock = vi.fn(async (url, init) => {
      if (String(url).includes('/seats')) {
        return jsonResponse({
          data: {
            showtimeId: SHOWTIME_ID,
            auditoriumId: '22222222-2222-4222-8222-222222222201',
            format: '2D',
            startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            status: 'on_sale',
            summary: { total: 3, available: 3, held: 0, booked: 0, unavailable: 0 },
            seats: seatsState,
          },
        });
      }
      if (init?.method === 'POST' && String(url).endsWith('/holds')) {
        return jsonResponse(
          {
            data: {
              holdToken: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
              showtimeId: SHOWTIME_ID,
              seatIds: ['A1'],
              expiresAt: new Date(Date.now() + 7 * 60 * 1000).toISOString(),
              ttlSeconds: 420,
            },
          },
          201,
        );
      }
      if (init?.method === 'DELETE' && String(url).includes('/holds/')) {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={[`/showtimes/${SHOWTIME_ID}/seats`]}>
        <QueryClientProvider client={queryClient}>
          <BookingProvider>
            <SeatSelectionPage showtimeId={SHOWTIME_ID} pollIntervalMs={false} fetchImpl={fetchMock} />
          </BookingProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    const seatA1 = await screen.findByRole('button', { name: 'Ghế A1, Ghế thường, Còn trống' });
    await user.click(seatA1);

    // Giả lập tab 2 vừa giữ ghế A1 -> bấm Làm mới (tương đương vòng polling tiếp theo)
    seatsState = seatsState.map((s) => (s.id === 'A1' ? { ...s, status: 'held', heldByMe: false } : s));
    await user.click(screen.getByRole('button', { name: /làm mới/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Ghế A1, Ghế thường, Đang giữ bởi người khác' })).toHaveAttribute(
        'data-seat-state',
        'held',
      );
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/Ghế A1 vừa được người khác giữ/i);

    // Chọn đủ A2-A3 (lấp trọn đoạn còn lại sau ghế A1 đang bị giữ) rồi bấm Giữ ghế -> hiện đếm ngược TTL và nút Hủy giữ ghế
    await user.click(screen.getByRole('button', { name: 'Ghế A2, Ghế thường, Còn trống' }));
    await user.click(screen.getByRole('button', { name: 'Ghế A3, Ghế thường, Còn trống' }));
    await user.click(screen.getByRole('button', { name: /giữ ghế đã chọn/i }));

    await waitFor(() => {
      expect(screen.getByText(/giữ ghế còn/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /hủy giữ ghế/i }));
    await waitFor(() => {
      expect(screen.queryByText(/giữ ghế còn/i)).not.toBeInTheDocument();
    });
  });

  it('createSeatHold tự thử lại tối đa 1 lần không kèm holdToken khi gặp 409 HOLD_SESSION_NOT_FOUND', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: 'HOLD_SESSION_NOT_FOUND', message: 'Phiên giữ ghế đã hết hạn' } }, 409),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            data: {
              holdToken: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
              showtimeId: SHOWTIME_ID,
              seatIds: ['A1'],
              expiresAt: '2026-12-25T12:07:00.000Z',
              ttlSeconds: 420,
            },
          },
          201,
        ),
      );

    const hold = await createSeatHold({
      showtimeId: SHOWTIME_ID,
      seatIds: ['A1'],
      holdToken: 'stale-token-1234567890123456',
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).holdToken).toBe('stale-token-1234567890123456');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).holdToken).toBeUndefined();
    expect(hold.holdToken).toBe('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');

    // Nếu lần thử lại vẫn lỗi -> ném SeatMapApiError, không lặp vô hạn
    const alwaysFail = vi.fn(async () =>
      jsonResponse({ error: { code: 'HOLD_SESSION_NOT_FOUND', message: 'Hết hạn' } }, 409),
    );

    await expect(
      createSeatHold({
        showtimeId: SHOWTIME_ID,
        seatIds: ['A1'],
        holdToken: 'stale-token-1234567890123456',
        fetchImpl: alwaysFail,
      }),
    ).rejects.toBeInstanceOf(SeatMapApiError);
    expect(alwaysFail).toHaveBeenCalledTimes(2);
  });

  it('tự gắn Authorization: Bearer từ authStore, không hiển thị sai ghế chưa hold trên banner và không chớp Skeleton khi đổi holdToken', async () => {
    const user = userEvent.setup();
    const customerAuthStore = createAuthStore({
      user: { id: 'cust-1', email: 'khach@example.com', fullName: 'Khách Hàng', role: 'customer', cinemaId: null },
      accessToken: 'jwt-customer-token-23',
    });

    const baseSeats = [
      {
        id: 'A1',
        rowLabel: 'A',
        seatNumber: 1,
        seatType: 'standard',
        coupleGroup: null,
        isActive: true,
        status: 'available',
        heldByMe: false,
        holdExpiresAt: null,
      },
      {
        id: 'A2',
        rowLabel: 'A',
        seatNumber: 2,
        seatType: 'standard',
        coupleGroup: null,
        isActive: true,
        status: 'available',
        heldByMe: false,
        holdExpiresAt: null,
      },
      {
        id: 'A3',
        rowLabel: 'A',
        seatNumber: 3,
        seatType: 'standard',
        coupleGroup: null,
        isActive: true,
        status: 'available',
        heldByMe: false,
        holdExpiresAt: null,
      },
      {
        id: 'A4',
        rowLabel: 'A',
        seatNumber: 4,
        seatType: 'standard',
        coupleGroup: null,
        isActive: true,
        status: 'available',
        heldByMe: false,
        holdExpiresAt: null,
      },
    ];

    let seatsFetchCount = 0;
    let resolveDelayedSeats;
    const fetchMock = vi.fn(async (url, init) => {
      if (String(url).includes('/seats')) {
        seatsFetchCount += 1;
        // Lần fetch thứ 2 (khi đổi holdToken sau POST /holds) cố tình chậm để kiểm chứng không chớp Skeleton
        if (seatsFetchCount === 2) {
          await new Promise((resolve) => {
            resolveDelayedSeats = resolve;
          });
        }
        return jsonResponse({
          data: {
            showtimeId: SHOWTIME_ID,
            auditoriumId: '22222222-2222-4222-8222-222222222201',
            format: '2D',
            startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            status: 'on_sale',
            summary: { total: 4, available: 4, held: 0, booked: 0, unavailable: 0 },
            seats: baseSeats,
          },
        });
      }
      if (init?.method === 'POST' && String(url).endsWith('/holds')) {
        const body = JSON.parse(init.body);
        return jsonResponse(
          {
            data: {
              holdToken: 'cccccccccccccccccccccccccccccccc',
              showtimeId: SHOWTIME_ID,
              seatIds: body.seatIds,
              expiresAt: new Date(Date.now() + 7 * 60 * 1000).toISOString(),
              ttlSeconds: 420,
            },
          },
          201,
        );
      }
      if (init?.method === 'DELETE' && String(url).includes('/holds/')) {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={[`/showtimes/${SHOWTIME_ID}/seats`]}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider store={customerAuthStore}>
            <BookingProvider user={customerAuthStore.getUser()}>
              <SeatSelectionPage showtimeId={SHOWTIME_ID} pollIntervalMs={false} fetchImpl={fetchMock} />
            </BookingProvider>
          </AuthProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: 'Ghế A1, Ghế thường, Còn trống' }));
    await user.click(screen.getByRole('button', { name: 'Ghế A2, Ghế thường, Còn trống' }));
    await user.click(screen.getByRole('button', { name: /giữ ghế đã chọn/i }));

    // Xác minh banner thành công hiển thị đúng A1, A2 và không chớp Skeleton trong lúc refetch với holdToken mới
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Đã giữ thành công A1, A2\./i);
    });
    expect(screen.queryByLabelText(/đang tải sơ đồ ghế/i)).not.toBeInTheDocument();
    expect(screen.getByRole('grid', { name: /sơ đồ ghế phòng chiếu/i })).toBeInTheDocument();

    // Kiểm tra POST /holds đã tự gắn Authorization: Bearer từ AuthProvider/authStore
    const postHoldCall = fetchMock.mock.calls.find(
      ([url, init]) => init?.method === 'POST' && String(url).endsWith('/holds'),
    );
    expect(postHoldCall?.[1]?.headers?.Authorization).toBe('Bearer jwt-customer-token-23');

    if (resolveDelayedSeats) {
      resolveDelayedSeats();
    }

    // Chọn thêm A3 khi chưa bấm Cập nhật giữ ghế -> banner vẫn chỉ báo A1, A2 kèm gợi ý cập nhật
    await user.click(screen.getByRole('button', { name: 'Ghế A3, Ghế thường, Còn trống' }));
    const statusBanner = screen.getByRole('status');
    expect(statusBanner).toHaveTextContent(/Đã giữ thành công A1, A2\./i);
    expect(statusBanner).not.toHaveTextContent(/Đã giữ thành công A1, A2, A3/i);
    expect(statusBanner).toHaveTextContent(/Cập nhật giữ ghế/i);

    // Hủy giữ ghế cũng tự gắn Authorization: Bearer từ authStore
    await user.click(screen.getByRole('button', { name: /hủy giữ ghế/i }));
    await waitFor(() => {
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
    const deleteHoldCall = fetchMock.mock.calls.find(
      ([url, init]) => init?.method === 'DELETE' && String(url).includes('/holds/'),
    );
    expect(deleteHoldCall?.[1]?.headers?.Authorization).toBe('Bearer jwt-customer-token-23');
  });

  it('hiển thị thông báo lỗi từ server (409 SEAT_ALREADY_HELD) trong role="alert" khi giữ ghế thất bại', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url, init) => {
      if (String(url).includes('/seats')) {
        return jsonResponse({
          data: {
            showtimeId: SHOWTIME_ID,
            auditoriumId: '22222222-2222-4222-8222-222222222201',
            format: '2D',
            startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            status: 'on_sale',
            summary: { total: 2, available: 2, held: 0, booked: 0, unavailable: 0 },
            seats: [
              {
                id: 'A1',
                rowLabel: 'A',
                seatNumber: 1,
                seatType: 'standard',
                coupleGroup: null,
                isActive: true,
                status: 'available',
                heldByMe: false,
                holdExpiresAt: null,
              },
              {
                id: 'A2',
                rowLabel: 'A',
                seatNumber: 2,
                seatType: 'standard',
                coupleGroup: null,
                isActive: true,
                status: 'available',
                heldByMe: false,
                holdExpiresAt: null,
              },
            ],
          },
        });
      }
      if (init?.method === 'POST' && String(url).endsWith('/holds')) {
        return jsonResponse(
          { error: { code: 'SEAT_ALREADY_HELD', message: 'Ghế A1 vừa có khách khác giữ trước' } },
          409,
        );
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={[`/showtimes/${SHOWTIME_ID}/seats`]}>
        <QueryClientProvider client={queryClient}>
          <BookingProvider>
            <SeatSelectionPage showtimeId={SHOWTIME_ID} pollIntervalMs={false} fetchImpl={fetchMock} />
          </BookingProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: 'Ghế A1, Ghế thường, Còn trống' }));
    await user.click(screen.getByRole('button', { name: 'Ghế A2, Ghế thường, Còn trống' }));
    await user.click(screen.getByRole('button', { name: /giữ ghế đã chọn/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Ghế A1 vừa có khách khác giữ trước/i);
    });
    expect(screen.getByRole('button', { name: /giữ ghế đã chọn/i })).toBeEnabled();
  });
});
