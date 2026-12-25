# Triển khai Cloud (Task #47)

Mô hình triển khai bản demo:

```
Trình duyệt
   |
   v
Vercel (apps/web, SPA)  https://cinema-ticket-booking-frontend.vercel.app
   |  rewrite /api/*, /share/*  (cùng origin với SPA: cookie refresh_token giữ SameSite=Strict, không cần CORS)
   v
Render Free (Docker)
   - cinemavn-2026-api           -> Supabase project 1 (cinema_core)
   - cinemavn-2026-payment       -> Supabase project 2 (cinema_payment)
   - cinemavn-2026-notification  -> Brevo SMTP (cổng 2525)
```

- Mỗi dịch vụ có CSDL riêng (Supabase Free cho phép 2 project), giữ đúng nguyên tắc SOA như Docker Compose.
- Các dịch vụ gọi nhau qua URL HTTPS công khai `*.onrender.com` (gói Free không nhận traffic Private Network).
- Cấu hình nằm trong [`render.yaml`](../render.yaml) và [`apps/web/vercel.json`](../apps/web/vercel.json).

## 1. Tạo CSDL trên Supabase

1. Tạo 2 project ở region **Southeast Asia (Singapore)**: `cinema-core` và `cinema-payment`. Lưu mật khẩu DB.
2. Mỗi project: **Connect** -> **Session pooler** -> sao chép chuỗi kết nối, dạng:
   `postgresql://postgres.<project-ref>:<mật-khẩu>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`
   - Dùng **Session pooler** (IPv4). Direct connection của Supabase chỉ có IPv6, Render không gọi được.
   - Mật khẩu có ký tự đặc biệt thì phải mã hóa URL (ví dụ `@` -> `%40`).
3. Không cần tạo bảng tay: dịch vụ tự chạy migrate khi khởi động (`DB_MIGRATE_ON_START=true`).

## 2. Tạo tài khoản SMTP Brevo

1. Đăng ký Brevo (gói Free 300 email/ngày), vào **SMTP & API** -> **SMTP**: lấy `Login` và tạo `SMTP key`.
2. **Senders** -> thêm và xác minh địa chỉ người gửi (dùng cho `MAIL_FROM`).
3. Render Free chặn cổng SMTP 25/465/587, nên `render.yaml` dùng `smtp-relay.brevo.com:2525` (STARTTLS).

## 3. Deploy 3 dịch vụ lên Render bằng Blueprint

1. Render Dashboard -> **New** -> **Blueprint** -> chọn repo `Neqqipy/Cinema-ticket-booking-2026`, nhánh `main`.
2. Render đọc `render.yaml`, tạo 3 Web Service + nhóm biến `cinema-shared-secrets`. Nhập các biến `sync: false`:

   | Dịch vụ      | Biến                   | Giá trị                                           |
   | ------------ | ---------------------- | ------------------------------------------------- |
   | api          | `CORE_DATABASE_URL`    | Chuỗi Session pooler của project `cinema-core`    |
   | payment      | `PAYMENT_DATABASE_URL` | Chuỗi Session pooler của project `cinema-payment` |
   | notification | `SMTP_USER`            | Login SMTP của Brevo                              |
   | notification | `SMTP_PASS`            | SMTP key của Brevo                                |
   | notification | `MAIL_FROM`            | `"CinemaVN Ticket <địa-chỉ-đã-xác-minh>"`         |

   Các khóa bí mật (`JWT_ACCESS_SECRET`, `QR_TICKET_HMAC_SECRET`, `PAYMENT_WEBHOOK_HMAC_SECRET`) do Render tự sinh
   (256 bit). `PAYMENT_WEBHOOK_HMAC_SECRET` nằm trong nhóm biến dùng chung nên api và payment luôn khớp nhau.

3. Sau khi deploy xong, kiểm tra tên miền Render cấp có đúng `https://cinemavn-2026-<dịch-vụ>.onrender.com`.
   Nếu Render thêm hậu tố (tên đã có người dùng), **không** bật `VITE_CORE_API_URL` trên Vercel vì request (kể cả
   mật khẩu đăng nhập) sẽ đi tới server của người khác; sửa lại các URL trong `render.yaml` (`NOTIFICATION_SERVICE_URL`,
   `CORE_WEBHOOK_URL`) và `apps/web/vercel.json`, rồi mở PR.
