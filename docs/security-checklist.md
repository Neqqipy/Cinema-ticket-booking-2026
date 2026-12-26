# Kết quả kiểm thử bảo mật mục 3.1 (Task #39)

Ngày kiểm thử: 26/12/2026, nhánh `feature/tv1-task39-security-hardening`, Node.js 22+, PostgreSQL 17.
Cột "Bằng chứng" là file test chạy lại được bằng `npm test`; đường dẫn tính từ gốc repo, `api` là `services/api/test`.

## 1. Tổng hợp 9 hạng mục

| #   | Hạng mục             | Cách bảo vệ                                                                                                      | Bằng chứng                                                                                                        | Kết quả |
| --- | -------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------- |
| 1   | JWT                  | HS256, hạn 15 phút, kiểm tra `iss`/`aud`/`exp`, chặn `alg: none` và đổi thuật toán                               | `api/tokens.test.js`                                                                                              | Đạt     |
| 2   | Refresh rotation     | Xoay vòng, phát hiện dùng lại thì thu hồi cả họ token; đổi `role`/`cinemaId` thu hồi mọi phiên                   | `api/auth-session.integration.test.js`, `api/role-change-sessions.integration.test.js`                            | Đạt     |
| 3   | RBAC, phạm vi rạp    | `authorize`, `scopeToCinema`; tài nguyên của rạp khác trả 404                                                    | `api/rbac.test.js`, `api/rbac.integration.test.js`                                                                | Đạt     |
| 4   | Injection, XSS       | Truy vấn tham số hóa qua Knex, whitelist cột sắp xếp, escape HTML ở trang SSR và checkout                        | `api/cinemas-admin-users.test.js`, `api/catalog-movies-search.test.js`, `api/share.routes.test.js`                | Đạt     |
| 5   | CSRF, CORS           | Cookie `SameSite=Strict`, kiểm tra `Origin` trên `/auth/refresh`, `/auth/logout`; CORS whitelist, không dùng `*` | `api/security.test.js`                                                                                            | Đạt     |
| 6   | Rate limit, DoS      | `express-rate-limit` toàn cục và theo route, body tối đa 100kb, `statement_timeout`                              | `api/security.test.js`, `api/seat-holds.routes.test.js`, `api/bookings.routes.test.js`                            | Đạt     |
| 7   | S2S                  | API key so sánh hằng thời gian, Service Token Ed25519 hạn 60 giây, webhook HMAC-SHA256 chống phát lại            | `packages/shared-schemas/test/s2s.test.js`, `services/payment/test/service-auth.test.js`, `api/payment-webhook.*` | Đạt     |
| 8   | DTO, Helmet, cache   | DTO whitelist (không lộ `password_hash`), CSP/HSTS/nosniff, `Cache-Control: no-store` cho phản hồi nhạy cảm      | `api/cinemas-admin-users.test.js`, `api/security.test.js`, `api/auth-session.routes.test.js`                      | Đạt     |
| 9   | Secrets, `npm audit` | Kiểm chứng env khi khởi động, che token/cookie/mã giữ ghế trong log, không commit `.env`                         | `api/env.test.js`, `packages/observability/test`, `npm run audit:ci`                                              | Đạt     |

## 2. Kết quả gọi dịch vụ thật

Chạy `node services/api/src/server.js` với PostgreSQL 17, gọi bằng `curl`:

| Thao tác                                                  | Kết quả                                   |
| --------------------------------------------------------- | ----------------------------------------- |
| Gửi 12 lần `POST /auth/login` sai mật khẩu trong một phút | 10 lần `401`, từ lần 11 trả `429`         |
| Gửi body 120.000 byte                                     | `413`                                     |
| `POST /auth/refresh` với `Origin: https://evil.example`   | `403`                                     |
| `POST /auth/refresh` với origin production hoặc Preview   | `401` (qua lớp Origin, thiếu cookie)      |
| `GET /health`                                             | Có đủ CSP, HSTS, nosniff, X-Frame-Options |
| `npm run audit:ci`                                        | 0 lỗ hổng                                 |

Swagger UI (`/api-docs/`) và trang `/checkout/:id` được mở bằng trình duyệt thật: hiển thị và thao tác bình thường, console
không báo vi phạm CSP.

## 3. Giới hạn đã biết

- Bộ đếm rate limit nằm trong bộ nhớ từng tiến trình: khởi động lại thì đếm lại từ đầu, chạy nhiều bản thì mỗi bản đếm riêng.
- Gọi thẳng `*.onrender.com` có thể giả mạo `X-Forwarded-For` để né giới hạn theo IP (xem `docs/deploy-cloud.md`). Đăng nhập
  vẫn bị giới hạn theo email.
- Giới hạn theo email cho phép kẻ xấu cố tình làm một tài khoản không đăng nhập được tối đa 5 phút mỗi lần.
- Access Token đã cấp vẫn mang quyền cũ tối đa 15 phút sau khi Admin đổi quyền.
- Chưa có endpoint tra cứu vé công khai. Khi thêm endpoint này phải gắn `createRateLimiter` riêng.
- SPA trên Vercel mới có nosniff, Referrer-Policy và X-Frame-Options, chưa có CSP đầy đủ.
