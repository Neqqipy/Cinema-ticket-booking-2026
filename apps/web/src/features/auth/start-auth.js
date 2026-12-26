import { getAuthSession } from '@/features/auth/auth-session';
import { setAccessTokenRenewer } from '@/lib/api-client';

/** Gọi một lần khi mở ứng dụng: khôi phục phiên từ cookie HttpOnly và nối cơ chế tự làm mới Access Token. */
export function startAuth(store) {
  const session = getAuthSession(store);
  setAccessTokenRenewer(session.renewAccessToken);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') session.refreshIfDue();
  });
  // Không kết nối được thì mở ứng dụng như khách; cookie vẫn còn nên tải lại trang sẽ khôi phục được.
  store.trackRestore(session.refresh().catch(() => false));
}
