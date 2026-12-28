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
2. Sinh cặp khóa Ed25519 riêng cho production (dòng 1 là khóa riêng, dòng 2 là khóa công khai). Không dùng cặp mẫu
   trong `.env.example` vì đã công khai trong repo:

   ```bash
   node -e "const k=require('crypto').generateKeyPairSync('ed25519');console.log(k.privateKey.export({type:'pkcs8',format:'der'}).toString('base64'));console.log(k.publicKey.export({type:'spki',format:'der'}).toString('base64'))"
   ```

3. Render đọc `render.yaml`, tạo 3 Web Service + 2 nhóm biến `cinema-shared-secrets` và `cinema-internal-api-key`.
   Nhập các biến `sync: false`:

   | Dịch vụ               | Biến                                       | Giá trị                                                |
   | --------------------- | ------------------------------------------ | ------------------------------------------------------ |
   | api                   | `CORE_DATABASE_URL`                        | Chuỗi Session pooler của project `cinema-core`         |
   | api                   | `SERVICE_TOKEN_ED25519_PRIVATE_KEY_BASE64` | Khóa riêng sinh ở bước 2                               |
   | api                   | `GEMINI_API_KEY`                           | API key từ Google AI Studio (trợ lý ảo)                |
   | payment               | `PAYMENT_DATABASE_URL`                     | Chuỗi Session pooler của project `cinema-payment`      |
   | payment, notification | `SERVICE_TOKEN_ED25519_PUBLIC_KEY_BASE64`  | Khóa công khai sinh ở bước 2 (cùng một giá trị)        |
   | notification          | `GMAIL_CLIENT_ID`                          | OAuth Client ID ở mục 2                                |
   | notification          | `GMAIL_CLIENT_SECRET`                      | OAuth Client Secret ở mục 2                            |
   | notification          | `GMAIL_REFRESH_TOKEN`                      | Refresh token ở mục 2                                  |
   | notification          | `MAIL_FROM`                                | `CinemaVN Ticket <địa-chỉ-gmail>` (không kèm dấu nháy) |

   Các khóa bí mật còn lại do Render tự sinh (256 bit): `JWT_ACCESS_SECRET`, `QR_TICKET_HMAC_SECRET` (api),
   `CHECKOUT_TOKEN_SECRET` (payment), `PAYMENT_WEBHOOK_HMAC_SECRET` (nhóm `cinema-shared-secrets`, dùng chung api và
   payment), `INTERNAL_API_KEY` (nhóm `cinema-internal-api-key`, dùng chung cả 3 dịch vụ). Nhóm biến giúp giá trị dùng
   chung luôn khớp nhau; notification không nhận khóa webhook thanh toán.

   **Dịch vụ đã tạo trước đó:** Render chỉ hỏi biến `sync: false` khi tạo dịch vụ lần đầu. Khi `render.yaml` có biến
   `sync: false` mới (vd 2 khóa Ed25519 ở trên), phải tự thêm ở tab **Environment** của từng dịch vụ **trước khi** deploy
   commit mới. Thiếu biến thì dịch vụ dừng ngay lúc khởi động vì kiểm chứng env thất bại. Sau khi Blueprint đồng bộ, kiểm
   tra lại 2 nhóm biến và `CHECKOUT_TOKEN_SECRET` đã có giá trị.

4. Sau khi deploy xong, kiểm tra tên miền Render cấp có đúng `https://cinemavn-2026-<dịch-vụ>.onrender.com`.
   Nếu Render thêm hậu tố (tên đã có người dùng), **không** bật `VITE_CORE_API_URL` trên Vercel vì request (kể cả
   mật khẩu đăng nhập) sẽ đi tới server của người khác; sửa lại các URL trong `render.yaml` (`NOTIFICATION_SERVICE_URL`,
   `CORE_WEBHOOK_URL`) và `apps/web/vercel.json`, rồi mở PR.
5. Lần deploy đầu đã nạp dữ liệu mẫu (`DB_SEED_ON_START=true`). Sau khi kiểm tra có dữ liệu, đổi biến này thành
   `false` trên Render để các lần khởi động sau không seed lại.

Ghi chú cấu hình:

