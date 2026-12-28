import { WebSocket, WebSocketServer } from 'ws';
import { getLogger } from '@cinema/observability';

const WS_PREFIX = '/api/v1/ws/';
const SHOWTIME_SEATS_WS_PREFIX = '/api/v1/ws/showtimes/';
const SHOWTIME_SEATS_WS_REGEX =
  /^\/api\/v1\/ws\/showtimes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/seats\/?$/i;

const DEFAULT_HEARTBEAT_MS = 30_000;
const DEFAULT_MAX_CONNECTIONS = 1000;
const DEFAULT_MAX_CLIENTS_PER_ROOM = 200;
const DEFAULT_MAX_EXPIRY_TIMERS = 2000;
const DEFAULT_EXPIRY_LEAD_MS = 250;

function isSameHost(req, origin) {
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function isTrustedWsOrigin(req, isAllowedOrigin) {
  const origin = req.headers.origin;
  if (origin === undefined) {
    return req.headers['sec-fetch-site'] !== 'cross-site';
  }
  return Boolean(isAllowedOrigin?.(origin)) || isSameHost(req, origin);
}

function rejectUpgrade(socket, statusCode, reasonText) {
  if (!socket.destroyed) {
    socket.write(`HTTP/1.1 ${statusCode} ${reasonText}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  }
}

/**
 * Tách và kiểm chứng `showtimeId` từ URL nâng cấp WebSocket `/api/v1/ws/showtimes/:showtimeId/seats`.
 *
 * @param {string | undefined} rawUrl
 */
function normalizeShowtimeId(showtimeId) {
  return typeof showtimeId === 'string' ? showtimeId.trim().toLowerCase() : '';
}

export function parseShowtimeSeatsWsPath(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return { matched: false, status: 404 };
  }
  const pathname = rawUrl.split('?')[0];
  if (!pathname.startsWith(WS_PREFIX)) {
    return { matched: false, status: 404 };
  }
  const match = SHOWTIME_SEATS_WS_REGEX.exec(pathname);
  if (match) {
    return { matched: true, showtimeId: match[1].toLowerCase() };
  }
  if (pathname.startsWith(SHOWTIME_SEATS_WS_PREFIX)) {
    return { matched: false, status: 400 };
  }
  return { matched: false, status: 404 };
}

/**
 * Hub WebSocket phân tách room theo `showtimeId` để phát tín hiệu cập nhật sơ đồ ghế theo thời gian thực.
 * Chỉ phát tín hiệu thay đổi (`showtimeId`, `reason`, `seatIds`), tuyệt đối không gửi `holdToken`, `userId` hay PII.
 *
 * @param {object} [options]
 * @param {import('pino').Logger} [options.logger]
 * @param {number} [options.heartbeatMs=30000]
 * @param {number} [options.maxConnections=1000]
 * @param {number} [options.maxClientsPerRoom=200]
 * @param {number} [options.maxExpiryTimers=2000]
 * @param {number} [options.expiryLeadMs=250]
 * @param {() => number} [options.now]
 */
export function createSeatRealtimeHub({
  logger,
  heartbeatMs = DEFAULT_HEARTBEAT_MS,
  maxConnections = DEFAULT_MAX_CONNECTIONS,
  maxClientsPerRoom = DEFAULT_MAX_CLIENTS_PER_ROOM,
  maxExpiryTimers = DEFAULT_MAX_EXPIRY_TIMERS,
  expiryLeadMs = DEFAULT_EXPIRY_LEAD_MS,
  now = () => Date.now(),
} = {}) {
  /** @type {Map<string, Set<import('ws').WebSocket>>} */
  const rooms = new Map();
  /** @type {Map<string, ReturnType<typeof setTimeout>>} */
  const expiryTimers = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  let totalConnections = 0;
  let heartbeatTimer = null;
  let closed = false;

  function removeSocket(showtimeId, ws) {
    const room = rooms.get(showtimeId);
    if (!room || !room.delete(ws)) {
      return;
    }
    totalConnections = Math.max(0, totalConnections - 1);
    if (room.size === 0) {
      rooms.delete(showtimeId);
    }
  }

  function sendSafe(ws, serializedPayload) {
    if (ws.readyState !== WebSocket.OPEN) {
      return;
    }
    try {
      ws.send(serializedPayload);
    } catch (err) {
      getLogger(logger)?.warn({ err: err?.message }, 'Không gửi được khung WebSocket cập nhật ghế');
    }
  }

  /**
   * Phát tín hiệu `seats.updated` tới mọi client đang theo dõi đúng `showtimeId`.
   *
   * @param {string} showtimeId
   * @param {{ reason?: string, seatIds?: string[] }} [meta]
   */
  function notifySeatsUpdated(showtimeId, { reason = 'updated', seatIds } = {}) {
    const normalizedId = normalizeShowtimeId(showtimeId);
    if (closed || !normalizedId) {
      return 0;
    }
    const room = rooms.get(normalizedId);
    if (!room || room.size === 0) {
      return 0;
    }
    const payload = {
      type: 'seats.updated',
      showtimeId: normalizedId,
      reason,
      timestamp: new Date(now()).toISOString(),
    };
    if (Array.isArray(seatIds) && seatIds.length > 0) {
      payload.seatIds = seatIds;
    }
    const serialized = JSON.stringify(payload);
    let delivered = 0;
    for (const ws of room) {
      if (ws.readyState === WebSocket.OPEN) {
        sendSafe(ws, serialized);
        delivered += 1;
      }
    }
    return delivered;
  }

  /**
   * Hẹn phát tín hiệu `hold_expired` ngay khi phiên giữ ghế hết hạn TTL (gom theo mốc 1 giây để tiết kiệm timer).
   *
   * @param {string} showtimeId
   * @param {string | Date} expiresAt
   */
  function scheduleHoldExpiry(showtimeId, expiresAt) {
    const normalizedId = normalizeShowtimeId(showtimeId);
    if (closed || !normalizedId || !expiresAt) {
      return;
    }
    const targetMs = expiresAt instanceof Date ? expiresAt.getTime() : new Date(expiresAt).getTime();
    if (!Number.isFinite(targetMs)) {
      return;
    }
    const bucketKey = `${normalizedId}:${Math.ceil(targetMs / 1000)}`;
    if (expiryTimers.has(bucketKey)) {
      return;
    }
    if (expiryTimers.size >= maxExpiryTimers) {
      const oldestKey = expiryTimers.keys().next().value;
      const oldestTimer = expiryTimers.get(oldestKey);
      if (oldestTimer) clearTimeout(oldestTimer);
      expiryTimers.delete(oldestKey);
    }

    const delayMs = Math.max(0, targetMs - now()) + expiryLeadMs;
    const timer = setTimeout(() => {
      expiryTimers.delete(bucketKey);
      notifySeatsUpdated(normalizedId, { reason: 'hold_expired' });
    }, delayMs);
    timer.unref?.();
    expiryTimers.set(bucketKey, timer);
  }

  /**
   * Callback thống nhất truyền cho `seatHoldsService`, `bookingsService` và `paymentWebhookService`.
   *
   * @param {{ showtimeId?: string, reason?: string, seatIds?: string[], expiresAt?: string | Date }} event
   */
  function handleSeatsChanged(event) {
    if (!event?.showtimeId) {
      return;
    }
    notifySeatsUpdated(event.showtimeId, { reason: event.reason, seatIds: event.seatIds });
    if (event.expiresAt) {
      scheduleHoldExpiry(event.showtimeId, event.expiresAt);
    }
  }

  /**
   * Gắn xử lý `upgrade` WebSocket vào HTTP server hiện có của Express.
   *
   * @param {import('node:http').Server} httpServer
   * @param {{ isAllowedOrigin?: (origin: string | undefined) => boolean }} [options]
   */
  function attachToServer(httpServer, { isAllowedOrigin = () => false } = {}) {
    httpServer.on('upgrade', (req, socket, head) => {
      if (closed) {
        rejectUpgrade(socket, 503, 'Service Unavailable');
        return;
      }

      const parsed = parseShowtimeSeatsWsPath(req.url);
      if (!parsed.matched) {
        rejectUpgrade(socket, parsed.status, parsed.status === 400 ? 'Bad Request' : 'Not Found');
        return;
      }

      if (!isTrustedWsOrigin(req, isAllowedOrigin)) {
        rejectUpgrade(socket, 403, 'Forbidden');
        return;
      }

      const existingRoom = rooms.get(parsed.showtimeId);
      if (totalConnections >= maxConnections || (existingRoom && existingRoom.size >= maxClientsPerRoom)) {
        rejectUpgrade(socket, 503, 'Service Unavailable');
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        const showtimeId = parsed.showtimeId;
        let room = rooms.get(showtimeId);
        if (!room) {
          room = new Set();
          rooms.set(showtimeId, room);
        }
        room.add(ws);
        totalConnections += 1;
        ws.isAlive = true;

        ws.on('pong', () => {
          ws.isAlive = true;
        });

        const cleanup = () => removeSocket(showtimeId, ws);
        ws.once('close', cleanup);
        ws.once('error', cleanup);

        sendSafe(
          ws,
          JSON.stringify({
            type: 'seats.connected',
            showtimeId,
            timestamp: new Date(now()).toISOString(),
          }),
        );
      });
    });

    if (heartbeatMs > 0 && !heartbeatTimer) {
      heartbeatTimer = setInterval(() => {
        for (const room of rooms.values()) {
          for (const ws of room) {
            if (ws.isAlive === false) {
              ws.terminate();
              continue;
            }
            ws.isAlive = false;
            try {
              ws.ping();
            } catch {
              ws.terminate();
            }
          }
        }
      }, heartbeatMs);
      heartbeatTimer.unref?.();
    }
  }

  function close() {
    closed = true;
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    for (const timer of expiryTimers.values()) {
      clearTimeout(timer);
    }
    expiryTimers.clear();
    for (const room of rooms.values()) {
      for (const ws of room) {
        try {
          ws.terminate();
        } catch {
          // Bỏ qua lỗi khi đóng kết nối
        }
      }
    }
    rooms.clear();
    totalConnections = 0;
    wss.close();
  }

  return {
    attachToServer,
    notifySeatsUpdated,
    scheduleHoldExpiry,
    handleSeatsChanged,
    getRoomSize: (showtimeId) => rooms.get(normalizeShowtimeId(showtimeId))?.size ?? 0,
    getTotalConnections: () => totalConnections,
    close,
  };
}
