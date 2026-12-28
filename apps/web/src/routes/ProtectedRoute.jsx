import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/features/auth/auth-context';
import { hasAnyRole } from '@/features/auth/roles';
import { buildLoginPath, PATHS } from '@/routes/paths';

/**
 * Lớp bảo vệ khi render: middleware chỉ chạy lúc điều hướng, còn component này phản ứng ngay
 * khi phiên thay đổi tại chỗ (đăng xuất, phiên hết hạn) trong lúc người dùng đang ở trang cần quyền.
 */
export function ProtectedRoute({ allowedRoles, children }) {
  const { user, endedByUser } = useAuth();
  const location = useLocation();

  if (!user) {
    // Router đổi trang trong transition nên trang cũ có thể còn render một lần sau khi tự đăng xuất: đi về trang chủ.
    return <Navigate to={endedByUser ? PATHS.home : buildLoginPath(location)} replace />;
  }
  if (!hasAnyRole(user, allowedRoles)) {
    return <Navigate to={PATHS.forbidden} replace />;
  }

  return children ?? <Outlet />;
}
