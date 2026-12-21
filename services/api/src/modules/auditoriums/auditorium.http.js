import { HttpError } from '../../http/errors.js';

const AUDITORIUM_SORT_COLUMNS = Object.freeze({
  name: 'name',
  format: 'format',
  createdAt: 'created_at',
});

/**
 * Tiện ích HTTP cục bộ tối thiểu cho module `auditoriums` (Phương án B — độc lập với PR #12).
 * Khi shared HTTP helpers được merge vào `main`, có thể chuyển sang import dùng chung mà không đổi hợp đồng API.
 */
export function validateQuery(schema) {
  return function validateQueryMiddleware(req, _res, next) {
    const result = schema.safeParse(req.query ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || '(query)',
        message: issue.message,
      }));
      return next(new HttpError(422, 'VALIDATION_ERROR', 'Tham số truy vấn không hợp lệ', details));
    }
    req.validatedQuery = result.data;
    return next();
  };
}

export function validateParams(schema) {
  return function validateParamsMiddleware(req, _res, next) {
    const result = schema.safeParse(req.params ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || '(params)',
        message: issue.message,
      }));
      return next(new HttpError(422, 'VALIDATION_ERROR', 'Tham số đường dẫn không hợp lệ', details));
    }
    req.validatedParams = result.data;
    return next();
  };
}

/**
 * Guard phân quyền Admin theo mô hình Dependency Injection, fail-closed (`401`/`403`).
 * Hỗ trợ nhận 1 middleware hoặc chuỗi middleware (ví dụ `[authenticate(accessTokens), createAdminGuard()]`).
 * Đọc `req.auth` (contract JWT từ `authenticate`) hoặc `req.user` (test double).
 */
export function createAdminGuard(injectedGuard) {
  if (typeof injectedGuard === 'function' || Array.isArray(injectedGuard)) {
    return injectedGuard;
  }
  return function requireAdminMiddleware(req, _res, next) {
    const principal = req.auth ?? req.user;
    const principalId = principal?.userId ?? principal?.id;
    if (!principal || !principalId) {
      return next(new HttpError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để tiếp tục'));
    }
    if (principal.role !== 'admin') {
      return next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
    }
    return next();
  };
}

export function buildPaginationMeta(page, pageSize, total) {
  const safeTotal = Number(total) || 0;
  return {
    page,
    pageSize,
    total: safeTotal,
    totalPages: safeTotal === 0 ? 0 : Math.ceil(safeTotal / pageSize),
  };
}

export function resolveAuditoriumSort(sort) {
  if (!sort) return { column: 'name', direction: 'asc' };
  const desc = sort.startsWith('-');
  const key = desc ? sort.slice(1) : sort;
  const column = AUDITORIUM_SORT_COLUMNS[key];
  if (!column) {
    throw new HttpError(422, 'VALIDATION_ERROR', 'Trường sắp xếp không hợp lệ', [
      { field: 'sort', message: `Không hỗ trợ sắp xếp theo "${sort}"` },
    ]);
  }
  return { column, direction: desc ? 'desc' : 'asc' };
}

export function isPgError(err, code) {
  return Boolean(err && err.code === code);
}