- Dịch vụ tự lắng nghe theo biến `PORT` do Render cấp khi không khai báo `API_PORT`/`PAYMENT_PORT`/`NOTIFICATION_PORT`.
- `NODE_ENV=production` đặt sẵn trong Dockerfile; khi đó payment và notification không công khai `/openapi.json`.
- `DB_SSL=require`: kết nối PostgreSQL qua TLS (Supabase dùng CA riêng nên không kiểm chứng chuỗi chứng chỉ).
- `TRUST_PROXY=4`: request của khách đi qua Vercel rewrite, Cloudflare, proxy của Render và proxy trong máy chạy dịch vụ
  (`::1`). Log Render cho thấy gọi thẳng `*.onrender.com` có `X-Forwarded-For: <khách>, <Cloudflare>, <10.x>`; đặt nhỏ hơn thì
  rate limit tính theo IP chung của Cloudflare/Vercel. Sau khi bật rewrite trên Vercel, kiểm tra lại số hop bằng log request.
  Hạn chế: gọi thẳng `*.onrender.com` qua ít proxy hơn 1 lớp nên người gọi có thể giả mạo `X-Forwarded-For` để né rate limit.
  Vì vậy đăng nhập còn bị giới hạn theo email (20 lần/5 phút, Issue #39), không phụ thuộc IP. Các giới hạn khác vẫn né được
  theo cách này, tạm chấp nhận cho demo. Production không nhận `TRUST_PROXY=true`.
- `CORS_ORIGIN`: whitelist origin, cách nhau bằng dấu phẩy. Mẫu `https://cinema-ticket-booking-frontend-*-neqqipy.vercel.app`
  nhận các Vercel Preview; thiếu mẫu này thì `/auth/refresh` gọi từ Preview bị `403 ORIGIN_NOT_ALLOWED`. Mở một Preview thật
  để đối chiếu tên miền sau khi deploy.
- `buildFilter`: merge PR chỉ rebuild dịch vụ có thư mục thay đổi (thư mục dịch vụ, `packages/*`,
  `docker/service-entrypoint.sh`, `package-lock.json`).

## 4. Cấu hình Vercel (`apps/web`)

Project Vercel do chủ repo (`@Neqqipy`) quản lý, Root Directory `apps/web`. Cần đặt biến môi trường:

| Biến                      | Giá trị                                      | Ghi chú                                                                                        |
| ------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `VITE_CORE_API_URL`       | `/api/v1`                                    | Gọi API qua rewrite cùng origin của `vercel.json`, không gọi thẳng Render                      |
| `VITE_PAYMENT_PUBLIC_URL` | `https://cinemavn-2026-payment.onrender.com` | Mở trang thanh toán `/checkout/:id`; thiếu biến này thì nút thanh toán trỏ về `localhost:3001` |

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

- Đặt vé trọn luồng bằng email thật: giữ ghế, thanh toán giả lập, đơn chuyển sang đã xác nhận, nhận email vé QR, tra cứu rồi hủy vé.
- Swagger UI: `https://cinemavn-2026-api.onrender.com/api-docs`.
- Đăng nhập tài khoản demo trên SPA, F5 vẫn giữ phiên (refresh token cookie hoạt động).
- Đăng ký tài khoản mới bằng email thật và nhận email xác thực. Đây cũng là cách kiểm tra gửi email: notification chỉ
  nhận lời gọi có API key và Service Token do api ký (Issue #26), gọi thẳng bằng `curl` sẽ nhận `401`.
- Gọi thẳng API nội bộ phải bị từ chối (xác nhận xác thực S2S đã bật):

  ```bash
  curl -sS -o /dev/null -w '%{http_code}\n' https://cinemavn-2026-payment.onrender.com/api/v1/payments        # 401
  curl -sS -o /dev/null -w '%{http_code}\n' -X POST -H 'content-type: application/json' -d '{}' \
    https://cinemavn-2026-notification.onrender.com/api/v1/notifications/email-verification                     # 401
  ```

- Không nhận được email: xem log của notification trên Render. `401` ở notification là API key hoặc khóa công khai
  Ed25519 không khớp với api. `502` là lỗi phía Gmail: `invalid_grant` là refresh token hỏng hoặc hết hạn, `invalid_client`
  là sai Client ID/Secret, `PERMISSION_DENIED` thường do chưa bật Gmail API hoặc thiếu scope `gmail.send`.

## 6. Giới hạn gói Free và keep-alive

- Web Service Render Free ngủ sau 15 phút không có traffic, lần gọi đầu mất 30-60 giây (cold start).
  Payment đặt `WEBHOOK_TIMEOUT_MS=30000` để chờ api thức dậy; api đặt `NOTIFICATION_TIMEOUT_MS=30000` để
  email xác thực không bị hủy khi notification đang ngủ (đăng ký lúc đó có thể chờ tới 30 giây).
- Quota 750 giờ/tháng cho cả workspace (3 dịch vụ chạy 24/7 cần khoảng 2.200 giờ). Vì vậy keep-alive chỉ
  chạy ban ngày và có ngày kết thúc.
- Workflow [`keep-alive.yml`](../.github/workflows/keep-alive.yml) gọi 3 dịch vụ mỗi 10 phút, từ 07:00 đến 23:50 giờ Việt Nam
  (khoảng 51 giờ dịch vụ mỗi ngày), tới hết ngày `KEEP_ALIVE_UNTIL`. Nó gọi `/api/v1/movies` (CSDL `cinema_core`) và
  `/health/db` của payment (CSDL `cinema_payment`) nên 2 project Supabase cũng không bị tạm dừng.
  - Tắt hoặc bật lại: `gh workflow disable keep-alive.yml`, `gh workflow enable keep-alive.yml`. Chạy ngay: `gh workflow run keep-alive.yml`.
  - Lịch của GitHub Actions có thể trễ hơn 15 phút, khi đó dịch vụ vẫn có lúc ngủ. Trước giờ quay demo hãy mở trang
    hoặc chạy workflow bằng tay trước vài phút.
- Supabase Free tạm dừng project sau 7 ngày không có truy vấn; vào Dashboard bấm **Restore** nếu bị dừng.
- payment và notification vẫn có URL công khai (gói Free không có Private Network), nhưng API nội bộ đã yêu cầu API key
  và Service Token Ed25519 do api ký (Issue #26). Trang giả lập `/checkout/:id` cần checkout token hạn 15 phút, chỉ dùng
  cho demo, không xử lý tiền thật. Khi có luồng thanh toán thật, tắt trang giả lập bằng `enableMockCheckout: false` của
  `createApp` (`services/payment/src/app.js`).
