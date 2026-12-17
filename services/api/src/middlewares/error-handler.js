import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import { AppError, Errors } from '../errors/app-error.js';
import { formatZodIssues } from './validate.js';

/**
 * Đọc `requestId` tương thích với Task #3 (`pino-http` / header `x-request-id`).
 * Nếu Task #3 chưa gắn middleware sinh ID, tự fallback sang UUID để luôn có giá trị hợp lệ.
 */
function resolveRequestId(req, res) {
  const candidates = [req.id, res.getHeader('x-request-id'), req.headers['x-request-id']];
  for (const candidate of candidates) {
    const raw = Array.isArray(candidate) ? candidate[0] : candidate;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return String(raw);
    }
    if (typeof raw === 'string' && raw.trim().length > 0) {
      return raw.trim();
    }
  }
  return randomUUID();
}

/** Chuyển mọi đường dẫn không khớp sang lỗi 404 chuẩn hóa JSON. */
export function notFoundHandler(_req, _res, next) {
  next(Errors.notFound());
}

/**
 * Middleware xử lý lỗi tập trung chuẩn hóa theo Template 6:
 * `{ error: { code, message, details, requestId } }`
 * Tuyệt đối không lộ stack trace hay thông báo lỗi thô từ PostgreSQL.
 */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const requestId = resolveRequestId(req, res);

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId,
      },
    });
  }

  if (err instanceof ZodError) {
    return res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đầu vào không hợp lệ',
        details: formatZodIssues(err.issues),
        requestId,
      },
    });
  }

  if (err?.type === 'entity.too.large' || err?.status === 413 || err?.statusCode === 413) {
    return res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Dữ liệu gửi lên vượt quá dung lượng cho phép',
        details: [],
        requestId,
      },
    });
  }

  if (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'BAD_REQUEST',
        message: 'Định dạng JSON không hợp lệ',
        details: [],
        requestId,
      },
    });
  }

  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Đã xảy ra lỗi hệ thống, vui lòng thử lại sau',
      details: [],
      requestId,
    },
  });
}
