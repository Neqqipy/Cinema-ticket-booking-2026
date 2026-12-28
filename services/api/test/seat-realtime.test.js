import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createOriginMatcher } from '../src/http/origins.js';
import { createSeatRealtimeHub, parseShowtimeSeatsWsPath } from '../src/modules/seat-holds/seat-realtime.hub.js';

const SHOWTIME_A = '11111111-1111-4111-8111-111111111101';
const SHOWTIME_B = '22222222-2222-4222-8222-222222222202';
const ALLOWED_ORIGIN = 'http://localhost:5173';

function connectWs(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    const messages = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString('utf8'));
      const nextWaiter = waiters.shift();
      if (nextWaiter) {
        nextWaiter(parsed);
      } else {
        messages.push(parsed);
      }
    });

    ws.once('open', () => {
      resolve({
        ws,
        nextMessage(timeoutMs = 2000) {
          if (messages.length > 0) {
            return Promise.resolve(messages.shift());
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => rej(new Error('Timed out waiting for WS message')), timeoutMs);
            waiters.push((msg) => {
              clearTimeout(timer);
              res(msg);
            });
          });
        },
        pendingCount: () => messages.length,
        close: () =>
          new Promise((res) => {
            if (ws.readyState === WebSocket.CLOSED) {
              res();
              return;
            }
            ws.once('close', () => res());
            ws.close();
          }),
      });
    });

    ws.once('unexpected-response', (_req, res) => {
      reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { statusCode: res.statusCode }));
    });
    ws.once('error', reject);
  });
}

describe('Seat Realtime WebSocket Hub (#120)', () => {
  let server;
  let hub;
  let baseWsUrl;

  beforeEach(async () => {
    server = http.createServer((_req, res) => res.end('ok'));
    hub = createSeatRealtimeHub({ heartbeatMs: 0, expiryLeadMs: 30 });
    hub.attachToServer(server, {
      isAllowedOrigin: createOriginMatcher([ALLOWED_ORIGIN]),
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseWsUrl = `ws://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    hub.close();
    await new Promise((resolve) => server.close(resolve));
  });

  it('kiểm chứng đường dẫn WebSocket hợp lệ, chuẩn hóa UUID chữ thường và từ chối UUID sai hoặc route lạ', () => {
    expect(parseShowtimeSeatsWsPath(`/api/v1/ws/showtimes/${SHOWTIME_A}/seats`)).toEqual({
      matched: true,
      showtimeId: SHOWTIME_A,
    });
    expect(parseShowtimeSeatsWsPath(`/api/v1/ws/showtimes/${SHOWTIME_A.toUpperCase()}/seats`)).toEqual({
      matched: true,
      showtimeId: SHOWTIME_A,
    });
    expect(parseShowtimeSeatsWsPath('/api/v1/ws/showtimes/not-a-uuid/seats')).toEqual({
      matched: false,
      status: 400,
    });
    expect(parseShowtimeSeatsWsPath('/api/v1/ws/unknown')).toEqual({
      matched: false,
      status: 404,
    });
  });

  it('cô lập room theo showtimeId, phát tín hiệu cập nhật không lộ holdToken và dọn room khi ngắt kết nối', async () => {
    const clientA = await connectWs(`${baseWsUrl}/api/v1/ws/showtimes/${SHOWTIME_A}/seats`, {
      Origin: ALLOWED_ORIGIN,
    });
    const clientB = await connectWs(`${baseWsUrl}/api/v1/ws/showtimes/${SHOWTIME_B}/seats`, {
      Origin: ALLOWED_ORIGIN,
    });

    try {
      expect(await clientA.nextMessage()).toMatchObject({ type: 'seats.connected', showtimeId: SHOWTIME_A });
      expect(await clientB.nextMessage()).toMatchObject({ type: 'seats.connected', showtimeId: SHOWTIME_B });
      expect(hub.getRoomSize(SHOWTIME_A)).toBe(1);
      expect(hub.getRoomSize(SHOWTIME_B)).toBe(1);

      hub.handleSeatsChanged({
        showtimeId: SHOWTIME_A,
        reason: 'hold_created',
        seatIds: ['seat-a1'],
      });

      const msgA = await clientA.nextMessage();
      expect(msgA).toMatchObject({
        type: 'seats.updated',
        showtimeId: SHOWTIME_A,
        reason: 'hold_created',
        seatIds: ['seat-a1'],
      });
      expect(msgA).not.toHaveProperty('holdToken');
      expect(msgA).not.toHaveProperty('userId');

      await new Promise((r) => setTimeout(r, 40));
      expect(clientB.pendingCount()).toBe(0);
    } finally {
      await clientA.close();
      await clientB.close();
    }

    await new Promise((r) => setTimeout(r, 30));
    expect(hub.getRoomSize(SHOWTIME_A)).toBe(0);
    expect(hub.getTotalConnections()).toBe(0);
  });

  it('tự động phát sự kiện hold_expired sau khi phiên giữ ghế hết hạn TTL', async () => {
    const client = await connectWs(`${baseWsUrl}/api/v1/ws/showtimes/${SHOWTIME_A}/seats`, {
      Origin: ALLOWED_ORIGIN,
    });

    try {
      await client.nextMessage(); // seats.connected

      hub.handleSeatsChanged({
        showtimeId: SHOWTIME_A,
        reason: 'hold_created',
        seatIds: ['seat-a1'],
        expiresAt: new Date(Date.now() + 60).toISOString(),
      });

      expect(await client.nextMessage()).toMatchObject({ type: 'seats.updated', reason: 'hold_created' });
      expect(await client.nextMessage(1000)).toMatchObject({
        type: 'seats.updated',
        showtimeId: SHOWTIME_A,
        reason: 'hold_expired',
      });
    } finally {
      await client.close();
    }
  });

  it('từ chối nâng cấp WebSocket với 403 cho Origin lạ và 400 cho showtimeId không hợp lệ', async () => {
    await expect(
      connectWs(`${baseWsUrl}/api/v1/ws/showtimes/${SHOWTIME_A}/seats`, { Origin: 'https://evil.example' }),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      connectWs(`${baseWsUrl}/api/v1/ws/showtimes/khong-hop-le/seats`, { Origin: ALLOWED_ORIGIN }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
