import { HttpError } from './errors.js';

/**
 * Kiểm chứng `req.body` bằng schema Zod. Hợp lệ thì thay `req.body` bằng dữ liệu đã chuẩn hóa
 * (trim, lowercase, bỏ trường lạ); sai thì trả 422 `VALIDATION_ERROR` kèm lỗi từng trường.
 *
 * @param {import('zod').ZodType} schema
 */
export function validateBody(schema) {
  return function validateBodyMiddleware(req, _res, next) {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || '(body)',
        message: issue.message,
      }));
      return next(new HttpError(422, 'VALIDATION_ERROR', 'Dữ liệu gửi lên không hợp lệ', details));
    }
    req.body = result.data;
    return next();
  };
}

/**
 * Kiểm chứng `req.query` bằng schema Zod và lưu kết quả đã chuẩn hóa vào `req.validatedQuery`
 * (không gán đè `req.query` vì Express 5 định nghĩa `req.query` là getter chỉ đọc).
 *
 * @param {import('zod').ZodType} schema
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

/**
 * Kiểm chứng `req.params` bằng schema Zod và lưu kết quả đã chuẩn hóa vào `req.validatedParams`.
 *
 * @param {import('zod').ZodType} schema
 */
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
