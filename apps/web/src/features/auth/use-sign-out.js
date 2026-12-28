import { useCallback, useContext } from 'react';
import { useNavigate } from 'react-router';
import { useToast } from '@/components/ui/toast-context';
import { AuthStoreContext } from '@/features/auth/auth-context';
import { getAuthSession } from '@/features/auth/auth-session';
import { PATHS } from '@/routes/paths';

/**
 * Thu hồi phiên trên server, rời khu vực cần quyền rồi mới xóa phiên trong bộ nhớ, để `ProtectedRoute`
 * không kịp chuyển người dùng sang trang Đăng nhập kèm `redirectTo` của trang vừa rời đi.
 */
export function useSignOut() {
  const navigate = useNavigate();
  const store = useContext(AuthStoreContext);
  const toast = useToast();

  return useCallback(async () => {
    try {
      await getAuthSession(store).revoke();
    } catch {
      toast.error('Chưa đăng xuất được', 'Không kết nối được máy chủ nên phiên vẫn còn. Vui lòng thử lại.');
      return;
    }
    await navigate(PATHS.home, { replace: true });
    store.clearSession({ byUser: true });
  }, [navigate, store, toast]);
}
