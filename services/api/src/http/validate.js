import { HttpError } from './errors.js';

function parseWithSchema(schema, value, fallbackField) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || fallbackField,
      message: issue.message,
    }));
    return {
      error: new HttpError(422, 'VALIDATION_ERROR', 'Dữ liệu gửi lên không hợp lệ', details),
    };
  }
  return { data: result.data };
}

/**
 * Kiểm chứng `req.body` bằng schema Zod. Hợp lệ thì thay `req.body` bằng dữ liệu đã chuẩn hóa
 * (trim, lowercase, bỏ trường lạ); sai thì trả 422 `VALIDATION_ERROR` kèm lỗi từng trường.
 *
 * @param {import('zod').ZodType} schema
 */
export function validateBody(schema) {
  return function validateBodyMiddleware(req, _res, next) {
    const parsed = parseWithSchema(schema, req.body ?? {}, '(body)');
    if (parsed.error) return next(parsed.error);
    req.body = parsed.data;
    return next();
  };
}

/**
 * Kiểm chứng `req.query` bằng schema Zod và lưu vào `req.validatedQuery`
 * (Express 5 định nghĩa `req.query` là getter chỉ đọc).
 *
 * @param {import('zod').ZodType} schema
 */
export function validateQuery(schema) {
  return function validateQueryMiddleware(req, _res, next) {
    const parsed = parseWithSchema(schema, req.query ?? {}, '(query)');
    if (parsed.error) return next(parsed.error);
    req.validatedQuery = parsed.data;
    return next();
  };
}

/**
 * Kiểm chứng `req.params` bằng schema Zod và lưu vào `req.validatedParams`.
 *
 * @param {import('zod').ZodType} schema
 */
export function validateParams(schema) {
  return function validateParamsMiddleware(req, _res, next) {
    const parsed = parseWithSchema(schema, req.params ?? {}, '(params)');
    if (parsed.error) return next(parsed.error);
    req.validatedParams = parsed.data;
    return next();
  };
}
