# Dịch vụ: `services/api` (Core API Service)

## 1. Chức năng chính

- Auth, Catalog, Cinemas, Showtimes, Booking, Check-in, Reports, SSR Share.
- Đăng ký tài khoản (`bcrypt`, kiểm chứng Zod) và xác thực email: mã xác thực chỉ lưu bản băm SHA-256, hạn 24 giờ, dùng một lần; liên kết xác thực được gửi qua `services/notification`.
- Đăng nhập JWT (BR-08): Access Token HS256 ký bằng `jose`, hạn 15 phút, kiểm tra `iss`, `aud`, `exp` và chỉ chấp nhận thuật toán `HS256` (chặn `alg: none`). Refresh token ngẫu nhiên 256 bit chỉ lưu bản băm SHA-256 trong `refresh_tokens`, gửi qua cookie `refresh_token` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/v1/auth`), hạn 7 ngày.
- Mỗi lần `/auth/refresh` thu hồi token cũ và cấp token mới cùng họ (`family_id`). Gửi lại token đã thu hồi bị coi là token bị đánh cắp: thu hồi cả họ, kể cả phiên mới nhất, và ghi log cảnh báo.
- Gọi dịch vụ nội bộ qua `src/clients` (`notification-client.js`, `payment-client.js`): mỗi lời gọi kèm API key và Service Token Ed25519 mới, hạn 60 giây.
- Bảo mật HTTP (Issue #39): header `helmet` (CSP, HSTS, nosniff, chống nhúng iframe), CORS whitelist kèm `credentials`, `/auth/refresh` và `/auth/logout` trả `403 ORIGIN_NOT_ALLOWED` với origin lạ, body tối đa 100kb (`413`). Rate limit (`429` kèm `Retry-After`) đếm trong bộ nhớ của từng tiến trình: 600 request/phút/IP cho toàn API và giới hạn riêng ở bảng dưới. Kết quả kiểm thử: [`docs/security-checklist.md`](../../docs/security-checklist.md).
- Admin đổi `role` hoặc `cinemaId` của một người dùng sẽ thu hồi mọi refresh token còn hiệu lực của người đó. Access Token đã cấp vẫn dùng được tới khi hết hạn (tối đa 15 phút).
- Khi khởi động, kiểm chứng biến môi trường bằng Zod (`src/config/env.js`); thiếu/sai biến sẽ in danh sách lỗi và thoát với mã 1.
- Ghi log JSON bằng `pino` (`@cinema/observability`): mọi phản hồi có header `x-request-id`, log của cùng một request có chung `requestId`, token/mật khẩu bị che.
- Lỗi trả về dạng chuẩn `{ "error": { "code", "message", "details?", "requestId" } }`, không lộ stack trace hay lỗi thô của PostgreSQL. Response người dùng chỉ gồm các trường trong whitelist (`src/modules/auth/user.dto.js`), không bao giờ có `password_hash`.

## 2. Danh sách Endpoint chính

| Phương thức | Đường dẫn                          | Quyền truy cập | Mô tả                                                                                               |
| ----------- | ---------------------------------- | -------------- | --------------------------------------------------------------------------------------------------- |
| `GET`       | `/health`                          | Công khai      | Kiểm tra dịch vụ đang chạy                                                                          |
| `GET`       | `/api-docs/`                       | Công khai      | Giao diện tài liệu API tương tác Swagger UI (sinh từ OpenAPI 3.1)                                   |
| `POST`      | `/api/v1/auth/register`            | Công khai      | Đăng ký `customer`: 201, 409 trùng email, 422 dữ liệu sai                                           |
| `POST`      | `/api/v1/auth/verify-email`        | Công khai      | Xác thực email bằng `{ token }`: 200, 400 mã sai/đã dùng/hết hạn                                    |
| `POST`      | `/api/v1/auth/resend-verification` | Công khai      | Gửi lại email xác thực: luôn 202 với email hợp lệ, không lộ email đã đăng ký                        |
| `POST`      | `/api/v1/auth/login`               | Công khai      | Đăng nhập: 200 kèm Access Token và cookie refresh token, 401 sai thông tin, 403 chưa xác thực email |
| `POST`      | `/api/v1/auth/refresh`             | Cookie         | Xoay vòng refresh token: 200 cặp token mới, 401 sai/hết hạn/bị dùng lại                             |
| `POST`      | `/api/v1/auth/logout`              | Cookie         | Thu hồi cả họ token của phiên và xóa cookie: luôn 204                                               |
| `GET`       | `/api/v1/auth/me`                  | Bearer token   | Hồ sơ người dùng đang đăng nhập: 200, 401 thiếu/sai/hết hạn token                                   |
| `PATCH`     | `/api/v1/auth/me`                  | Bearer token   | Cập nhật họ tên, số điện thoại: 200, 401, 422                                                       |
| `GET`       | `/api/v1/bookings/me`              | Bearer token   | Lịch sử đặt vé của tài khoản, phân trang, lọc `status`, `checkedIn`: 200, 401, 422                  |
| `POST`      | `/api/v1/assistant/chat`           | Công khai      | Hỏi trợ lý ảo (Gemini) về phim, suất chiếu, giá vé, chính sách: 200, 422, 429, 502, 503, 504        |
| `GET`       | `/api/v1/showtimes`                | Công khai      | Danh sách suất chiếu có phân trang, sắp xếp whitelist, lọc `cinemaId`                               |
| `GET`       | `/api/v1/showtimes/:id`            | Công khai      | Chi tiết một suất chiếu theo UUID (`200`, `404`)                                                    |
| `POST`      | `/api/v1/showtimes`                | Bảo vệ (guard) | Tạo suất chiếu, tự tính `endsAt`, chặn trùng giờ cùng phòng (`409`); fail-closed `401`/`403`        |
| `PATCH`     | `/api/v1/showtimes/:id`            | Bảo vệ (guard) | Cập nhật suất chiếu ở trạng thái `draft`, kiểm tra trùng giờ (`409`); fail-closed `401`/`403`       |
| `DELETE`    | `/api/v1/showtimes/:id`            | Bảo vệ (guard) | Xóa suất chiếu ở trạng thái `draft` (`204`, `409` nếu đã mở bán); fail-closed `401`/`403`           |

### Giới hạn tần suất riêng

| Endpoint                         | Giới hạn                                     | Đếm theo          |
| -------------------------------- | -------------------------------------------- | ----------------- |
| `POST /auth/login`               | 10 lần/phút (`LOGIN_RATE_LIMIT_MAX`)         | IP                |
| `POST /auth/login`               | 20 lần/5 phút                                | Email đăng nhập   |
| `POST /auth/register`            | 10 lần/15 phút (`REGISTER_RATE_LIMIT_MAX`)   | IP                |
| `POST /auth/verify-email`        | 10 lần/phút                                  | IP                |
| `POST /auth/resend-verification` | 5 lần/15 phút                                | IP                |
| `POST /auth/resend-verification` | 3 lần/15 phút                                | Email nhận        |
| `POST /auth/refresh`             | 60 lần/phút                                  | IP                |
| `POST /holds`                    | 20 lần/phút, tối đa 5 phiên giữ ghế mới/phút | IP                |
| `POST /bookings`                 | 10 lần/phút                                  | Tài khoản hoặc IP |
| `POST /staff/check-in`           | 60 lần/phút                                  | Tài khoản         |
| `POST /assistant/chat`           | 10 lần/phút (`ASSISTANT_RATE_LIMIT_MAX`)     | IP                |

### Lưu ý cho SPA (`apps/web`, Task #31)

- Giữ Access Token trong bộ nhớ (không lưu `localStorage`), gửi qua header `Authorization: Bearer <token>`.
- Gọi `/auth/login`, `/auth/refresh`, `/auth/logout` với `credentials: 'include'` để trình duyệt nhận và gửi cookie.
- Chỉ cho chạy một request `/auth/refresh` tại một thời điểm (dùng chung một Promise): hai request song song cùng cookie sẽ bị coi là dùng lại token và cả phiên bị thu hồi.
- `/auth/refresh` trả `429` nghĩa là gọi quá nhanh, phiên vẫn còn hiệu lực: chờ theo `Retry-After`, không xóa phiên đăng nhập.

## 3. Biến môi trường & CSDL

- Biến bắt buộc: `API_PORT`, `CORE_DATABASE_URL`, `CORS_ORIGIN`, `NOTIFICATION_SERVICE_URL`, `WEB_APP_URL` (xem `.env.example` ở gốc repo), `JWT_ACCESS_SECRET` (tối thiểu 32 byte), `JWT_ISSUER`, `JWT_AUDIENCE`. Tùy chọn: `NODE_ENV` (mặc định `development`), `LOG_LEVEL` (mặc định `info`), `BCRYPT_ROUNDS` (mặc định `12`), `SHOWTIME_CLEANING_MINUTES` (mặc định `15`), `RATE_LIMIT_MAX` (mặc định `600`), `LOGIN_RATE_LIMIT_MAX` và `REGISTER_RATE_LIMIT_MAX` (mặc định `10`), `GEMINI_API_KEY` (trống thì trợ lý ảo trả `503`), `GEMINI_MODEL` (mặc định `gemini-3.5-flash-lite`), `GEMINI_TIMEOUT_MS` (mặc định `20000`), `ASSISTANT_RATE_LIMIT_MAX` (mặc định `10`), `TRUST_PROXY` (mặc định `false`; production không nhận `true`), `REFRESH_COOKIE_SECURE` (mặc định `true`; `.env.example` đặt `false` để chạy local qua http).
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
