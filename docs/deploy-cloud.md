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
   - cinemavn-2026-notification  -> Gmail API (HTTPS)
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

## 2. Chuẩn bị gửi email bằng Gmail API

Render Free [chặn cổng SMTP 25, 465 và 587](https://render.com/docs/free) (đã thử Gmail SMTP 465: `ETIMEDOUT`), nên
notification gửi thư qua **Gmail API** (HTTPS cổng 443, `MAIL_TRANSPORT=gmail-api`). Đăng nhập bằng tài khoản Gmail dùng để gửi thư:

1. [Google Cloud Console](https://console.cloud.google.com): tạo project, bật **Gmail API**.
2. Cấu hình **OAuth consent screen**: loại **External**, rồi chuyển trạng thái sang **In production**.
   Để ở **Testing** thì refresh token hết hạn sau 7 ngày và email ngừng gửi.
3. Tạo **OAuth Client ID** loại **Web application**, thêm redirect URI `https://developers.google.com/oauthplayground`.
4. Mở [OAuth Playground](https://developers.google.com/oauthplayground), bánh răng -> **Use your own OAuth credentials**, nhập
   Client ID và Secret. Nhập scope `https://www.googleapis.com/auth/gmail.send`, bấm **Authorize APIs**, rồi
   **Exchange authorization code for tokens** và sao chép **Refresh token**.

Client Secret và refresh token là khóa bí mật: chỉ nhập trên Render, không commit, không gửi qua chat. Nếu lộ, thu hồi quyền tại
`https://myaccount.google.com/permissions` rồi lấy token mới. Lấy token **sau** khi đã chuyển sang In production.

## 3. Deploy 3 dịch vụ lên Render bằng Blueprint

1. Render Dashboard -> **New** -> **Blueprint** -> chọn repo `Neqqipy/Cinema-ticket-booking-2026`, nhánh `main`.
   Khi PR #99 chưa merge, chọn tạm nhánh `chore/tv1-task47-deploy-cloud`; merge xong thì chuyển Blueprint về `main`.
2. Render đọc `render.yaml`, tạo 3 Web Service + nhóm biến `cinema-shared-secrets`. Nhập các biến `sync: false`:

   | Dịch vụ      | Biến                   | Giá trị                                                |
   | ------------ | ---------------------- | ------------------------------------------------------ |
   | api          | `CORE_DATABASE_URL`    | Chuỗi Session pooler của project `cinema-core`         |
   | payment      | `PAYMENT_DATABASE_URL` | Chuỗi Session pooler của project `cinema-payment`      |
   | notification | `GMAIL_CLIENT_ID`      | OAuth Client ID ở mục 2                                |
   | notification | `GMAIL_CLIENT_SECRET`  | OAuth Client Secret ở mục 2                            |
   | notification | `GMAIL_REFRESH_TOKEN`  | Refresh token ở mục 2                                  |
   | notification | `MAIL_FROM`            | `CinemaVN Ticket <địa-chỉ-gmail>` (không kèm dấu nháy) |

   Render chỉ hỏi biến `sync: false` khi tạo dịch vụ lần đầu. Dịch vụ đã có sẵn thì tự thêm biến mới ở tab **Environment**.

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
- `TRUST_PROXY=4`: request của khách đi qua Vercel rewrite, Cloudflare, proxy của Render và proxy trong máy chạy dịch vụ
  (`::1`). Log Render cho thấy gọi thẳng `*.onrender.com` có `X-Forwarded-For: <khách>, <Cloudflare>, <10.x>`; đặt nhỏ hơn thì
  rate limit tính theo IP chung của Cloudflare/Vercel. Sau khi bật rewrite trên Vercel, kiểm tra lại số hop bằng log request.
  Hạn chế: gọi thẳng `*.onrender.com` qua ít proxy hơn 1 lớp nên người gọi có thể giả mạo `X-Forwarded-For` để né rate limit.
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
- Đăng ký tài khoản mới bằng email thật và nhận email xác thực.
- Kiểm tra riêng việc gửi email (chỉ dùng được khi Issue #26 chưa merge), thay địa chỉ nhận bằng email của bạn:

  ```bash
  curl -sS -w '\n%{http_code} %{time_total}s\n' -H 'content-type: application/json' \
    -d '{"to":"ban@gmail.com","fullName":"Kiem Tra","verifyUrl":"https://cinema-ticket-booking-frontend.vercel.app/verify-email?token=test"}' \
    https://cinemavn-2026-notification.onrender.com/api/v1/notifications/email-verification
  ```

  `202` là Gmail đã nhận thư. `502` thì xem log của dịch vụ trên Render: `invalid_grant` là refresh token hỏng hoặc hết hạn,
  `invalid_client` là sai Client ID/Secret, `PERMISSION_DENIED` thường do chưa bật Gmail API hoặc thiếu scope `gmail.send`.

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
