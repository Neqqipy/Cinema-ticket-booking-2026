import { HttpError } from '../../http/errors.js';

/**
 * Tiện ích HTTP cục bộ tối thiểu cho module `catalog` (Phương án B — độc lập với các PR chưa merge).
 * Tái sử dụng `validateBody` và `HttpError` có sẵn trên `main`; không chỉnh sửa `services/api/src/http/*`.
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
 * Guard phân quyền Admin theo Dependency Injection, fail-closed (`401`/`403`).
 * Không tự xây dựng tầng xác thực JWT (#14) hay RBAC đầy đủ (#25) của TV1.
 */
export function createAdminGuard(injectedGuard) {
  if (typeof injectedGuard === 'function' || Array.isArray(injectedGuard)) {
    return injectedGuard;
  }
  return function requireAdminMiddleware(req, _res, next) {
    const principal = req.auth ?? req.user;
    if (!principal || (!principal.userId && !principal.id)) {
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

/** Escape ký tự wildcard SQL LIKE/ILIKE (`\`, `%`, `_`) để ngăn chèn mẫu bất thường. */
export function escapeLikePattern(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

/** Ánh xạ tham số `sort` qua whitelist cột cố định chống SQL Injection. */
export function resolveSort(sort, whitelist, defaultSort) {
  if (!sort) return defaultSort;
  const desc = sort.startsWith('-');
  const key = desc ? sort.slice(1) : sort;
  const column = Object.hasOwn(whitelist, key) ? whitelist[key] : undefined;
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
