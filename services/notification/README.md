# Dịch vụ: `services/notification` (Notification Service)

## 1. Chức năng chính

- Gửi email xác thực tài khoản qua Nodemailer (SMTP). Khi chạy local/Docker, thư được gửi vào hộp thư giả lập **Mailpit** (`http://localhost:8025`).
- Gửi email vé điện tử kèm mã QR, email xác nhận hủy vé và email hoàn tiền do thanh toán muộn. Ảnh QR (PNG, thư viện `qrcode`) đính kèm inline `cid:ticket-qr` nên hiện được trên cả Mailpit và Gmail.
- Dịch vụ **không giữ khóa ký QR**: Core API ký bằng `signQrTicket` rồi gửi `qrPayload`. Payload thiếu chữ ký, khác mã đặt chỗ hoặc chứa trường khác (email, SĐT, họ tên) bị từ chối 422.
- Email HTML tiếng Việt có dấu kèm bản text thuần; mọi dữ liệu người dùng (họ tên, tên phim, rạp, combo, `verifyUrl`) đi qua `escapeHtml` / tagged template `markup` (`src/templates/html.js`) để chống XSS. `verifyUrl` chỉ nhận `http(s)`, chặn `javascript:`/`data:`.
- Body được kiểm chứng bằng schema Zod dùng chung `@cinema/shared-schemas/notification` (Core API gửi, dịch vụ này nhận), sai thì trả 422.
- Đặc tả **OpenAPI 3.1** tại `GET /openapi.json` (`src/openapi.js`); schema body sinh trực tiếp từ schema Zod bằng `z.toJSONSchema` nên không lệch mã nguồn.
- Khi khởi động, kiểm chứng biến môi trường bằng Zod (`src/config/env.js`); thiếu/sai biến sẽ in danh sách lỗi và thoát với mã 1.
- Ghi log JSON bằng `pino` (`@cinema/observability`): mọi phản hồi có header `x-request-id`, log của cùng một request có chung `requestId` với Core API, token/mật khẩu bị che.

## 2. Danh sách Endpoint chính

| Phương thức | Đường dẫn                                    | Quyền truy cập          | Mô tả                                  |
| ----------- | -------------------------------------------- | ----------------------- | -------------------------------------- |
| `GET`       | `/health`                                    | Công khai               | Kiểm tra dịch vụ đang chạy             |
| `GET`       | `/openapi.json`                              | Công khai               | Đặc tả OpenAPI 3.1 của dịch vụ         |
| `POST`      | `/api/v1/notifications/email-verification`   | Nội bộ (Core API gọi)\* | Gửi email xác thực đăng ký tài khoản   |
| `POST`      | `/api/v1/notifications/booking-confirmation` | Nội bộ (Core API gọi)\* | Gửi email vé điện tử kèm mã QR         |
| `POST`      | `/api/v1/notifications/booking-cancelled`    | Nội bộ (Core API gọi)\* | Gửi email xác nhận khách hủy vé        |
| `POST`      | `/api/v1/notifications/booking-refunded`     | Nội bộ (Core API gọi)\* | Gửi email hoàn tiền do thanh toán muộn |

\* Cần đồng thời header `x-api-key` và Service Token Ed25519 (`Authorization: Bearer`, hạn 60 giây, `aud=cinema-notification`, `scope=notification:send`); thiếu hoặc sai trả `401`.

### `POST /api/v1/notifications/email-verification`

```json
{
  "to": "khach.moi@example.com",
  "fullName": "Nguyễn Khách Mới",
  "verifyUrl": "http://localhost:5173/verify-email?token=abc123"
}
```

Mã phản hồi, dùng chung cho mọi endpoint gửi email:

