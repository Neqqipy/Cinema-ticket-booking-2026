import { USER_ROLES } from '@cinema/shared-schemas/auth';
import { authenticate } from './authenticate.js';
import { HttpError } from './errors.js';

/**
 * Bốn vai trò có tài khoản, khớp ràng buộc `ck_users_role` của bảng `users`.
 * Lấy từ `USER_ROLES` dùng chung để đồng bộ một nguồn với schema OpenAPI và module cụm rạp.
 */
export const ROLES = Object.freeze([...USER_ROLES]);

/** Vai trò bị giới hạn dữ liệu theo cụm rạp được phân công (`users.cinema_id`). */
export const CINEMA_SCOPED_ROLES = Object.freeze(['manager', 'staff']);

function readPrincipal(req) {
  const principal = req.auth ?? null;
  return principal?.userId ? principal : null;
}

function authRequired(res) {
  res.set('WWW-Authenticate', 'Bearer');
  return new HttpError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập để tiếp tục');
}

const forbidden = () => new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này');

/**
 * Middleware RBAC: chỉ cho qua khi vai trò trong JWT (`req.auth.role`, gắn bởi `authenticate`)
 * thuộc danh sách `roles`. Chưa xác thực -> `401 AUTH_REQUIRED`; sai vai trò -> `403 FORBIDDEN`.
 * Danh sách vai trò được kiểm tra ngay khi khai báo route để lỗi gõ nhầm lộ ra lúc khởi động.
 *
 * @param {...('customer' | 'staff' | 'manager' | 'admin')} roles
 * @returns {import('express').RequestHandler}
 */
export function authorize(...roles) {
  if (roles.length === 0) {
    throw new Error('authorize() cần ít nhất 1 vai trò');
  }
  const unknown = roles.filter((role) => !ROLES.includes(role));
  if (unknown.length > 0) {
    throw new Error(`authorize() nhận vai trò không hợp lệ: ${unknown.join(', ')}`);
  }
  const allowed = new Set(roles);

  return function authorizeMiddleware(req, res, next) {
    const principal = readPrincipal(req);
    if (!principal) return next(authRequired(res));
    if (!allowed.has(principal.role)) return next(forbidden());
    return next();
  };
}

/**
 * Middleware giới hạn phạm vi dữ liệu theo cụm rạp (BR-07), đặt sau `authenticate` và `authorize`:
 * - `admin`: xem và thao tác toàn chuỗi (`req.scopedCinemaId` để trống).
 * - `manager` / `staff`: gắn `req.scopedCinemaId = cinemaId` lấy từ JWT để service ép lọc `cinema_id`;
 *   tài khoản chưa được phân công cụm rạp -> `403 CINEMA_SCOPE_REQUIRED` (fail-closed).
 * - Vai trò khác -> `403 FORBIDDEN`.
 *
 * Service nhận `scopedCinemaId` phải lọc ngay trong câu truy vấn, để tài nguyên của cụm rạp khác
 * trả `404` giống hệt tài nguyên không tồn tại (không lộ sự tồn tại của dữ liệu ngoài phạm vi).
 *
 * @returns {import('express').RequestHandler}
 */
export function scopeToCinema() {
  return function scopeToCinemaMiddleware(req, res, next) {
    const principal = readPrincipal(req);
    if (!principal) return next(authRequired(res));

    if (principal.role === 'admin') {
      req.scopedCinemaId = undefined;
      return next();
    }
    if (CINEMA_SCOPED_ROLES.includes(principal.role)) {
      if (typeof principal.cinemaId !== 'string' || principal.cinemaId.trim() === '') {
        return next(
          new HttpError(
            403,
            'CINEMA_SCOPE_REQUIRED',
            'Tài khoản chưa được phân công cụm rạp, vui lòng liên hệ quản trị viên',
          ),
        );
      }
      req.scopedCinemaId = principal.cinemaId;
      return next();
    }
    return next(forbidden());
  };
}

/**
 * Chống IDOR cho tài nguyên thuộc sở hữu khách hàng (đặt chỗ, vé...): trả về `resource` khi
 * `resource[ownerKey]` trùng `principal.userId`, ngược lại ném `404` như thể tài nguyên không tồn tại.
 * Nên ưu tiên lọc `user_id` ngay trong câu truy vấn; helper này là lớp chặn cuối cho dữ liệu đã đọc ra.
 *
 * @template T
 * @param {T | null | undefined} resource
 * @param {{ userId: string } | null | undefined} principal `req.auth`
 * @param {object} [options]
 * @param {string} [options.ownerKey='userId'] Tên trường chứa mã chủ sở hữu trên `resource`
 * @param {() => Error} [options.notFound] Lỗi 404 riêng của từng module
 * @returns {T}
 */
export function assertOwnership(
  resource,
  principal,
  { ownerKey = 'userId', notFound = () => new HttpError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên') } = {},
) {
  const ownerId = resource?.[ownerKey];
  if (!resource || !principal?.userId || !ownerId || ownerId !== principal.userId) {
    throw notFound();
  }
  return resource;
}

/**
 * Dựng các chuỗi guard dùng chung cho `createApp` từ dịch vụ Access Token:
 * - `requireAdmin`: API quản trị toàn chuỗi (cụm rạp, phòng chiếu, phim, bảng giá, tài khoản quản trị).
 * - `showtimeWriteGuard`: thao tác ghi và danh sách đặt chỗ của suất chiếu cho Admin và Manager,
 *   Manager bị giới hạn trong cụm rạp được phân công.
 * - `staffCheckInGuard`: soát vé check-in và danh sách khán giả cho Staff, Manager và Admin,
 *   Staff/Manager bị giới hạn trong cụm rạp được phân công.
 * - `analyticsGuard`: truy vấn thống kê doanh thu, số vé bán và tỉ lệ lấp đầy cho Admin và Manager,
 *   Manager bị giới hạn trong cụm rạp được phân công.
 *
 * @param {{ verify: (token: string) => Promise<{ userId: string, role: string, cinemaId: string | null }> }} accessTokens
 */
export function createAccessGuards(accessTokens) {
  const requireAuth = authenticate(accessTokens);
  return {
    requireAdmin: [requireAuth, authorize('admin')],
    showtimeWriteGuard: [requireAuth, authorize('admin', 'manager'), scopeToCinema()],
    staffCheckInGuard: [requireAuth, authorize('staff', 'manager', 'admin'), scopeToCinema()],
    analyticsGuard: [requireAuth, authorize('admin', 'manager'), scopeToCinema()],
  };
}
