import { isKnownRole, ROLE_LABELS, ROLES } from '@/features/auth/roles';

/**
 * Bật đăng nhập thử theo vai trò ở môi trường phát triển hoặc trên bản Preview
 * khi `VITE_ENABLE_DEV_LOGIN=true` (luôn tắt trên Production).
 */
export function isDevLoginEnabled() {
  return import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEV_LOGIN === 'true';
}

/**
 * Phiên giả lập chỉ dùng khi `isDevLoginEnabled()` là `true` để kiểm tra cây route theo vai trò
 * mà không cần tài khoản thật. Phiên này không có Access Token nên API cần đăng nhập vẫn trả 401.
 */
export function createDevSession(role) {
  if (!isKnownRole(role)) {
    throw new TypeError(`Vai trò không hợp lệ: ${role}`);
  }

  const scopedToCinema = role === ROLES.STAFF || role === ROLES.MANAGER;

  return {
    accessToken: null,
    user: {
      id: `dev-${role}`,
      email: `${role}@cinevn.local`,
      fullName: `${ROLE_LABELS[role]} (thử nghiệm)`,
      role,
      cinemaId: scopedToCinema ? 'dev-cinema' : null,
      emailVerified: true,
    },
  };
}