4. Lần deploy đầu đã nạp dữ liệu mẫu (`DB_SEED_ON_START=true`). Sau khi kiểm tra có dữ liệu, đổi biến này thành
   `false` trên Render để các lần khởi động sau không seed lại.

Ghi chú cấu hình:

- Dịch vụ tự lắng nghe theo biến `PORT` do Render cấp khi không khai báo `API_PORT`/`PAYMENT_PORT`/`NOTIFICATION_PORT`.
- `NODE_ENV=production` đặt sẵn trong Dockerfile; khi đó payment và notification không công khai `/openapi.json`.
- `DB_SSL=require`: kết nối PostgreSQL qua TLS (Supabase dùng CA riêng nên không kiểm chứng chuỗi chứng chỉ).
- `TRUST_PROXY=2`: request đi qua 2 proxy (Vercel rewrite, proxy của Render) nên rate limit lấy đúng IP khách.
  Hạn chế: gọi thẳng `*.onrender.com` chỉ qua 1 proxy nên người gọi có thể giả mạo `X-Forwarded-For` để né rate limit.
  Tạm chấp nhận cho demo Mốc 1 (khách đi qua Vercel), sẽ siết sau.
- `buildFilter`: merge PR chỉ rebuild dịch vụ có thư mục thay đổi (thư mục dịch vụ, `packages/*`,
  `docker/service-entrypoint.sh`, `package-lock.json`).

## 4. Cấu hình Vercel (`apps/web`)

Project Vercel do chủ repo (`@Neqqipy`) quản lý, Root Directory `apps/web`. Cần đặt biến môi trường:

| Biến                | Giá trị   | Ghi chú                                                                   |
| ------------------- | --------- | ------------------------------------------------------------------------- |
| `VITE_CORE_API_URL` | `/api/v1` | Gọi API qua rewrite cùng origin của `vercel.json`, không gọi thẳng Render |

Sau khi đổi biến phải **Redeploy** để Vite nhúng lại giá trị vào bundle. `vercel.json` đồng thời trả `index.html`
cho mọi route SPA nên F5 ở `/movies/...` không bị 404.

## 5. Kiểm tra sau khi deploy

```bash
API=https://cinemavn-2026-api.onrender.com
WEB=https://cinema-ticket-booking-frontend.vercel.app
curl -fsS $API/health
curl -fsS https://cinemavn-2026-payment.onrender.com/health
curl -fsS https://cinemavn-2026-notification.onrender.com/health
curl -fsS $WEB/api/v1/movies | head -c 300        # đi qua rewrite của Vercel
curl -fsS -o /dev/null -w '%{http_code}\n' $WEB/movies/abc   # 200 (SPA fallback)
```

- Swagger UI: `https://cinemavn-2026-api.onrender.com/api-docs`.
- Đăng nhập tài khoản demo trên SPA, F5 vẫn giữ phiên (refresh token cookie hoạt động).
- Đăng ký tài khoản mới và nhận email xác thực qua Brevo.

## 6. Giới hạn gói Free và keep-alive

- Web Service Render Free ngủ sau 15 phút không có traffic, lần gọi đầu mất 30-60 giây (cold start).
  Payment đặt `WEBHOOK_TIMEOUT_MS=30000` để chờ api thức dậy; api đặt `NOTIFICATION_TIMEOUT_MS=30000` để
  email xác thực không bị hủy khi notification đang ngủ (đăng ký lúc đó có thể chờ tới 30 giây).
- Quota 750 giờ/tháng cho cả workspace (3 dịch vụ chạy 24/7 cần khoảng 2.200 giờ). Chỉ bật keep-alive `/health`
  trong đợt test, quay demo và chấm bài (Mốc 2 của Task #47).
- Supabase Free tạm dừng project sau 7 ngày không có truy vấn; vào Dashboard bấm **Restore** nếu bị dừng.
- Cho tới khi Issue #26 (xác thực S2S API Key + Ed25519) hoàn tất, các dịch vụ sau đang mở công khai trên Internet:
  - `cinemavn-2026-notification`: ai cũng gọi được API gửi email.
  - `cinemavn-2026-payment`: `/api/v1/payments/*` và trang giả lập `/checkout/*` (`mock-checkout`) chưa có xác thực S2S
    hay kiểm tra ownership. Chỉ dùng cho demo, không xử lý tiền thật. Khi có luồng thanh toán thật, tắt trang giả lập
    bằng `enableMockCheckout: false` của `createApp` (`services/payment/src/app.js`).
