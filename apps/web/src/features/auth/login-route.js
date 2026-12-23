import { data, redirect } from 'react-router';
import { createDevSession, isDevLoginEnabled } from '@/features/auth/dev-sessions';
import { isKnownRole } from '@/features/auth/roles';
import { canRoleAccessPath, getHomePathForRole, sanitizeRedirectPath } from '@/routes/paths';

function resolvePostLoginPath(request, role) {
  const requested = sanitizeRedirectPath(new URL(request.url).searchParams.get('redirectTo'));
  if (requested && canRoleAccessPath(role, requested)) {
    return requested;
  }
  return getHomePathForRole(role);
}

/** Người đã đăng nhập mở lại `/login` được chuyển thẳng về đích, tránh tạo phiên chồng phiên. */
export function createLoginLoader(authStore) {
  return function loginLoader({ request }) {
    const user = authStore.getUser();
    if (user) {
      throw redirect(resolvePostLoginPath(request, user.role));
    }
    return null;
  };
}

/**
 * Action của trang Đăng nhập. Biểu mẫu email/mật khẩu sẽ gọi API xác thực khi module Auth hoàn tất;
 * hiện action chỉ nhận đăng nhập thử theo vai trò ở môi trường phát triển.
 */
export function createLoginAction(authStore) {
  return async function loginAction({ request }) {
    if (!isDevLoginEnabled()) {
      throw data('Không tìm thấy trang', { status: 404 });
    }

    const formData = await request.formData();
    const role = formData.get('role');
    if (!isKnownRole(role)) {
      return { error: 'Vai trò đăng nhập thử không hợp lệ' };
    }

    authStore.setSession(createDevSession(role));
    return redirect(resolvePostLoginPath(request, role));
  };
}
