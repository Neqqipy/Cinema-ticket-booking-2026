/** Vai trò tài khoản khớp cột `users.role` phía API; khách vãng lai (`guest`) không có phiên đăng nhập. */
export const ROLES = Object.freeze({
  CUSTOMER: 'customer',
  STAFF: 'staff',
  MANAGER: 'manager',
  ADMIN: 'admin',
});

export const USER_ROLES = Object.freeze(Object.values(ROLES));

/**
 * Vai trò được vào từng khu vực route, theo bảng quyền mục 2.1 của đề:
 * Manager có toàn bộ quyền của Staff, Admin có toàn quyền hệ thống.
 * Đây chỉ là lớp điều hướng giao diện; API vẫn tự kiểm tra `authorize` ở server.
 */
export const AREA_ROLES = Object.freeze({
  profile: Object.freeze([...USER_ROLES]),
  account: Object.freeze([ROLES.CUSTOMER]),
  ops: Object.freeze([ROLES.STAFF, ROLES.MANAGER, ROLES.ADMIN]),
  staff: Object.freeze([ROLES.STAFF, ROLES.MANAGER, ROLES.ADMIN]),
  manager: Object.freeze([ROLES.MANAGER, ROLES.ADMIN]),
  admin: Object.freeze([ROLES.ADMIN]),
});

export const ROLE_LABELS = Object.freeze({
  [ROLES.CUSTOMER]: 'Khách hàng',
  [ROLES.STAFF]: 'Nhân viên rạp',
  [ROLES.MANAGER]: 'Quản lý rạp',
  [ROLES.ADMIN]: 'Quản trị viên',
});

export function isKnownRole(role) {
  return USER_ROLES.includes(role);
}

export function hasAnyRole(user, allowedRoles) {
  if (!user || !isKnownRole(user.role)) {
    return false;
  }
  return allowedRoles.includes(user.role);
}
