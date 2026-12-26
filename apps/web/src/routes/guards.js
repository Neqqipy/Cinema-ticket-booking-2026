import { redirect } from 'react-router';
import { hasAnyRole } from '@/features/auth/roles';
import { buildLoginPath, PATHS } from '@/routes/paths';

/**
 * Middleware của Data Router chạy tuần tự từ route cha xuống route con và luôn trước mọi
 * `loader`, nên chặn ở đây đảm bảo dữ liệu của khu vực cần quyền không bị tải khi chưa đủ quyền.
 */
export function requireRoles(authStore, allowedRoles) {
  return async function roleGuard({ request }) {
    await authStore.whenReady();
    const user = authStore.getUser();

    if (!user) {
      throw redirect(buildLoginPath(new URL(request.url)));
    }
    if (!hasAnyRole(user, allowedRoles)) {
      throw redirect(PATHS.forbidden);
    }
  };
}

/** Đổi hướng route chỉ mục (index) của một khu vực sang trang mặc định của khu vực đó. */
export function redirectTo(path) {
  return () => redirect(path);
}
