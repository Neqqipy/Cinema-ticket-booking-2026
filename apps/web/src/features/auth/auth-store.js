import { isKnownRole } from '@/features/auth/roles';

/**
 * Kho phiên đăng nhập chỉ nằm trong bộ nhớ (mục 3.1: access token không lưu localStorage).
 * Dùng chung cho React (`useSyncExternalStore`) và cho middleware/loader của Data Router,
 * vì loader chạy ngoài cây component nên không đọc được Context.
 */
function normalizeSession(session) {
  if (!session || typeof session !== 'object') {
    return null;
  }

  const { user, accessToken = null } = session;
  if (!user || typeof user !== 'object' || !user.id || !isKnownRole(user.role)) {
    throw new TypeError('Phiên đăng nhập không hợp lệ: thiếu id hoặc vai trò không được hỗ trợ');
  }

  return Object.freeze({ user: Object.freeze({ ...user }), accessToken });
}

export function createAuthStore(initialSession = null) {
  let session = normalizeSession(initialSession);
  let restoring = null;
  let endedByUser = false;
  const listeners = new Set();

  const emit = () => {
    listeners.forEach((listener) => listener());
  };

  return {
    getSession: () => session,
    getUser: () => session?.user ?? null,
    /** `true` trong lúc đang khôi phục phiên sau khi tải trang, khi chưa biết người dùng đã đăng nhập hay chưa. */
    isRestoring: () => restoring !== null,
    /** Chờ khôi phục phiên xong; guard của route cần quyền dùng để không đẩy nhầm người dùng về trang Đăng nhập. */
    whenReady: () => restoring ?? Promise.resolve(),
    trackRestore(promise) {
      restoring = promise.finally(() => {
        restoring = null;
        emit();
      });
    },
    getAccessToken: () => session?.accessToken ?? null,
    /** `true` khi người dùng tự đăng xuất hoặc xóa tài khoản, khác với phiên hết hạn. */
    wasEndedByUser: () => endedByUser,
    setSession(nextSession) {
      session = normalizeSession(nextSession);
      endedByUser = false;
      emit();
    },
    clearSession({ byUser = false } = {}) {
      if (session === null) {
        return;
      }
      session = null;
      endedByUser = byUser;
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const authStore = createAuthStore();
