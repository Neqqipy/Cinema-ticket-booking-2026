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
