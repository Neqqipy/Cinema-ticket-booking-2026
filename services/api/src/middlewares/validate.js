import { Errors } from '../errors/app-error.js';

/**
 * Chuyển danh sách `issues` của Zod thành mảng `{ path, message }`.
 * @param {Array<{ path: Array<string | number>, message: string }>} issues
 * @param {string} [prefix]
 */
export function formatZodIssues(issues, prefix = '') {
  return issues.map((issue) => {
    const segments = prefix ? [prefix, ...issue.path] : issue.path;
    return {
      path: segments.map(String).join('.'),
      message: issue.message,
    };
  });
}

/**
 * Middleware kiểm chứng đầu vào bằng Zod 4 (params, query, body).
 * Lưu kết quả đã parse vào `req.validated` (tránh ghi đè getter `req.query` trên Express 5).
 * Khi không hợp lệ sẽ chuyển tiếp lỗi 422 `VALIDATION_ERROR` cho `errorHandler`.
 *
 * @param {{ params?: import('zod').ZodType, query?: import('zod').ZodType, body?: import('zod').ZodType }} schemas
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const details = [];
    const validated = {};

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part]);
      if (!result.success) {
        details.push(...formatZodIssues(result.error.issues, part));
      } else {
        validated[part] = result.data;
      }
    }

    if (details.length > 0) {
      return next(Errors.validation(details));
    }

    req.validated = validated;
    if ('body' in validated) {
      req.body = validated.body;
    }

    return next();
  };
}
