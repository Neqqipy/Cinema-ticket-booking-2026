# Dịch vụ: `services/payment` (Payment Service)

## 1. Chức năng chính

- Thanh toán giả lập (tạo phiên, giao diện/API xác nhận thành công hoặc thất bại), xử lý hoàn tiền khi hủy vé và cung cấp đặc tả OpenAPI 3.1 tại `GET /openapi.json`.
- Khi khởi động, kiểm chứng biến môi trường bằng Zod (`src/config/env.js`); thiếu/sai biến sẽ in danh sách lỗi và thoát với mã 1.
- Ghi log JSON bằng `pino` (`@cinema/observability`): mọi phản hồi có header `x-request-id`, log của cùng một request có chung `requestId`, token/mật khẩu bị che.
- Lỗi trả về dạng chuẩn `{ "error": { "code", "message", "details?", "requestId" } }`, không lộ stack trace hay lỗi thô của PostgreSQL; phản hồi giao dịch và trang `/checkout/:id` gắn header `Cache-Control: no-store`.
- Mọi endpoint `/api/v1/payments/*` là nội bộ: chỉ Core API gọi, cần đồng thời header `x-api-key` và Service Token Ed25519 (`Authorization: Bearer`, hạn 60 giây, `aud=cinema-payment`, đúng `scope`). Thiếu hoặc sai trả `401`.
- Trình duyệt của khách chỉ vào trang `/checkout/:id` bằng checkout token (JWT HS256, hạn 15 phút, gắn `paymentId` + `bookingCode`) có sẵn trong `checkoutUrl` mà Core API nhận được khi tạo hoặc xem phiên `pending`.
- Kết quả thanh toán gửi sang `services/api` bằng Webhook ký HMAC-SHA256.

## 2. Danh sách Endpoint chính

| Phương thức | Đường dẫn                      | Quyền truy cập        | Mô tả                                                                                               |
| ----------- | ------------------------------ | --------------------- | --------------------------------------------------------------------------------------------------- |
| `GET`       | `/health`                      | Công khai             | Kiểm tra dịch vụ đang chạy                                                                          |
| `GET`       | `/health/db`                   | Công khai             | Kiểm tra kết nối CSDL `cinema_payment` (`SELECT 1`, lỗi trả `503 DATABASE_UNAVAILABLE`)             |
| `GET`       | `/openapi.json`                | Công khai             | Đặc tả OpenAPI 3.1 sinh từ schema Zod                                                               |
| `POST`      | `/api/v1/payments/sessions`    | S2S `payment:write`   | Tạo phiên thanh toán giả lập (`201`, `409` nếu đơn đã thanh toán)                                   |
| `GET`       | `/api/v1/payments`             | S2S `payment:read`    | Danh sách giao dịch có phân trang (`pageSize <= 100`), lọc `bookingCode`/`status`                   |
| `GET`       | `/api/v1/payments/:id`         | S2S `payment:read`    | Xem chi tiết phiên thanh toán theo UUID (`200`, `404`)                                              |
| `POST`      | `/api/v1/payments/:id/confirm` | S2S `payment:write`   | Xác nhận `succeeded` hoặc `failed` (`200`, `409` sai trạng thái/trùng đơn)                          |
| `POST`      | `/api/v1/payments/:id/refund`  | S2S `payment:refund`  | Hoàn tiền giao dịch đã `succeeded` (`200`, `409`; `reason` chỉ ghi log `pino`, không lưu cột CSDL)  |
| `GET`       | `/checkout/:id`                | Checkout token        | Trang HTML thanh toán giả lập (`PAYMENT_PROVIDER=mock`) hoặc VietQR SePay (`sepay`)                 |
| `POST`      | `/checkout/:id/confirm`        | Checkout token        | Nút xác nhận trên trang giả lập (`PAYMENT_PROVIDER=mock`), chỉ nhận `outcome` (`200`, `401`, `409`) |
| `GET`       | `/checkout/:id/status`         | Checkout token        | Kiểm tra trạng thái giao dịch cho trang VietQR (`PAYMENT_PROVIDER=sepay`)                           |
| `GET`       | `/checkout/:id/return`         | Checkout token        | Trang hiển thị kết quả sau khi thanh toán hoặc hủy (`PAYMENT_PROVIDER=sepay`)                       |
| `POST`      | `/api/v1/webhooks/sepay`       | Authorization: Apikey | Nhận Webhook từ SePay Test Mode, xác thực API Key và xử lý idempotent (`200`, `401`, `422`, `503`)  |

