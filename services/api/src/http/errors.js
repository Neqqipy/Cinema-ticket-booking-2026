import { getLogger, getRequestId } from '@cinema/observability';

/** Lỗi nghiệp vụ có mã HTTP; `errorHandler` chuyển thành JSON lỗi chuẩn của nhóm. */
export class HttpError extends Error {
  /**
   * @param {number} status Mã trạng thái HTTP
   * @param {string} code Mã lỗi máy đọc được (SCREAMING_SNAKE_CASE)
   * @param {string} message Thông báo tiếng Việt hiển thị cho người dùng
   * @param {Array<{ field: string, message: string }>} [details]
   */
  constructor(status, code, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Lỗi do body-parser của Express ném ra (JSON sai cú pháp, body quá lớn...). */
const PARSER_ERRORS = {
  'entity.parse.failed': [400, 'INVALID_JSON', 'Body không phải JSON hợp lệ'],
  'entity.too.large': [413, 'PAYLOAD_TOO_LARGE', 'Dữ liệu gửi lên quá lớn'],
  'encoding.unsupported': [415, 'UNSUPPORTED_ENCODING', 'Bảng mã không được hỗ trợ'],
};

function sendError(res, status, { code, message, details }) {
  const error = { code, message };
  if (details?.length) error.details = details;
  error.requestId = getRequestId();
  res.status(status).json({ error });
}

/** Middleware cuối chuỗi: trả 404 JSON cho đường dẫn không tồn tại. */
export function notFoundHandler(req, _res, next) {
  next(new HttpError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên'));
}

/**
 * Error handler chung, trả `{ error: { code, message, details?, requestId } }`.
 * Lỗi không lường trước chỉ ghi chi tiết vào log; client chỉ nhận thông báo chung,
 * không lộ stack trace hay lỗi thô của PostgreSQL.
 */
export function errorHandler(err, req, res, next) {
  // Response đã gửi một phần (ví dụ đang stream): giao cho handler mặc định của Express đóng kết nối.
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    return sendError(res, err.status, err);
  }
  const parserError = PARSER_ERRORS[err?.type];
  if (parserError) {
    const [status, code, message] = parserError;
    return sendError(res, status, { code, message });
  }
  if (err?.code === '57014') {
    getLogger(req.log)?.warn({ err }, 'Truy vấn CSDL vượt quá giới hạn statement_timeout');
    return sendError(res, 504, {
      code: 'DB_STATEMENT_TIMEOUT',
      message: 'Truy vấn xử lý quá thời gian cho phép, vui lòng thử lại sau',
    });
  }

  getLogger(req.log)?.error({ err }, 'Lỗi không xử lý được');
  return sendError(res, 500, { code: 'INTERNAL_ERROR', message: 'Hệ thống đang gặp sự cố, vui lòng thử lại sau' });
}
