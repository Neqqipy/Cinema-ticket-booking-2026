# Dịch vụ: `services/api` (Core API Service)

## 1. Chức năng chính

- Auth, Catalog, Cinemas, Showtimes, Booking, Check-in, Reports, SSR Share.
- Đăng ký tài khoản (`bcrypt`, kiểm chứng Zod) và xác thực email: mã xác thực chỉ lưu bản băm SHA-256, hạn 24 giờ, dùng một lần; liên kết xác thực được gửi qua `services/notification`.
- Đăng nhập JWT (BR-08): Access Token HS256 ký bằng `jose`, hạn 15 phút, kiểm tra `iss`, `aud`, `exp` và chỉ chấp nhận thuật toán `HS256` (chặn `alg: none`). Refresh token ngẫu nhiên 256 bit chỉ lưu bản băm SHA-256 trong `refresh_tokens`, gửi qua cookie `refresh_token` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/v1/auth`), hạn 7 ngày.
- Mỗi lần `/auth/refresh` thu hồi token cũ và cấp token mới cùng họ (`family_id`). Gửi lại token đã thu hồi bị coi là token bị đánh cắp: thu hồi cả họ, kể cả phiên mới nhất, và ghi log cảnh báo.
- Gọi dịch vụ nội bộ qua `src/clients` (`notification-client.js`, `payment-client.js`): mỗi lời gọi kèm API key và Service Token Ed25519 mới, hạn 60 giây.
- Bảo mật HTTP (Issue #39): header `helmet` (CSP, HSTS, nosniff, chống nhúng iframe), CORS whitelist kèm `credentials`, `/auth/refresh` và `/auth/logout` trả `403 ORIGIN_NOT_ALLOWED` với origin lạ, body tối đa 100kb (`413`). Rate limit (`429` kèm `Retry-After`) đếm trong bộ nhớ của từng tiến trình: 600 request/phút/IP cho toàn API và giới hạn riêng ở bảng dưới. Kết quả kiểm thử: [`docs/security-checklist.md`](../../docs/security-checklist.md).
- Đơn `pending_payment` quá 20 phút chưa thanh toán tự chuyển sang `expired` và trả ghế: quét khi khởi động và mỗi phút một lần. Tiền về sau đó được hoàn tự động (`LATE_PAYMENT_BOOKING_EXPIRED`).
- Admin đổi `role` hoặc `cinemaId` của một người dùng sẽ thu hồi mọi refresh token còn hiệu lực của người đó. Access Token đã cấp vẫn dùng được tới khi hết hạn (tối đa 15 phút).
- Khi khởi động, kiểm chứng biến môi trường bằng Zod (`src/config/env.js`); thiếu/sai biến sẽ in danh sách lỗi và thoát với mã 1.
- Ghi log JSON bằng `pino` (`@cinema/observability`): mọi phản hồi có header `x-request-id`, log của cùng một request có chung `requestId`, token/mật khẩu bị che.
- Lỗi trả về dạng chuẩn `{ "error": { "code", "message", "details?", "requestId" } }`, không lộ stack trace hay lỗi thô của PostgreSQL. Response người dùng chỉ gồm các trường trong whitelist (`src/modules/auth/user.dto.js`), không bao giờ có `password_hash`.

## 2. Danh sách Endpoint chính

| Phương thức             | Đường dẫn                                                                 | Quyền truy cập            | Mô tả                                                                                               |
| ----------------------- | ------------------------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------- |
| `GET`                   | `/health`                                                                 | Công khai                 | Kiểm tra dịch vụ đang chạy                                                                          |
| `GET`                   | `/api-docs/`                                                              | Công khai                 | Giao diện tài liệu API tương tác Swagger UI (sinh từ OpenAPI 3.1)                                   |
| `POST`                  | `/api/v1/auth/register`                                                   | Công khai                 | Đăng ký `customer`: 201, 409 trùng email, 422 dữ liệu sai                                           |
| `POST`                  | `/api/v1/auth/verify-email`                                               | Công khai                 | Xác thực email bằng `{ token }`: 200, 400 mã sai/đã dùng/hết hạn                                    |
| `POST`                  | `/api/v1/auth/resend-verification`                                        | Công khai                 | Gửi lại email xác thực: luôn 202 với email hợp lệ, không lộ email đã đăng ký                        |
| `POST`                  | `/api/v1/auth/login`                                                      | Công khai                 | Đăng nhập: 200 kèm Access Token và cookie refresh token, 401 sai thông tin, 403 chưa xác thực email |
| `POST`                  | `/api/v1/auth/refresh`                                                    | Cookie                    | Xoay vòng refresh token: 200 cặp token mới, 401 sai/hết hạn/bị dùng lại                             |
| `POST`                  | `/api/v1/auth/logout`                                                     | Cookie                    | Thu hồi cả họ token của phiên và xóa cookie: luôn 204                                               |
| `GET`                   | `/api/v1/auth/me`                                                         | Bearer token              | Hồ sơ người dùng đang đăng nhập: 200, 401 thiếu/sai/hết hạn token                                   |
| `PATCH`                 | `/api/v1/auth/me`                                                         | Bearer token              | Cập nhật họ tên, số điện thoại: 200, 401, 422                                                       |
| `GET`                   | `/api/v1/bookings/me`                                                     | Bearer token              | Lịch sử đặt vé của tài khoản, phân trang, lọc `status`, `checkedIn`: 200, 401, 422                  |
| `POST`                  | `/api/v1/assistant/chat`                                                  | Công khai                 | Hỏi trợ lý ảo (Gemini) về phim, suất chiếu, giá vé, chính sách: 200, 422, 429, 502, 503, 504        |
| `GET`                   | `/api/v1/showtimes`                                                       | Công khai                 | Danh sách suất chiếu có phân trang, sắp xếp whitelist, lọc `cinemaId`, `movieId`, `format`, `date`  |
| `GET`                   | `/api/v1/showtimes/:id`                                                   | Công khai                 | Chi tiết một suất chiếu theo UUID (`200`, `404`)                                                    |
| `GET`                   | `/api/v1/showtimes/:id/seats`                                             | Công khai / Hold          | Trạng thái sơ đồ ghế suất chiếu (`available`, `held`, `booked`, `unavailable`)                      |
| `POST`                  | `/api/v1/showtimes`                                                       | Manager/Admin             | Tạo suất chiếu, tự tính `endsAt`, chặn trùng giờ cùng phòng (`409`); fail-closed `401`/`403`        |
| `PATCH`                 | `/api/v1/showtimes/:id`                                                   | Manager/Admin             | Cập nhật suất chiếu ở trạng thái `draft`, kiểm tra trùng giờ (`409`); fail-closed `401`/`403`       |
| `PATCH`                 | `/api/v1/showtimes/:id/status`                                            | Manager/Admin             | Chuyển vòng đời trạng thái (`draft` -> `on_sale` -> `started` -> `completed` / `cancelled`)         |
| `DELETE`                | `/api/v1/showtimes/:id`                                                   | Manager/Admin             | Xóa suất chiếu ở trạng thái `draft` (`204`, `409` nếu đã mở bán); fail-closed `401`/`403`           |
| `GET`                   | `/api/v1/movies/search`                                                   | Công khai                 | Tìm kiếm và lọc phim (`q`, `status`, `genreId`, `format`, phân trang)                               |
| `GET`                   | `/api/v1/movies/autocomplete`                                             | Công khai                 | Gợi ý nhanh phim theo từ khóa                                                                       |
| `GET`                   | `/api/v1/movies/:slug`                                                    | Công khai                 | Chi tiết phim theo slug                                                                             |
| `GET/POST/PATCH/DELETE` | `/api/v1/movies`, `/api/v1/genres`                                        | Công khai đọc / Admin ghi | CRUD danh mục phim và thể loại                                                                      |
| `GET/POST/PATCH/DELETE` | `/api/v1/cinemas`, `/api/v1/auditoriums`, `/api/v1/auditoriums/:id/seats` | Công khai đọc / Admin ghi | CRUD cụm rạp, phòng chiếu và ma trận ghế                                                            |
| `GET/POST/PATCH/DELETE` | `/api/v1/pricing-rules`, `/api/v1/concessions`                            | Công khai đọc / Admin ghi | Cấu hình bảng giá vé và combo bắp nước                                                              |
| `GET/PATCH`             | `/api/v1/admin/users`, `/api/v1/admin/users/:id`                          | Admin                     | Quản lý danh sách người dùng, đổi vai trò và cụm rạp phụ trách (thu hồi refresh token cũ)           |
| `POST/DELETE`           | `/api/v1/holds`, `/api/v1/holds/:token`                                   | Công khai / Bearer        | Giữ ghế tạm thời theo TTL (khóa giao dịch chống race condition) và nhả ghế                          |
| `POST`                  | `/api/v1/bookings`                                                        | Công khai / Bearer        | Tạo đơn đặt vé Customer hoặc Guest Checkout, tính giá phía server và gọi `services/payment`         |
| `POST`                  | `/api/v1/bookings/lookup`                                                 | Công khai (rate limit)    | Tra cứu vé bằng `bookingCode` + `email` (che PII, `Cache-Control: no-store`)                        |
| `POST`                  | `/api/v1/bookings/:code/cancel`                                           | Chủ đơn / Guest email     | Hủy vé theo chính sách thời gian trước giờ chiếu, nhả ghế và gọi hoàn tiền                          |
| `GET`                   | `/api/v1/bookings`                                                        | Manager/Admin             | Danh sách đơn đặt chỗ theo phạm vi cụm rạp `scopeToCinema`                                          |
| `POST`                  | `/api/v1/staff/check-in`                                                  | Staff/Manager/Admin       | Soát vé bằng mã đặt chỗ hoặc QR có chữ ký HMAC (chặn soát trùng `409`, sai rạp `403`/`404`)         |
| `GET`                   | `/api/v1/staff/showtimes/:id/attendees`                                   | Staff/Manager/Admin       | Danh sách khán giả và tiến độ check-in theo suất chiếu                                              |
| `GET`                   | `/api/v1/analytics/overview`                                              | Manager/Admin             | Thống kê doanh thu, số vé bán, tỉ lệ lấp đầy theo thời gian, phim và cụm rạp                        |
| `POST`                  | `/api/v1/webhooks/payment`                                                | HMAC-SHA256               | Nhận webhook thanh toán/hoàn tiền từ `services/payment` (chống phát lại & idempotent)               |
| `GET`                   | `/share/movies/:slug`                                                     | Công khai (SSR)           | Trang chia sẻ phim SSR kèm thẻ OpenGraph và escape XSS                                              |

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

- Biến bắt buộc: `API_PORT`, `CORE_DATABASE_URL`, `CORS_ORIGIN`, `NOTIFICATION_SERVICE_URL`, `PAYMENT_SERVICE_URL`, `INTERNAL_API_KEY`, `SERVICE_TOKEN_ED25519_PRIVATE_KEY_BASE64`, `WEB_APP_URL`, `JWT_ACCESS_SECRET`, `QR_TICKET_HMAC_SECRET`, `PAYMENT_WEBHOOK_HMAC_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE` (xem `.env.example` ở gốc repo). Các khóa bí mật và JWT phải tối thiểu 32 byte.
- Tùy chọn chính: `NODE_ENV` (mặc định `development`), `LOG_LEVEL` (mặc định `info`), `DB_SSL`, `DB_POOL_MIN`/`DB_POOL_MAX`, `DB_STATEMENT_TIMEOUT_MS`, `BCRYPT_ROUNDS` (mặc định `12`), `SHOWTIME_CLEANING_MINUTES` (mặc định `15`), `SEAT_HOLD_TTL_SECONDS`, `SEAT_HOLD_MAX_SEATS`, `BOOKING_CANCEL_MIN_MINUTES_BEFORE_SHOWTIME`, `RATE_LIMIT_MAX`, `LOGIN_RATE_LIMIT_MAX`, `REGISTER_RATE_LIMIT_MAX`, `SEAT_HOLD_RATE_LIMIT_MAX`, `BOOKING_LOOKUP_RATE_LIMIT_MAX`, `CHECK_IN_RATE_LIMIT_MAX`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `ASSISTANT_RATE_LIMIT_MAX`, `WEBHOOK_TOLERANCE_SECONDS`, `TRUST_PROXY` (production không nhận `true`), `REFRESH_COOKIE_SECURE` (mặc định `true`).
- CSDL sở hữu: `cinema_core`. Migration và seed (Knex 3, ES Module) nằm trong `src/db/migrations` và `src/db/seeds`.

| Bảng                       | Ý nghĩa                                                                                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`                    | Tài khoản: `email` (UNIQUE, chữ thường), `password_hash`, `full_name`, `phone`, `role`, `cinema_id`, `email_verified_at`                                         |
| `refresh_tokens`           | Bản băm refresh token theo họ `family_id`, phục vụ xoay vòng và phát hiện dùng lại (issue #14)                                                                   |
| `email_verifications`      | Bản băm mã xác thực email, `expires_at`, `used_at`                                                                                                               |
| `showtimes`                | Lịch suất chiếu (`movie_id`, `auditorium_id`, `cinema_id`, `starts_at`, `ends_at`, `format`, `status`) kèm exclusion constraint chống trùng giờ cùng phòng chiếu |
| `cinemas`                  | Cụm rạp (`name`, `slug`, `city`, `address`, `is_active`)                                                                                                         |
| `auditoriums`              | Phòng chiếu thuộc cụm rạp (`cinema_id`, `name`, `format`, `row_count`, `col_count`, `is_active`)                                                                 |
| `seats`                    | Ma trận ghế theo phòng chiếu (`row_label`, `seat_number`, `seat_type`, `couple_group`, `is_active`)                                                              |
| `genres` / `movies`        | Danh mục thể loại, phim và bảng nối `movie_genres`                                                                                                               |
| `pricing_rules`            | Bảng giá vé theo định dạng, loại ghế, loại ngày và khung giờ                                                                                                     |
| `concessions`              | Danh mục combo bắp nước bán kèm                                                                                                                                  |
| `seat_holds`               | Phiên giữ ghế tạm thời theo TTL (`hold_token`, `showtime_id`, `seat_id`, `expires_at`)                                                                           |
| `bookings`                 | Đơn đặt vé Customer/Guest (`booking_code`, `status`, thông tin khách, tổng tiền, trạng thái check-in/hoàn tiền)                                                  |
| `booking_seats`            | Chi tiết ghế đã đặt gắn với đơn và suất chiếu (ràng buộc tránh đặt trùng)                                                                                        |
| `booking_concessions`      | Chi tiết combo bắp nước đi kèm đơn đặt vé                                                                                                                        |
| `processed_webhook_events` | Nhật ký `event_id` đã xử lý để đảm bảo webhook thanh toán idempotent                                                                                             |

_(Lưu ý SOA: dịch vụ này chỉ đọc và ghi trên CSDL của chính nó, không truy cập trực tiếp bảng của dịch vụ khác.)_

## 4. Chạy & kiểm thử

- Chạy local (đọc `.env` ở gốc repo nếu có): `npm --workspace=@cinema/api run dev` → `http://localhost:3000/health` và Swagger UI tại `http://localhost:3000/api-docs/`
- Kiểm tra đặc tả OpenAPI 3.1 (Redocly): `npm run openapi:lint` (hoặc `npm --workspace=@cinema/api run openapi:lint`)
- CSDL: `npm --workspace=@cinema/api run db:migrate` · `db:rollback` · `db:seed` (seed chạy lại nhiều lần không tạo trùng). Docker Compose tự chạy `db:migrate` và `db:seed` khi container khởi động.
- Chạy kiểm thử: `npm --workspace=@cinema/api run test` (hoặc `npm test -w @cinema/api -- --coverage` cho riêng dịch vụ này; cả lệnh này và `npm run test:coverage` từ thư mục gốc đều cần `TEST_CORE_DATABASE_URL` để chạy đủ kiểm thử tích hợp - nếu thiếu biến này, độ bao phủ `services/api` chỉ đạt khoảng `56,72%` Lines và báo lỗi dưới ngưỡng `60%`). Kiểm thử tích hợp (`test/*.integration.test.js`) chỉ chạy khi có `TEST_CORE_DATABASE_URL` trỏ tới **CSDL trống dành riêng cho test** (mọi bảng bị xóa và tạo lại); CI tự cấp PostgreSQL 17 cho biến này.
