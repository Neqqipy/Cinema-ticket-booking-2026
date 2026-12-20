import { HttpError } from './errors.js';

/**
 * Middleware bảo vệ route theo vai trò với hỗ trợ Dependency Injection.
 * - Không tự xây dựng tầng xác thực JWT của TV1 (#14) hay RBAC đầy đủ (#25).
 * - Khi TV1 merge middleware xác thực thật, chỉ cần truyền `authenticate` / `authorize` qua DI
 *   hoặc gắn middleware điền `req.user` ở đầu ứng dụng.
 * - Ở chế độ mặc định (fail-closed): chưa có `req.user` → 401; vai trò không thuộc `allowedRoles` → 403.
 *
 * @param {string[]} allowedRoles
 * @param {import('express').RequestHandler} [injectedGuard]
 */
export function createRoleGuard(allowedRoles, injectedGuard) {
  if (typeof injectedGuard === 'function') {
    return injectedGuard;
  }

  return function requireRoleMiddleware(req, _res, next) {
    if (!req.user || !req.user.id) {
      return next(new HttpError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để tiếp tục'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
    }
    return next();
  };
}
