import { isKnownRole, ROLE_LABELS, ROLES } from '@/features/auth/roles';

/**
 * Phiên giả lập chỉ dùng ở môi trường phát triển để kiểm tra cây route theo vai trò
 * khi API đăng nhập chưa sẵn sàng. Mọi lời gọi đều được bọc trong `import.meta.env.DEV`
 * nên Vite loại bỏ hoàn toàn khỏi bundle production.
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