| Mã    | Khi nào                                                             | Body                                                 |
| ----- | ------------------------------------------------------------------- | ---------------------------------------------------- |
| `202` | Máy chủ SMTP/Gmail đã nhận thư                                      | `{ "data": { "messageId": "<...@cinemavn.demo>" } }` |
| `400` | Body không phải JSON (`INVALID_JSON`)                               | `{ "error": { code, message, requestId } }`          |
| `401` | Thiếu/sai API key, token, `aud`, `scope` hoặc token hết hạn         | như trên                                             |
| `413` | Body vượt 16 KB (`PAYLOAD_TOO_LARGE`)                               | như trên                                             |
| `422` | Sai dữ liệu (`VALIDATION_ERROR`)                                    | như trên, kèm `details: [{ field, message }]`        |
| `502` | SMTP/Gmail từ chối hoặc không kết nối được (`MAIL_DELIVERY_FAILED`) | như trên; lỗi gốc chỉ ghi log                        |

### Email đơn đặt vé

Cả ba endpoint đều cần `to`, `customerName`, `bookingCode`, và thêm:

| Endpoint               | Trường riêng                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `booking-confirmation` | `totalAmountVnd`, `qrPayload` (chuỗi `signQrTicket` trả về), `ticket` tùy chọn                    |
| `booking-cancelled`    | `refundAmountVnd` (`0` nếu không hoàn), `refunded` (`false` khi còn chờ xử lý), `ticket` tùy chọn |
| `booking-refunded`     | `amountVnd`, `reason` (ví dụ `LATE_PAYMENT_BOOKING_EXPIRED`), `refunded`                          |

`ticket` gồm `movieTitle`, `cinemaName`, `cinemaAddress`, `auditoriumName`, `startsAt`, `seats`, `concessions`. Core API lấy bằng `loadBookingTicketDetails(db, bookingId)` (`services/api/src/modules/bookings/booking-ticket-details.js`). Thiếu `ticket` thì email vẫn gửi nhưng không có phim, rạp, giờ chiếu và ghế.

## 3. Biến môi trường & CSDL

- Biến bắt buộc: `NOTIFICATION_PORT`, `MAIL_FROM`, `INTERNAL_API_KEY`, `SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64` và nhóm biến theo `MAIL_TRANSPORT` (xem `.env.example` ở gốc repo); `NODE_ENV` tùy chọn, mặc định `development`; `LOG_LEVEL` tùy chọn, mặc định `info`.
- `MAIL_TRANSPORT=smtp` (mặc định): cần `SMTP_HOST`, `SMTP_PORT`; `SMTP_USER`/`SMTP_PASS` khai báo cùng nhau khi máy chủ yêu cầu đăng nhập.
- `MAIL_TRANSPORT=gmail-api`: gửi qua Gmail API (HTTPS) khi nền tảng chặn cổng SMTP; cần `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` (cách lấy: `docs/deploy-cloud.md` mục 2).
- `SMTP_PORT=465` dùng TLS ngay từ đầu; cổng khác (Mailpit `1025`) gửi thường, tự STARTTLS nếu máy chủ hỗ trợ.
- CSDL sở hữu: không có (dịch vụ không lưu dữ liệu riêng).

_(Lưu ý SOA: dịch vụ này chỉ đọc và ghi trên CSDL của chính nó, không truy cập trực tiếp bảng của dịch vụ khác.)_

## 4. Chạy & kiểm thử

- Chạy cả hệ thống: `docker compose up --build`, đăng ký tài khoản qua `POST http://localhost:3000/api/v1/auth/register` rồi mở `http://localhost:8025` để xem email.
- Chạy riêng dịch vụ (đọc `.env` ở gốc repo, đổi `SMTP_HOST=localhost`): `docker compose up -d mailpit` rồi `npm --workspace=@cinema/notification run dev` → `http://localhost:3002/health`
- Gửi thử một email: đăng ký tài khoản qua Core API như trên. Gọi thẳng endpoint bằng `curl` sẽ nhận `401` vì cần Service Token do Core API ký.
- Chạy kiểm thử: `npm --workspace=@cinema/notification run test`. Kiểm thử gửi thư thật vào Mailpit (`test/mailpit.integration.test.js`) chỉ chạy khi có `TEST_MAILPIT_URL` (CI tự cấp Mailpit):

  ```bash
  docker compose up -d mailpit
  TEST_MAILPIT_URL=http://localhost:8025 npm --workspace=@cinema/notification run test
  ```
