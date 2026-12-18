import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/features/auth/auth-context';
import { hasAnyRole } from '@/features/auth/roles';
import { buildLoginPath, PATHS } from '@/routes/paths';

/**
 * Lớp bảo vệ khi render: middleware chỉ chạy lúc điều hướng, còn component này phản ứng ngay
 * khi phiên thay đổi tại chỗ (đăng xuất, phiên hết hạn) trong lúc người dùng đang ở trang cần quyền.
 */
export function ProtectedRoute({ allowedRoles, children }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to={buildLoginPath(location)} replace />;
  }
  if (!hasAnyRole(user, allowedRoles)) {
    return <Navigate to={PATHS.forbidden} replace />;
  }

  return children ?? <Outlet />;
}
