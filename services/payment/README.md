# Dịch vụ: `services/payment` (Payment Service)

## 1. Chức năng chính

- Thanh toán giả lập, hoàn tiền và Webhook ký HMAC-SHA256.
- Khi khởi động, kiểm chứng biến môi trường bằng Zod (`src/config/env.js`); thiếu/sai biến sẽ in danh sách lỗi và thoát với mã 1.
- Ghi log JSON bằng `pino` (`@cinema/observability`): mọi phản hồi có header `x-request-id`, log của cùng một request có chung `requestId`, token/mật khẩu bị che.

## 2. Danh sách Endpoint chính

| Phương thức | Đường dẫn | Quyền truy cập | Mô tả                      |
| ----------- | --------- | -------------- | -------------------------- |
| `GET`       | `/health` | Công khai      | Kiểm tra dịch vụ đang chạy |

## 3. Biến môi trường & CSDL

- Biến bắt buộc: `PAYMENT_PORT`, `PAYMENT_DATABASE_URL` (xem `.env.example` ở gốc repo); `NODE_ENV` tùy chọn, mặc định `development`; `LOG_LEVEL` tùy chọn, mặc định `info`.
- CSDL sở hữu: `cinema_payment`.

_(Lưu ý SOA: dịch vụ này chỉ đọc và ghi trên CSDL của chính nó, không truy cập trực tiếp bảng của dịch vụ khác.)_

## 4. Chạy & kiểm thử

- Chạy local (đọc `.env` ở gốc repo nếu có): `npm --workspace=@cinema/payment run dev` → `http://localhost:3001/health`
- Chạy kiểm thử: `npm --workspace=@cinema/payment run test`
