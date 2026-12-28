import { getCoreApiBaseUrl } from '@/lib/api-client';

const DEFAULT_RECONNECT_BASE_MS = 1000;
const DEFAULT_RECONNECT_MAX_MS = 15_000;

/**
 * Dựng URL WebSocket (`ws://` hoặc `wss://`) tới room sơ đồ ghế của một suất chiếu.
 * Tự suy ra từ `VITE_WS_URL` (nếu cấu hình) hoặc từ `getCoreApiBaseUrl()` + `window.location`.
 */
export function buildShowtimeSeatsWsUrl(showtimeId, { apiBaseUrl, wsBaseUrl, location } = {}) {
  if (!showtimeId) {
    return null;
  }

  const encodedId = encodeURIComponent(showtimeId);
  const configuredWs = wsBaseUrl ?? import.meta.env?.VITE_WS_URL;
  if (typeof configuredWs === 'string' && configuredWs.trim()) {
    const cleanWsBase = configuredWs.trim().replace(/\/+$/, '');
    return `${cleanWsBase}/ws/showtimes/${encodedId}/seats`;
  }

  const base = (apiBaseUrl ?? getCoreApiBaseUrl()).replace(/\/+$/, '');
  if (base.startsWith('https://')) {
    return `wss://${base.slice('https://'.length)}/ws/showtimes/${encodedId}/seats`;
  }
  if (base.startsWith('http://')) {
    return `ws://${base.slice('http://'.length)}/ws/showtimes/${encodedId}/seats`;
  }

  const loc = location ?? (typeof window !== 'undefined' ? window.location : null);
  if (!loc?.host) {
    return null;
  }
  const protocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  const normalizedBase = base.startsWith('/') ? base : `/${base}`;
  return `${protocol}//${loc.host}${normalizedBase}/ws/showtimes/${encodedId}/seats`;
}

/**
 * Mở kết nối WebSocket theo dõi sự kiện `seats.updated` của một suất chiếu,
 * tự kết nối lại với exponential backoff khi mất mạng và báo trạng thái `fallback` để kích hoạt polling dự phòng.
 */
export function subscribeShowtimeSeatsRealtime({
  showtimeId,
  onUpdate,
  onStatusChange,
  WebSocketImpl,
  reconnectBaseDelayMs = DEFAULT_RECONNECT_BASE_MS,
  reconnectMaxDelayMs = DEFAULT_RECONNECT_MAX_MS,
  apiBaseUrl,
  wsBaseUrl,
  location,
}) {
  const WsCtor = WebSocketImpl ?? (typeof globalThis.WebSocket === 'function' ? globalThis.WebSocket : null);
  const wsUrl = buildShowtimeSeatsWsUrl(showtimeId, { apiBaseUrl, wsBaseUrl, location });

  if (!WsCtor || !wsUrl) {
    onStatusChange?.('fallback');
    return () => {};
  }

  let disposed = false;
  let socket = null;
  let reconnectTimer = null;
  let attempt = 0;
  let hasConnectedBefore = false;

  function clearReconnectTimer() {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect() {
    if (disposed || reconnectTimer !== null) {
      return;
    }
    const delay = Math.min(reconnectMaxDelayMs, reconnectBaseDelayMs * 2 ** attempt);
    attempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  function connect() {
    if (disposed) {
      return;
    }
    onStatusChange?.(attempt === 0 ? 'connecting' : 'fallback');

    let ws;
    try {
      ws = new WsCtor(wsUrl);
    } catch {
      onStatusChange?.('fallback');
      scheduleReconnect();
      return;
    }

    socket = ws;

    ws.onopen = () => {
      if (disposed || socket !== ws) return;
      const wasReconnect = hasConnectedBefore || attempt > 0;
      hasConnectedBefore = true;
      attempt = 0;
      onStatusChange?.('connected');
      if (wasReconnect) {
        onUpdate?.({ type: 'seats.reconnected', showtimeId });
      }
    };

    ws.onmessage = (event) => {
      if (disposed || socket !== ws) return;
      try {
        const message = JSON.parse(typeof event.data === 'string' ? event.data : '');
        if (message?.type === 'seats.updated' && (!message.showtimeId || message.showtimeId === showtimeId)) {
          onUpdate?.(message);
        }
      } catch {
        // Bỏ qua khung tin nhắn không đúng định dạng JSON
      }
    };

    ws.onerror = () => {
      if (disposed || socket !== ws) return;
      onStatusChange?.('fallback');
    };

    ws.onclose = () => {
      if (disposed || socket !== ws) return;
      socket = null;
      onStatusChange?.('fallback');
      scheduleReconnect();
    };
  }

  connect();

  return () => {
    disposed = true;
    clearReconnectTimer();
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close();
      } catch {
        // Bỏ qua lỗi khi đóng socket
      }
      socket = null;
    }
  };
}
