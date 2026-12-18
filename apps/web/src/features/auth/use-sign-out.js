import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '@/features/auth/auth-context';
import { PATHS } from '@/routes/paths';

/**
 * Rời khu vực cần quyền trước rồi mới xóa phiên, để `ProtectedRoute` không kịp chuyển người dùng
 * sang trang Đăng nhập kèm `redirectTo` của trang vừa rời đi.
 */
export function useSignOut() {
  const navigate = useNavigate();
  const { signOut } = useAuth();

  return useCallback(async () => {
    await navigate(PATHS.home, { replace: true });
    signOut();
  }, [navigate, signOut]);
}
