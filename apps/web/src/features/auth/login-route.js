import { data, redirect } from 'react-router';
import { createDevSession, isDevLoginEnabled } from '@/features/auth/dev-sessions';
import { isKnownRole, ROLES } from '@/features/auth/roles';
import { canRoleAccessPath, getHomePathForRole, PATHS, sanitizeRedirectPath } from '@/routes/paths';

const OPS_PREFIXES = [PATHS.staff, PATHS.manager, PATHS.admin];

function isOpsRole(role) {
  return role === ROLES.STAFF || role === ROLES.MANAGER || role === ROLES.ADMIN;
}

function isOpsPath(path) {
  return OPS_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** Trang đích sau đăng nhập: `redirectTo` nếu vai trò được phép mở, ngược lại là trang chính của vai trò. */
export function resolvePostLoginPath(redirectTo, role) {
  const requested = sanitizeRedirectPath(redirectTo);
  if (requested && canRoleAccessPath(role, requested)) {
    if (isOpsRole(role) && !isOpsPath(requested)) {
      return getHomePathForRole(role);
    }
    return requested;
  }
  return getHomePathForRole(role);
}

const redirectParam = (request) => new URL(request.url).searchParams.get('redirectTo');

/** Người đã đăng nhập mở lại `/login` được chuyển thẳng về đích, tránh tạo phiên chồng phiên. */
export function createLoginLoader(authStore) {
  return function loginLoader({ request }) {
    const user = authStore.getUser();
    if (user) {
      throw redirect(resolvePostLoginPath(redirectParam(request), user.role));
    }
    return null;
  };
}

/**
 * Action chỉ phục vụ đăng nhập thử theo vai trò ở môi trường phát triển và bản Preview.
 * Biểu mẫu email/mật khẩu gọi thẳng API qua `auth-session.js`.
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
    return redirect(resolvePostLoginPath(redirectParam(request), role));
  };
}
