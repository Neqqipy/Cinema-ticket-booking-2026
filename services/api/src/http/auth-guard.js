import { HttpError } from './errors.js';

/**
 * Middleware bảo vệ route theo vai trò với hỗ trợ Dependency Injection.
 * - Không tự xây dựng tầng xác thực JWT của TV1 (#14) hay RBAC đầy đủ (#25).
 * - Hỗ trợ nhận một middleware hoặc chuỗi middleware (ví dụ `[authenticate(accessTokens), createRoleGuard(['admin'])]`) qua DI.
 * - Ở chế độ mặc định (fail-closed): đọc `req.auth` (contract JWT từ `authenticate`) hoặc `req.user` (test double);
 *   chưa có principal → 401; vai trò không thuộc `allowedRoles` → 403.
 *
 * @param {string[]} allowedRoles
 * @param {import('express').RequestHandler | import('express').RequestHandler[]} [injectedGuard]
 */
export function createRoleGuard(allowedRoles, injectedGuard) {
  if (typeof injectedGuard === 'function' || Array.isArray(injectedGuard)) {
    return injectedGuard;
  }

  return function requireRoleMiddleware(req, _res, next) {
    const principal = req.auth ?? req.user;
    const principalId = principal?.userId ?? principal?.id;
    if (!principal || !principalId) {
      return next(new HttpError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để tiếp tục'));
    }
    if (!allowedRoles.includes(principal.role)) {
      return next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
    }
    return next();
  };
}
