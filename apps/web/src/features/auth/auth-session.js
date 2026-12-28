import {
  deleteAccountRequest,
  loginRequest,
  loginWithGoogleRequest,
  logoutRequest,
  refreshRequest,
} from '@/features/auth/auth-api';

const LOCK_NAME = 'cinevn-auth-session';
/** Làm mới trước khi Access Token hết hạn, để các màn hình tự gọi `fetch` (sơ đồ ghế) không gặp 401. */
const REFRESH_AHEAD_MS = 60_000;

/** Chỉ lưu thời điểm bắt đầu request đổi cookie, không bao giờ lưu token hay thông tin người dùng. */
const PENDING_KEY = 'cinevn-auth-pending-since';
/** Thời gian chờ một request bị bỏ dở kịp nhận cookie mới. */
const ABANDONED_WAIT_MS = 2_000;

const pendingMark = {
  read() {
    try {
      return Number(localStorage.getItem(PENDING_KEY)) || 0;
    } catch {
      return 0;
    }
  },
  write(value) {
    try {
      if (value) localStorage.setItem(PENDING_KEY, String(value));
      else localStorage.removeItem(PENDING_KEY);
    } catch {
      // Trình duyệt chặn Web Storage: chỉ mất lớp bảo vệ khi F5 liên tục.
    }
  },
};

/**
 * Đã giữ khóa mà vẫn thấy dấu nghĩa là trang trước bị đóng hoặc F5 khi request chưa xong. Request đó (`keepalive`)
 * vẫn chạy tiếp, nên chờ nó đặt cookie mới; gửi ngay cookie cũ sẽ bị coi là dùng lại token và mất phiên.
 */
async function waitForAbandonedRequest() {
  const remaining = pendingMark.read() + ABANDONED_WAIT_MS - Date.now();
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(remaining, ABANDONED_WAIT_MS)));
}

/**
 * Vòng đời phiên đăng nhập trên một `authStore`: đăng nhập, khôi phục sau F5, tự làm mới, đăng xuất.
 *
 * Server coi refresh token gửi lại lần hai là bị đánh cắp và thu hồi cả phiên. Vì vậy mọi thao tác đổi cookie
 * chạy lần lượt: trong một tab nhờ hàng đợi, giữa các tab nhờ Web Locks (tab sau dùng cookie mới của tab trước).
 */
function createAuthSession(store) {
  let queue = Promise.resolve();
  let refreshing = null;
  let refreshTimer = null;
  let refreshAt = Infinity;

  function runExclusive(task) {
    const guardedTask = async () => {
      await waitForAbandonedRequest();
      pendingMark.write(Date.now());
      try {
        return await task();
      } finally {
        pendingMark.write(null);
      }
    };
    const run = () => (globalThis.navigator?.locks ? navigator.locks.request(LOCK_NAME, guardedTask) : guardedTask());
    const result = queue.then(run);
    queue = result.catch(() => {});
    return result;
  }

  function stopTimer() {
    clearTimeout(refreshTimer);
    refreshAt = Infinity;
  }

  function startSession({ user, accessToken, expiresIn }) {
    store.setSession({ user, accessToken });
    stopTimer();
    const safeExpiresIn = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 900;
    const delay = Math.max(safeExpiresIn * 1000 - REFRESH_AHEAD_MS, 10_000);
    refreshAt = Date.now() + delay;
    refreshTimer = setTimeout(() => refresh().catch(() => {}), delay);
  }

  function endSession() {
    stopTimer();
    store.clearSession();
  }

  /**
   * Đổi cookie lấy Access Token mới; các lời gọi đồng thời dùng chung một request.
   * Trả `false` khi phiên đã hết. Lỗi mạng, 429, 5xx được ném ra và giữ nguyên phiên vì cookie có thể vẫn còn hiệu lực.
   */
  function refresh() {
    refreshing ??= runExclusive(async () => {
      const sessionBefore = store.getSession();
      try {
        startSession(await refreshRequest());
        return true;
      } catch (err) {
        if (err?.status !== 401) throw err;
        // Phiên vừa được thay bằng phiên khác trong lúc chờ thì không xóa nhầm.
        if (store.getSession() === sessionBefore) endSession();
        return false;
      }
    }).finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  return {
    refresh,

    async login(credentials) {
      return runExclusive(async () => {
        const session = await loginRequest(credentials);
        startSession(session);
        return session.user;
      });
    },

    async loginWithGoogle(payload) {
      return runExclusive(async () => {
        const session = await loginWithGoogleRequest(payload);
        startSession(session);
        return session.user;
      });
    },

    /** Thu hồi phiên trên server. Lỗi thì ném ra và giữ phiên, vì cookie còn sống sẽ tự đăng nhập lại sau F5. */
    async revoke() {
      // Phiên thử nghiệm theo vai trò không có token nên không có gì để thu hồi.
      if (store.getAccessToken()) await runExclusive(logoutRequest);
      stopTimer();
    },

    /**
     * Xóa tài khoản trên server. Không chạy trong `runExclusive`: nếu Access Token hết hạn, `apiRequest` phải tự
     * làm mới phiên qua chính hàng đợi đó và sẽ chờ nhau mãi. Phiên trong bộ nhớ do nơi gọi xóa sau khi rời trang.
     */
    async deleteAccount(confirmation) {
      await deleteAccountRequest(confirmation);
      stopTimer();
    },

    /**
     * Xử lý 401 do Access Token: trả token mới để gọi lại đúng một lần, hoặc `null` nếu không cứu được.
     * Không trả token của tài khoản khác (tab khác vừa đổi tài khoản) để thao tác không chạy nhầm người.
     */
    async renewAccessToken(rejectedToken) {
      const userId = store.getUser()?.id;
      if (store.getAccessToken() === rejectedToken) {
        const renewed = await refresh().catch(() => false);
        if (!renewed) return null;
      }
      return store.getUser()?.id === userId ? store.getAccessToken() : null;
    },

    /** Máy vừa thức dậy hoặc tab chạy nền bị trình duyệt hoãn hẹn giờ: làm mới ngay nếu đã quá hạn. */
    refreshIfDue() {
      if (Date.now() >= refreshAt) refresh().catch(() => {});
    },
  };
}

const sessions = new WeakMap();

/** Mỗi `authStore` có đúng một bộ quản lý phiên. */
export function getAuthSession(store) {
  if (!sessions.has(store)) sessions.set(store, createAuthSession(store));
  return sessions.get(store);
}
