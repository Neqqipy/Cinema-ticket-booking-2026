import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/features/booking/BookingProvider';
import { buildShowtimeSeatsWsUrl } from '@/features/booking/seat-realtime-client';
import { SeatSelectionPage } from '@/pages/SeatSelectionPage';

const SHOWTIME_ID = '11111111-1111-4111-8111-111111111101';

function createSeatsPayload(seatA1Status = 'available') {
  return {
    data: {
      showtimeId: SHOWTIME_ID,
      auditoriumId: 'aud-1',
      format: '2D',
      startsAt: '2026-12-27T12:00:00.000Z',
      status: 'on_sale',
      summary: {
        total: 2,
        available: seatA1Status === 'available' ? 2 : 1,
        held: seatA1Status === 'held' ? 1 : 0,
        booked: seatA1Status === 'booked' ? 1 : 0,
        unavailable: 0,
      },
      seats: [
        {
          id: 'seat-a1',
          rowLabel: 'A',
          seatNumber: 1,
          seatType: 'standard',
          coupleGroup: null,
          isActive: true,
          status: seatA1Status,
          heldByMe: false,
          holdExpiresAt: null,
        },
        {
          id: 'seat-a2',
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
  };
}

function createMockWebSocketClass() {
  const instances = [];
  class MockWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.closed = false;
      instances.push(this);
    }

    open() {
      this.readyState = 1;
      this.onopen?.({});
    }

    emitJson(payload) {
      this.onmessage?.({ data: JSON.stringify(payload) });
    }

    disconnect() {
      this.readyState = 3;
      this.onclose?.({});
    }

    close() {
      this.closed = true;
      this.readyState = 3;
    }
  }
  return { MockWebSocket, instances };
}

function renderSeatPage({ fetchImpl, pollIntervalMs = 0, webSocketImpl }) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <BookingProvider>
        <MemoryRouter>
          <SeatSelectionPage
            showtimeId={SHOWTIME_ID}
            pollIntervalMs={pollIntervalMs}
            fetchImpl={fetchImpl}
            webSocketImpl={webSocketImpl}
          />
        </MemoryRouter>
      </BookingProvider>
    </QueryClientProvider>,
  );
}

describe('WebSocket Realtime sơ đồ ghế & fallback polling (#120)', () => {
  it('dựng đúng URL ws:// và wss:// từ API base tương đối và tuyệt đối', () => {
    expect(
      buildShowtimeSeatsWsUrl(SHOWTIME_ID, {
        apiBaseUrl: '/api/v1',
        location: { protocol: 'http:', host: 'localhost:5173' },
      }),
    ).toBe(`ws://localhost:5173/api/v1/ws/showtimes/${SHOWTIME_ID}/seats`);

    expect(
      buildShowtimeSeatsWsUrl(SHOWTIME_ID, {
        apiBaseUrl: '/api/v1',
        location: { protocol: 'https:', host: 'cinema.example.com' },
      }),
    ).toBe(`wss://cinema.example.com/api/v1/ws/showtimes/${SHOWTIME_ID}/seats`);

    expect(
      buildShowtimeSeatsWsUrl(SHOWTIME_ID, {
        apiBaseUrl: 'https://api.cinemavn.vn/api/v1',
      }),
    ).toBe(`wss://api.cinemavn.vn/api/v1/ws/showtimes/${SHOWTIME_ID}/seats`);
  });

  it('cập nhật ghế tức thời qua sự kiện WebSocket seats.updated mà không cần polling', async () => {
    let seatStatus = 'available';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(createSeatsPayload(seatStatus)),
    }));
    const { MockWebSocket, instances } = createMockWebSocketClass();

    renderSeatPage({ fetchImpl: fetchMock, pollIntervalMs: 0, webSocketImpl: MockWebSocket });

    expect(await screen.findByRole('button', { name: /Ghế A1, Ghế thường, Còn trống/i })).toBeInTheDocument();
    expect(instances).toHaveLength(1);

    act(() => {
      instances[0].open();
    });
    expect(await screen.findByText('Trực tuyến')).toBeInTheDocument();

    // Tab khác giữ ghế A1 -> server đẩy sự kiện seats.updated qua WebSocket
    seatStatus = 'held';
    act(() => {
      instances[0].emitJson({ type: 'seats.updated', showtimeId: SHOWTIME_ID, reason: 'hold_created' });
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Ghế A1, Ghế thường, Đang giữ/i })).toBeInTheDocument();
    });
  });

  it('tự động chuyển sang fallback polling khi mất kết nối WebSocket mà không gây lỗi', async () => {
    let seatStatus = 'available';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(createSeatsPayload(seatStatus)),
    }));
    const { MockWebSocket, instances } = createMockWebSocketClass();

    renderSeatPage({ fetchImpl: fetchMock, pollIntervalMs: 50, webSocketImpl: MockWebSocket });

    expect(await screen.findByRole('button', { name: /Ghế A1, Ghế thường, Còn trống/i })).toBeInTheDocument();

    act(() => {
      instances[0].open();
    });
    expect(await screen.findByText('Trực tuyến')).toBeInTheDocument();

    // Mất kết nối WebSocket -> ẩn nhãn Trực tuyến và tự đồng bộ lại bằng fallback polling
    seatStatus = 'booked';
    act(() => {
      instances[0].disconnect();
    });

    await waitFor(() => {
      expect(screen.queryByText('Trực tuyến')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Ghế A1, Ghế thường, Đã bán/i })).toBeInTheDocument();
    });
  });

  it('tự động đồng bộ lại danh sách ghế ngay khi WebSocket reconnect thành công', async () => {
    let seatStatus = 'available';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(createSeatsPayload(seatStatus)),
    }));
    const { MockWebSocket, instances } = createMockWebSocketClass();

    renderSeatPage({ fetchImpl: fetchMock, pollIntervalMs: 0, webSocketImpl: MockWebSocket });
    expect(await screen.findByRole('button', { name: /Ghế A1, Ghế thường, Còn trống/i })).toBeInTheDocument();

    act(() => {
      instances[0].open();
    });
    expect(await screen.findByText('Trực tuyến')).toBeInTheDocument();

    // Rớt kết nối -> trong lúc mất mạng ghế A1 bị đặt -> khi WS reconnect tự resync ngay dù pollIntervalMs=0
    seatStatus = 'booked';
    act(() => {
      instances[0].disconnect();
    });

    await waitFor(
      () => {
        expect(instances.length).toBeGreaterThanOrEqual(2);
      },
      { timeout: 2500 },
    );

    act(() => {
      instances[1].open();
    });

    await waitFor(() => {
      expect(screen.getByText('Trực tuyến')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Ghế A1, Ghế thường, Đã bán/i })).toBeInTheDocument();
    });
  });
});