Vòng đời trạng thái giao dịch: `pending` -> `succeeded` | `failed`; `succeeded` -> `refunded`.

## 3. Biến môi trường & CSDL

- Biến bắt buộc: `PAYMENT_PORT`, `PAYMENT_DATABASE_URL`, `PAYMENT_WEBHOOK_HMAC_SECRET`, `CORE_WEBHOOK_URL`, `INTERNAL_API_KEY`, `SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64`, `CHECKOUT_TOKEN_SECRET` (xem `.env.example` ở gốc repo); `NODE_ENV` tùy chọn, mặc định `development`; `LOG_LEVEL` tùy chọn, mặc định `info`.
- Chuyển đổi nhà cung cấp thanh toán qua `PAYMENT_PROVIDER`:
  - `mock` (mặc định): dùng trang thanh toán giả lập nội bộ, giữ nguyên toàn bộ test tự động và CI.
  - `sepay` (SePay Test Mode VietQR + Webhook): hiển thị mã VietQR SePay tại `/checkout/:id`, tự kiểm tra trạng thái qua `/checkout/:id/status`, nhận webhook chuyển khoản `POST /api/v1/webhooks/sepay` xác thực bằng `Authorization: Apikey <SEPAY_API_KEY>`. Cần khai báo `WEB_APP_URL`, `SEPAY_BANK_CODE`, `SEPAY_ACCOUNT_NUMBER`, `SEPAY_API_KEY` (tùy chọn `SEPAY_ACCOUNT_NAME`). Tuyệt đối không commit khóa thật vào git.
  - **Cấu hình retry Webhook trên SePay**: bật tùy chọn gửi lại (retry) khi nhận HTTP lỗi (`5xx`) để khi Core API tạm thời khởi động lại (cold start trên Render Free), Payment trả `503` và SePay tự gửi lại Webhook cho tới khi Core API xác nhận đơn thành công.
  - **Lưu ý về hoàn tiền**: API `POST /api/v1/payments/:id/refund` hiện chỉ cập nhật trạng thái `refunded` trong CSDL và phát webhook sang Core API, **chưa chuyển tiền thật** về tài khoản ngân hàng của khách (chỉ phù hợp cho môi trường đồ án / SePay Test Mode, chưa dùng cho tài khoản ngân hàng thật).
- CSDL sở hữu: `cinema_payment`. Migration (Knex 3, ES Module) nằm trong `src/db/migrations`.

| Bảng                   | Ý nghĩa                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| `payment_transactions` | Phiên thanh toán giả lập và hoàn tiền, liên kết logic với `cinema_core.bookings` qua `booking_code`          |
| `webhook_deliveries`   | Nhật ký gửi Webhook ký HMAC-SHA256 sang `services/api` (`event_id`, `event_type`, `http_status`, `attempts`) |

_(Lưu ý SOA: dịch vụ này chỉ đọc và ghi trên CSDL của chính nó, không truy cập trực tiếp bảng của dịch vụ khác.)_

## 4. Chạy & kiểm thử

- Chạy local (đọc `.env` ở gốc repo nếu có): `npm --workspace=@cinema/payment run dev` -> `http://localhost:3001/health`
- CSDL: `npm --workspace=@cinema/payment run db:migrate` · `db:rollback`. Docker Compose tự chạy `db:migrate` khi container khởi động.
- Chạy kiểm thử: `npm --workspace=@cinema/payment run test`. Kiểm thử tích hợp (`test/*.integration.test.js`) chỉ chạy khi có `TEST_PAYMENT_DATABASE_URL` trỏ tới **CSDL trống dành riêng cho test**; CI tự cấp PostgreSQL 17 cho biến này.
