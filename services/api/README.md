# Dịch vụ: `services/api` (Core API Service)

## 1. Chức năng chính

- Auth, Catalog, Cinemas, Showtimes, Booking, Check-in, Reports, SSR Share.
- Đăng ký tài khoản (`bcrypt`, kiểm chứng Zod) và xác thực email: mã xác thực chỉ lưu bản băm SHA-256, hạn 24 giờ, dùng một lần; liên kết xác thực được gửi qua `services/notification`.
- Khi khởi động, kiểm chứng biến môi trường bằng Zod (`src/config/env.js`); thiếu/sai biến sẽ in danh sách lỗi và thoát với mã 1.
- Ghi log JSON bằng `pino` (`@cinema/observability`): mọi phản hồi có header `x-request-id`, log của cùng một request có chung `requestId`, token/mật khẩu bị che.
- Lỗi trả về dạng chuẩn `{ "error": { "code", "message", "details?", "requestId" } }`, không lộ stack trace hay lỗi thô của PostgreSQL. Response người dùng chỉ gồm các trường trong whitelist (`src/modules/auth/user.dto.js`), không bao giờ có `password_hash`.

## 2. Danh sách Endpoint chính

| Phương thức | Đường dẫn                   | Quyền truy cập | Mô tả                                                                 |
| ----------- | --------------------------- | -------------- | --------------------------------------------------------------------- |
| `GET`       | `/health`                   | Công khai      | Kiểm tra dịch vụ đang chạy                                            |
| `GET`       | `/api-docs/`                | Công khai      | Giao diện tài liệu API tương tác Swagger UI (sinh từ OpenAPI 3.1)     |
| `POST`      | `/api/v1/auth/register`     | Công khai      | Đăng ký `customer`: 201, 409 trùng email, 422 dữ liệu sai             |
| `POST`      | `/api/v1/auth/verify-email` | Công khai      | Xác thực email bằng `{ token }`: 200, 400 mã sai/đã dùng/hết hạn      |
| `GET`       | `/api/v1/showtimes`         | Nội bộ/Quản lý | Danh sách suất chiếu có phân trang, sắp xếp whitelist, lọc `cinemaId` |
| `GET`       | `/api/v1/showtimes/:id`     | Nội bộ/Quản lý | Chi tiết một suất chiếu theo UUID (`200`, `404`)                      |
| `POST`      | `/api/v1/showtimes`         | Quản lý/Admin  | Tạo suất chiếu, tự tính `endsAt`, chặn trùng giờ cùng phòng (`409`)   |
| `PATCH`     | `/api/v1/showtimes/:id`     | Quản lý/Admin  | Cập nhật suất chiếu ở trạng thái `draft`, kiểm tra trùng giờ (`409`)  |
| `DELETE`    | `/api/v1/showtimes/:id`     | Quản lý/Admin  | Xóa suất chiếu ở trạng thái `draft` (`204`, `409` nếu đã mở bán)      |

## 3. Biến môi trường & CSDL

- Biến bắt buộc: `API_PORT`, `CORE_DATABASE_URL`, `CORS_ORIGIN`, `NOTIFICATION_SERVICE_URL`, `WEB_APP_URL` (xem `.env.example` ở gốc repo). Tùy chọn: `NODE_ENV` (mặc định `development`), `LOG_LEVEL` (mặc định `info`), `BCRYPT_ROUNDS` (mặc định `12`), `SHOWTIME_CLEANING_MINUTES` (mặc định `15`).
- CSDL sở hữu: `cinema_core`. Migration và seed (Knex 3, ES Module) nằm trong `src/db/migrations` và `src/db/seeds`.

| Bảng                  | Ý nghĩa                                                                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`               | Tài khoản: `email` (UNIQUE, chữ thường), `password_hash`, `full_name`, `phone`, `role`, `cinema_id`, `email_verified_at`                                         |
| `refresh_tokens`      | Bản băm refresh token theo họ `family_id`, phục vụ xoay vòng và phát hiện dùng lại (issue #14)                                                                   |
| `email_verifications` | Bản băm mã xác thực email, `expires_at`, `used_at`                                                                                                               |
| `showtimes`           | Lịch suất chiếu (`movie_id`, `auditorium_id`, `cinema_id`, `starts_at`, `ends_at`, `format`, `status`) kèm exclusion constraint chống trùng giờ cùng phòng chiếu |

_(Lưu ý SOA: dịch vụ này chỉ đọc và ghi trên CSDL của chính nó, không truy cập trực tiếp bảng của dịch vụ khác.)_

## 4. Chạy & kiểm thử

- Chạy local (đọc `.env` ở gốc repo nếu có): `npm --workspace=@cinema/api run dev` → `http://localhost:3000/health` và Swagger UI tại `http://localhost:3000/api-docs/`
- Kiểm tra đặc tả OpenAPI 3.1 (Redocly): `npm run openapi:lint` (hoặc `npm --workspace=@cinema/api run openapi:lint`)
- CSDL: `npm --workspace=@cinema/api run db:migrate` · `db:rollback` · `db:seed` (seed chạy lại nhiều lần không tạo trùng). Docker Compose tự chạy `db:migrate` và `db:seed` khi container khởi động.
- Chạy kiểm thử: `npm --workspace=@cinema/api run test`. Kiểm thử tích hợp (`test/*.integration.test.js`) chỉ chạy khi có `TEST_CORE_DATABASE_URL` trỏ tới **CSDL trống dành riêng cho test** (mọi bảng bị xóa và tạo lại); CI tự cấp PostgreSQL 17 cho biến này.
