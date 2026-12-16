/**
 * Lỗi ứng dụng có cấu trúc chuẩn hóa dùng chung trong `services/api`.
 * `code` tuân thủ UPPER_SNAKE_CASE; `details` là mảng `{ path, message }`.
 */
export class AppError extends Error {
  constructor(statusCode, code, message, details = []) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = Array.isArray(details) ? details : [];
  }
}

export const Errors = {
  badRequest: (message = 'Yêu cầu không hợp lệ', details = []) => new AppError(400, 'BAD_REQUEST', message, details),
  unauthorized: (message = 'Chưa xác thực hoặc phiên đăng nhập không hợp lệ') =>
    new AppError(401, 'UNAUTHORIZED', message),
  forbidden: (message = 'Bạn không có quyền thực hiện thao tác này') => new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'Không tìm thấy tài nguyên yêu cầu') => new AppError(404, 'NOT_FOUND', message),
  conflict: (message = 'Dữ liệu bị xung đột') => new AppError(409, 'CONFLICT', message),
  payloadTooLarge: (message = 'Dữ liệu gửi lên vượt quá dung lượng cho phép') =>
    new AppError(413, 'PAYLOAD_TOO_LARGE', message),
  validation: (details = [], message = 'Dữ liệu đầu vào không hợp lệ') =>
    new AppError(422, 'VALIDATION_ERROR', message, details),
  tooManyRequests: (message = 'Quá nhiều yêu cầu, vui lòng thử lại sau') =>
    new AppError(429, 'TOO_MANY_REQUESTS', message),
};
