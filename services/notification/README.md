# Dịch vụ: `services/notification` (Notification Service)

## 1. Chức năng chính

- Gửi email xác thực, vé điện tử QR qua Nodemailer + Mailpit.
- Khi khởi động, kiểm chứng biến môi trường bằng Zod (`src/config/env.js`); thiếu/sai biến sẽ in danh sách lỗi và thoát với mã 1.
- Ghi log JSON bằng `pino` (`@cinema/observability`): mọi phản hồi có header `x-request-id`, log của cùng một request có chung `requestId`, token/mật khẩu bị che.

## 2. Danh sách Endpoint chính

| Phương thức | Đường dẫn | Quyền truy cập | Mô tả                      |
| ----------- | --------- | -------------- | -------------------------- |
| `GET`       | `/health` | Công khai      | Kiểm tra dịch vụ đang chạy |

## 3. Biến môi trường & CSDL

- Biến bắt buộc: `NOTIFICATION_PORT`, `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM` (xem `.env.example` ở gốc repo); `NODE_ENV` tùy chọn, mặc định `development`; `LOG_LEVEL` tùy chọn, mặc định `info`.
- CSDL sở hữu: không có (dịch vụ không lưu dữ liệu riêng).

_(Lưu ý SOA: dịch vụ này chỉ đọc và ghi trên CSDL của chính nó, không truy cập trực tiếp bảng của dịch vụ khác.)_

## 4. Chạy & kiểm thử

- Chạy local (đọc `.env` ở gốc repo nếu có): `npm --workspace=@cinema/notification run dev` → `http://localhost:3002/health`
- Chạy kiểm thử: `npm --workspace=@cinema/notification run test`
