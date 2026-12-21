import { HttpError } from './errors.js';

function mapIssues(issues, fallbackField) {
  return issues.map((issue) => ({
    field: issue.path.join('.') || fallbackField,
    message: issue.message,
  }));
}

/** Kiểm chứng `req.body` bằng schema Zod; sai trả 422 `VALIDATION_ERROR`. */
export function validateBody(schema) {
  return function validateBodyMiddleware(req, _res, next) {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      return next(
        new HttpError(
          422,
          'VALIDATION_ERROR',
          'Dữ liệu gửi lên không hợp lệ',
          mapIssues(result.error.issues, '(body)'),
        ),
      );
    }
    req.body = result.data;
    return next();
  };
}

/** Kiểm chứng `req.params` bằng schema Zod; sai trả 422 `VALIDATION_ERROR`. */
export function validateParams(schema) {
  return function validateParamsMiddleware(req, _res, next) {
    const result = schema.safeParse(req.params ?? {});
    if (!result.success) {
      return next(
        new HttpError(
          422,
          'VALIDATION_ERROR',
          'Tham số đường dẫn không hợp lệ',
          mapIssues(result.error.issues, '(params)'),
        ),
      );
    }
    req.validatedParams = result.data;
    return next();
  };
}

/** Kiểm chứng `req.query` bằng schema Zod; sai trả 422 `VALIDATION_ERROR`. */
export function validateQuery(schema) {
  return function validateQueryMiddleware(req, _res, next) {
    const result = schema.safeParse(req.query ?? {});
    if (!result.success) {
      return next(
        new HttpError(
          422,
          'VALIDATION_ERROR',
          'Tham số truy vấn không hợp lệ',
          mapIssues(result.error.issues, '(query)'),
        ),
      );
    }
    req.validatedQuery = result.data;
    return next();
  };
}
