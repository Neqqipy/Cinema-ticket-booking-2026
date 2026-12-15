# Kế Hoạch Phân Công Đồ Án Web: Cinema Ticket Booking System (4 Người — 2 Tuần)

## 1. Tổng Quan Dự Án & Quỹ Thời Gian

- **Đề tài:** **Cinema Ticket Booking System** — Nền tảng đặt vé xem phim trực tuyến cho chuỗi rạp tại Việt Nam.
- **Project Type:** **WEB (Full-stack SOA: 1 React 19 SPA + 3 Express 5 Services + PostgreSQL 17 + Docker + Cloud Deployment)**.
- **Thời gian thực hiện:** **2 tuần (16 ngày)** — từ **Thứ Ba 15/12/2026** đến hết **Thứ Tư 30/12/2026** (Deadline nộp bài).
- **Quy mô chuẩn theo đề & mẫu Project Contribution Report:**
  - **Nhóm:** 4 thành viên (`TV1`, `TV2`, `TV3`, `TV4` — tỷ lệ đóng góp mục tiêu **25%/người**).
  - **Tổng giờ chuẩn:** **160 giờ** (**40 giờ/người**, trung bình ~20 giờ/người/tuần).
  - **Tổng số Task:** **48 tasks không trùng lắp** (**12 tasks/người**, vượt ngưỡng tối thiểu 10 tasks/người của file mẫu `Project Contribution Report`).
  - **Định mức Git mỗi thành viên:** Tối thiểu **20–25 commits/người** (chia đều **cả Tuần 1 và Tuần 2**), làm việc qua **GitHub Issues + Feature Branches + Pull Requests** để có minh chứng trực tiếp khi quay video cá nhân.

---

## 2. Kiến Trúc Hệ Thống & Công Nghệ Bắt Buộc (Tech Stack)

| Thành phần | Công nghệ bắt buộc theo đề | Ghi chú triển khai |
| :--- | :--- | :--- |
| **Front-end SPA** | React 19, Vite, ES2023/JSX, React Router 8 (Data Router), TanStack Query 5, Context + `useReducer` (Flux) | Tách bundle `lazy` (initial gzip ≤ 250 KB), `Intl` (`Asia/Ho_Chi_Minh`, `VND`), UI tiếng Việt có dấu |
| **UI & Biểu mẫu** | Tailwind CSS 4, `shadcn/ui` (copy vào source), Recharts, `react-hook-form` + `zod 4` | Mobile-first responsive (`360px`, `768px`, `1280px`), WCAG AA, keyboard accessible |
| **Core Service (`services/api`)** | Node.js 22 LTS+, Express 5 (ESM), Knex 3, PostgreSQL 17, `bcrypt`, `jose` (JWT), `helmet`, `cors`, `express-rate-limit`, `pino` | Quản lý Auth, Rạp, Phòng/Ghế, Phim, Suất chiếu, Đặt vé, Soát vé, Báo cáo + Trang chia sẻ SSR |
| **Payment Service (`services/payment`)** | Node.js 22+, Express 5, PostgreSQL/schema riêng, `zod-to-openapi` | Cổng thanh toán giả lập, hoàn tiền hủy vé, gọi Webhook ký **HMAC** (timestamp + event ID) |
| **Notification Service (`services/notification`)** | Node.js 22+, Express 5, `Nodemailer`, `qrcode`, **Mailpit** | Gửi email xác thực tài khoản, vé điện tử kèm mã QR, thông báo hủy vé; xác thực S2S (**API key / Ed25519**) |
| **Tài liệu API & Kiểm thử** | `zod 4` dùng chung, `zod-to-openapi` (OpenAPI 3.1), Swagger UI, Redocly CLI; Vitest, Supertest, RTL, Playwright | Coverage `services/api` ≥ **60%**; CI chạy toàn bộ test + `npm audit` trên mỗi PR |
| **Đóng gói & Cloud** | Docker, `docker compose up` (tự migrate + seed), GitHub Actions; Vercel (SPA) + Render/DigitalOcean (Services + DB) | Health check cho từng service, `x-request-id` xuyên dịch vụ, chỉ commit `.env.example` |

### Cấu trúc thư mục Monorepo đề xuất

```text
cinema-booking-system/
├── .github/workflows/ci.yml          # Lint, npm audit, Vitest, Supertest, RTL, Playwright
├── docker-compose.yml                # postgres, api, payment, notification, mailpit, web
├── .env.example
├── README.md
├── packages/
│   └── shared-schemas/               # Zod 4 schemas dùng chung FE/BE + hằng số domain
├── services/
│   ├── api/                          # Dịch vụ lõi (Core Booking, Catalog, Auth, Admin, SSR Share)
│   ├── payment/                      # Dịch vụ thanh toán giả lập + Webhook HMAC
│   └── notification/                 # Dịch vụ email + tạo QR vé điện tử + Mailpit
├── apps/
│   └── web/                          # React 19 SPA (Data Router, Flux Booking Context, shadcn/ui)
└── e2e/                              # Playwright E2E tests cho 5 luồng nghiệp vụ chính
```

---

## 3. Chiến Lược Phân Vai Cho 4 Thành Viên (Vertical Slice + Chuyên Môn Xuyên Suốt)

> [!IMPORTANT]
> Theo quy định nộp bài, **mỗi thành viên phải quay video cá nhân (1080p, có webcam)** trình diễn **luồng nghiệp vụ chính do bản thân thực hiện** kèm caption số thứ tự `No` của task trong sheet `Tasks`, và mở trực tiếp GitHub chứng minh commit **của từng tuần**. Vì vậy, nhóm chia theo mô hình **Full-stack theo luồng nghiệp vụ + 1 chuyên môn hạ tầng**, đảm bảo cả 4 người đều có code Backend + Frontend + Test ở cả 2 tuần và có luồng demo trọn vẹn.

| Thành viên | Vai trò chính | Luồng nghiệp vụ sở hữu (để quay Video Demo) | Dịch vụ / Module phụ trách | Chuyên môn xuyên suốt | Định mức |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TV1 — Ngọc** *(Tech Lead)* | Auth, Account, Notification & DevOps | **Luồng 2:** Đăng ký → xác thực email → đăng nhập (JWT + Refresh rotation) → hồ sơ & lịch sử đặt vé + gửi vé QR qua email | `services/notification`, module Auth/Users của `services/api`, trang Auth/Profile trên `apps/web` | Monorepo, Docker Compose, GitHub Actions CI, Cloud Deploy, Bảo mật S2S (Ed25519/API Key), Rate-limit/CORS | **12 tasks** (`1–3, 9–11, 25–28, 47–48`) • **40h** • **25%** |
| **TV2 — Tiến** | Catalog, Cinema Setup, Pricing & OpenAPI | **Luồng 1:** Admin thiết lập cụm rạp → phòng chiếu & sơ đồ ghế → thể loại, phim → bảng giá, combo bắp nước + Khách tìm phim (autocomplete/filter) & trang chia sẻ SSR | Module Cinemas, Auditoriums, Movies, Pricing, Concessions, SSR Share của `services/api` + UI Admin/Catalog | Thiết kế ERD & Core Migrations/Seeds, OpenAPI 3.1 (`zod-to-openapi` + Redocly), DB Index/`EXPLAIN ANALYZE`, Lighthouse ≥ 80 | **12 tasks** (`4–5, 12–15, 29–32, 45–46`) • **40h** • **25%** |
| **TV3 — Túc** | Booking Engine, SeatMap & Payment Service | **Luồng 3 & 4:** Đặt vé Customer & **Guest Checkout** (chọn ghế SeatMap đồng bộ → bắp nước → thanh toán giả lập → nhận vé QR → tra cứu & hủy vé theo chính sách) | `services/payment` (Webhook HMAC), module Holds/Bookings của `services/api`, luồng đặt vé Flux (`Context` + `useReducer`) & `SeatMap` trên `apps/web` | Luồng state Flux trên FE, Giao dịch giữ ghế chống giữ ghế ảo, Webhook HMAC chống replay, Masking PII trang tra cứu | **12 tasks** (`6, 16–20, 33–37, 42`) • **40h** • **25%** |
| **TV4 — Hưng** | Showtime Ops, Check-in, Analytics & QA/UI | **Luồng 5:** Manager tạo & mở bán suất chiếu (`on_sale` → `started` → `completed`) → Staff soát vé (check-in) + Dashboard thống kê doanh thu, số vé, tỉ lệ lấp đầy | Module Showtimes, Check-in, Reports/Analytics của `services/api` + UI Manager/Staff/Dashboard (`Recharts`, `DataTable`) | Bộ khung UI `shadcn/ui` & Responsive Layout (`Intl` VND/`Asia/Ho_Chi_Minh`, WCAG AA), Playwright E2E 5 luồng & tổng hợp Coverage ≥ 60% | **12 tasks** (`7–8, 21–24, 38–41, 43–44`) • **40h** • **25%** |

---

## 4. Lộ Trình 2 Tuần & Sơ Đồ Phụ Thuộc (15/12/2026 – 30/12/2026)

```mermaid
flowchart LR
    subgraph W1["TUẦN 1: Nền tảng, Core APIs & UI Khung (15/12 - 22/12)"]
        D1["15-16/12: Monorepo, Docker, ERD, Zod Schemas, UI Shell"]
        D2["17-19/12: Auth + Catalog/Cinemas + Showtimes + Seat Hold API"]
        D3["20-22/12: FE Pages đợt 1 + Payment/Notification cơ bản + Unit/API Tests"]
        D1 --> D2 --> D3
    end
    subgraph W2["TUẦN 2: Tích hợp SOA, Bảo mật, Kiểm thử, Cloud & Nộp bài (23/12 - 30/12)"]
        D4["23-25/12: E2E Booking + Guest Checkout + Webhook HMAC + QR Email + Check-in + Recharts"]
        D5["26-28/12: Security 3.1 + Coverage >=60% + Playwright + Lighthouse/EXPLAIN + Deploy Cloud"]
        D6["29-30/12: Báo cáo PDF + Tự đánh giá 5 tiêu chí + Quay 4 Video 1080p + Nộp Form"]
        D4 --> D5 --> D6
    end
    W1 --> W2
```

### Lịch chạy chi tiết theo mốc ngày

- **Chặng 1 — Ngày 1–2 (Thứ Ba 15/12 – Thứ Tư 16/12): Khởi tạo & Chốt hợp đồng giao tiếp**
  - **TV1:** Dựng Monorepo, `docker-compose.yml` (PostgreSQL 17, 3 Express services, Mailpit, SPA), logger `pino` kèm `x-request-id`, GitHub Actions CI khung, tạo sẵn GitHub Issues cho 48 tasks.
  - **TV2:** Thiết kế ERD, viết Knex migrations & seeds dữ liệu mẫu Việt Nam (cụm rạp, phòng chiếu, ghế thường/VIP/đôi, thể loại, phim, bảng giá, bắp nước), cấu hình khung `zod-to-openapi` + Swagger UI.
  - **TV3:** Định nghĩa shared Zod schemas cho Booking/SeatHold/Payment và hợp đồng S2S (HMAC webhook payload + Ed25519 token claims), khởi tạo skeleton `services/payment`.
  - **TV4:** Khởi tạo `apps/web` (React 19 + Vite + Tailwind 4 + `shadcn/ui`), Data Router khung (`createBrowserRouter`), tiện ích format `Intl` (`95.000 ₫`, `Asia/Ho_Chi_Minh`), Layout responsive cho Khách & Quản trị.
- **Chặng 2 — Ngày 3–7 (Thứ Năm 17/12 – Thứ Ba 22/12): Hoàn thành Sprint Tuần 1 (Mỗi người chốt 6 tasks + ≥ 10 commits + ≥ 3 PRs)**
  - **TV1:** Hoàn tất Auth API (`bcrypt`, JWT 15p `jose`, Refresh Token rotation + reuse detection trong cookie `HttpOnly`), middleware `authorize` & `scopeToCinema`, `services/notification` gửi mail xác thực qua Mailpit, trang Đăng ký/Đăng nhập/Xác thực email.
  - **TV2:** Hoàn tất CRUD Cụm rạp, Phòng chiếu & Sơ đồ ghế, Phim & Thể loại, Bảng giá & Combo bắp nước; API + UI Tìm kiếm phim (autocomplete, phân trang, lọc rạp/ngày/2D-3D-IMAX/khung giờ).
  - **TV3:** Hoàn tất API trạng thái ghế & giữ ghế tạm thời (chống giữ ghế ảo/race condition), luồng state Flux (`BookingContext` + `bookingReducer`), component `SeatMap` trực quan (ghế thường/VIP/đôi) + bước chọn bắp nước.
  - **TV4:** Hoàn tất API & UI Quản lý suất chiếu (ràng buộc không trùng lịch phòng chiếu, `scopeToCinema`, chuyển trạng thái `on_sale` → `started` → `completed`), danh sách suất chiếu theo phim/rạp trên trang khách, component `DataTable` dùng chung.
- **Chặng 3 — Ngày 8–11 (Thứ Tư 23/12 – Thứ Bảy 26/12): Tích hợp SOA trọn luồng & Nghiệp vụ nâng cao**
  - **TV1:** Tích hợp S2S token Ed25519/API key giữa `api` ↔ `notification`/`payment`, template vé điện tử nhúng mã QR (`qrcode`), trang Hồ sơ & Lịch sử đặt vé khách hàng, rà soát bảo mật CORS/CSRF/Rate-limit/Helmet.
  - **TV2:** Xây dựng trang Admin quản trị cụm rạp/phim/bảng giá/bắp nước hoàn chỉnh, trang chia sẻ phim/vé bằng **SSR** (OpenGraph meta + escape XSS), hoàn thiện tài liệu OpenAPI 3.1 khớp 100% mã nguồn (`Redocly CLI`).
  - **TV3:** Hoàn thiện `services/payment` (thanh toán giả lập + Webhook HMAC chống replay 5 phút), chốt đặt vé cho cả **Customer** và **Guest Checkout**, trang Tra cứu vé bằng mã đặt chỗ (che bớt thông tin cá nhân + `Cache-Control: no-store`) & Hủy vé hoàn tiền theo chính sách.
  - **TV4:** Xây dựng API & giao diện Nhân viên soát vé (check-in mã vé/QR, xem danh sách khán giả suất chiếu của cụm rạp mình), API & Dashboard Thống kê doanh thu, số vé bán, tỉ lệ lấp đầy theo phim/rạp/thời gian bằng `Recharts`.
- **Chặng 4 — Ngày 12–14 (Chủ Nhật 27/12 – Thứ Ba 29/12): Kiểm thử, Tối ưu Hiệu năng & Triển khai Cloud**
  - **TV1:** Triển khai production lên Cloud (Vercel cho SPA + Render/DigitalOcean cho 3 services & PostgreSQL), kiểm thử toàn bộ checklist Bảo mật mục 3.1 và ghi kết quả vào báo cáo.
  - **TV2:** Tối ưu chỉ mục CSDL, chạy `EXPLAIN ANALYZE`, tách bundle `React.lazy` (initial bundle ≤ 250 KB gzip), tối ưu ảnh poster (`loading="lazy"`) đạt **Lighthouse Performance ≥ 80**, đo tốc độ API (< 200ms danh sách, < 100ms ghế).
  - **TV3:** Viết đầy đủ Unit Test (`Vitest` ≥ 8 case/module cho reducer, quy tắc ghế lẻ, tính giá, HMAC, Zod) + Component Test (`React Testing Library` cho `SeatMap` & Form đặt vé) + API Integration Test (`Supertest` cho Booking/Payment).
  - **TV4:** Viết Component Test cho `DataTable`, viết kịch bản **Playwright E2E** cho đủ 5 luồng nghiệp vụ chạy trên `docker compose up`, kiểm tra tổng độ bao phủ `services/api` ≥ **60%** và audit Responsive (`360/768/1280px`) + WCAG AA.
- **Chặng 5 — Ngày 15–16 (Thứ Ba 29/12 – Thứ Tư 30/12): Báo cáo, Video Demo Cá Nhân & Nộp Bài**
  - Hoàn thiện báo cáo PDF + Bảng tự đánh giá **5 tiêu chí đầu tiên**.
  - Điền đầy đủ 2 sheet `Summary` và `Tasks` (48 tasks kèm link/ảnh minh chứng PR, Commit, Issue) trong **Project Contribution Report**.
  - Cả 4 thành viên quay video 1080p có webcam khuôn mặt, upload YouTube đúng cú pháp `<Mã nhóm> - <MSSV> - <Họ và tên>`, gộp thành 1 YouTube Playlist + quay/ghép video demo tổng quan (≤ 15 phút) và nộp biểu mẫu trước **23:59 ngày 30/12/2026**.

---

## 5. Bảng Phân Công 48 Tasks Theo Tiến Độ (Dùng Trực Tiếp Cho Sheet `Tasks` — Project Contribution Report)

> [!TIP]
> Số thứ tự **`No. 1–48`** được đánh **theo đúng tiến độ thực tế qua 4 chặng** (các task trong cùng chặng làm song song cùng lúc). Số `No.` này dùng để điền thẳng vào cột `No` của sheet **`Tasks`** trong *Project Contribution Report* và hiển thị trong **caption video demo cá nhân**.

### Chặng 1 (Tuần 1 — Ngày 1–2): Khởi tạo Monorepo, DB, Hợp đồng API & UI Khung (`No. 1–8`)

| No | Phụ trách | Tuần | Task Description (Mô tả công việc) | Hours | Đầu ra & Minh chứng cần có (Verify / GitHub Evidence) |
| :-: | :-: | :-: | :--- | :-: | :--- |
| **1** | **TV1 (Ngọc)** | Tuần 1 | Khởi tạo cấu trúc Monorepo, cấu hình ESLint/Prettier, biến môi trường `.env.example` và kiểm chứng env bằng Zod khi khởi động cho 3 dịch vụ | 3 | PR khởi tạo repo; chạy thiếu biến môi trường dịch vụ báo lỗi rõ ràng |
| **2** | **TV1 (Ngọc)** | Tuần 1 | Thiết lập `docker-compose.yml` đóng gói PostgreSQL 17, 3 dịch vụ Express, Mailpit và React SPA kèm health check cho từng container | 4 | PR Docker; lệnh `docker compose up` tự khởi chạy toàn bộ hệ thống và nạp DB |
| **3** | **TV1 (Ngọc)** | Tuần 1 | Tích hợp `pino`, `pino-http` ghi log JSON cấu trúc và middleware gắn/lan truyền mã `x-request-id` xuyên suốt các dịch vụ | 3 | PR logging; log request giữa Core API, Payment, Notification có chung `requestId` |
| **4** | **TV2 (Tiến)** | Tuần 1 | Thiết kế sơ đồ ERD tổng thể và viết Knex migrations + seeds dữ liệu mẫu chuẩn cho Cụm rạp, Phòng chiếu, Ghế, Thể loại, Phim, Bảng giá, Combo bắp nước | 4 | PR Core Migrations & Seeds; sơ đồ ERD + lệnh migrate/seed chạy sạch từ DB trống |
| **5** | **TV2 (Tiến)** | Tuần 1 | Thiết lập hạ tầng sinh đặc tả OpenAPI 3.1 tự động từ schema Zod (`zod-to-openapi`), tích hợp `swagger-ui-express` và kiểm tra bằng `Redocly CLI` | 3 | PR OpenAPI Setup; truy cập `/api-docs` hiển thị đúng schema và pass lệnh `redocly lint` |
| **6** | **TV3 (Túc)** | Tuần 1 | Thiết kế schema CSDL và migration cho `seat_holds`, `bookings`, `booking_seats`, `booking_concessions` và CSDL riêng của dịch vụ `services/payment` | 3 | PR Booking & Payment Migrations; ràng buộc toàn vẹn tránh đặt trùng 1 ghế trong cùng suất chiếu |
| **7** | **TV4 (Hưng)** | Tuần 1 | Thiết lập hệ thống giao diện `shadcn/ui`, thang khoảng cách nhất quán, bộ định dạng `Intl` (`95.000 ₫`, ngày `20/12/2026`, giờ `19:30` múi giờ `Asia/Ho_Chi_Minh`) và Layout responsive | 4 | PR UI Foundation & Intl; mọi màn hình dùng chung helper `Intl` và hệ component thống nhất |
| **8** | **TV4 (Hưng)** | Tuần 1 | Cấu hình cấu trúc định tuyến SPA bằng **React Router 8 (Data Router)** với route object, `loader`, `action`, route lồng nhau và phân tách khu vực Khách / Staff / Manager / Admin | 3 | PR Data Router Architecture; sơ đồ cây route rõ ràng và bảo vệ route theo vai trò |

### Chặng 2 (Tuần 1 — Ngày 3–7): Core APIs, SeatMap, Suất chiếu & Giao diện Sprint 1 (`No. 9–24`)

| No | Phụ trách | Tuần | Task Description (Mô tả công việc) | Hours | Đầu ra & Minh chứng cần có (Verify / GitHub Evidence) |
| :-: | :-: | :-: | :--- | :-: | :--- |
| **9** | **TV1 (Ngọc)** | Tuần 1 | Xây dựng migration bảng `users`, `refresh_tokens`, `email_verifications` và API Đăng ký tài khoản (`bcrypt` hash mật khẩu, kiểm chứng Zod) | 4 | PR Auth DB + Signup API; Supertest pass case 201 và 400/409 |
| **10** | **TV1 (Ngọc)** | Tuần 1 | Xây dựng dịch vụ `services/notification` với Express 5, `Nodemailer` kết nối Mailpit và API gửi email xác thực tài khoản | 3 | PR Notification Service; đăng ký xong nhận được email xác thực trên giao diện Mailpit |
| **11** | **TV1 (Ngọc)** | Tuần 1 | Xây dựng API Đăng nhập, Làm mới phiên & Đăng xuất với `jose` (Access Token 15 phút) và Refresh Token xoay vòng trong cookie `HttpOnly, Secure, SameSite=Strict`, phát hiện reuse thu hồi họ token | 4 | PR JWT & Refresh Rotation; dùng lại refresh token cũ trả về 401 và thu hồi toàn bộ phiên |
| **12** | **TV2 (Tiến)** | Tuần 1 | Xây dựng API CRUD Cụm rạp (Cinemas) và Quản lý người dùng dành cho Admin (phân trang `pageSize <= 100`, lọc, DTO ẩn trường nhạy cảm) | 3 | PR Cinemas & Admin Users API; Supertest kiểm chứng thành công + lỗi 401/403/422 |
| **13** | **TV2 (Tiến)** | Tuần 1 | Xây dựng API CRUD Phòng chiếu (Auditoriums) và cấu hình Sơ đồ ghế (hàng/cột, loại ghế thường, VIP, ghế đôi, trạng thái bảo trì) | 4 | PR Auditoriums & Seat Layout API; tạo phòng chiếu sinh đúng ma trận ghế trong CSDL |
| **14** | **TV2 (Tiến)** | Tuần 1 | Xây dựng API CRUD Thể loại, Phim và API tìm kiếm phim/suất chiếu công khai có gợi ý tự động (autocomplete), lọc theo rạp, ngày, định dạng (2D/3D/IMAX), khung giờ | 4 | PR Movies & Autocomplete Search API; truy vấn an toàn tham số hóa chống SQL Injection |
| **15** | **TV2 (Tiến)** | Tuần 1 | Xây dựng API cấu hình Bảng giá vé (theo loại ghế, định dạng phòng, ngày thường/cuối tuần, khung giờ) và CRUD Combo bắp nước | 3 | PR Pricing & Concessions API + Unit test hàm tính giá vé/bắp nước (≥ 8 test cases) |
| **16** | **TV3 (Túc)** | Tuần 1 | Xây dựng API lấy trạng thái ghế của suất chiếu (< 100ms) và cơ chế giữ ghế tạm thời (TTL, khóa giao dịch chống race condition & giới hạn chống giữ ghế ảo) | 4 | PR Seat Status & Hold API; kiểm thử 2 request giữ cùng 1 ghế đồng thời chỉ 1 request thành công (409 cho request còn lại) |
| **17** | **TV3 (Túc)** | Tuần 1 | Hiện thực hàm kiểm tra quy tắc chọn ghế (không để trống 1 ghế lẻ giữa hàng/đầu hàng, ràng buộc cặp ghế đôi) dùng chung FE/BE kèm Unit Test | 3 | PR Seat Rule Validator; Vitest pass ≥ 8 trường hợp biên cho sơ đồ ghế |
| **18** | **TV3 (Túc)** | Tuần 1 | Tổ chức luồng dữ liệu đặt vé trên SPA theo mẫu **Flux** với `BookingContext` và `useReducer` (đồng bộ bước chọn suất → ghế → bắp nước → thông tin → thanh toán) | 4 | PR Flux Booking State + Unit test `bookingReducer` (≥ 8 test cases hàm thuần khiết) |
| **19** | **TV3 (Túc)** | Tuần 1 | Xây dựng component `SeatMap` trực quan (phân biệt ghế thường, VIP, ghế đôi, đã bán, đang giữ; đồng bộ liên tục trạng thái ghế trong lúc chọn; hỗ trợ bàn phím) | 4 | PR Interactive SeatMap; thao tác chọn/bỏ ghế mượt trên cả mobile 360px và desktop 1280px |
| **20** | **TV3 (Túc)** | Tuần 1 | Xây dựng dịch vụ `services/payment` (tạo phiên thanh toán giả lập, giao diện/API xác nhận thành công hoặc thất bại, xử lý hoàn tiền khi hủy vé, đặc tả OpenAPI) | 4 | PR Payment Service; chạy độc lập qua Docker với CSDL riêng và tài liệu OpenAPI khớp mã nguồn |
| **21** | **TV4 (Hưng)** | Tuần 1 | Xây dựng API Quản lý Suất chiếu (tạo lịch chiếu, gán phòng chiếu, kiểm tra xung đột khung giờ + thời gian dọn phòng, giới hạn phạm vi `scopeToCinema` cho Manager) | 4 | PR Showtime Scheduling API; tạo 2 suất chiếu trùng giờ cùng 1 phòng bị chặn lỗi 409 |
| **22** | **TV4 (Hưng)** | Tuần 1 | Xây dựng API quản lý vòng đời trạng thái suất chiếu (`draft` → `on_sale` → `started` → `completed` / `cancelled`) và danh sách đặt chỗ theo cụm rạp | 3 | PR Showtime Lifecycle API; chỉ suất chiếu `on_sale` mới cho phép đặt vé |
| **23** | **TV4 (Hưng)** | Tuần 1 | Xây dựng component `DataTable` tái sử dụng (phân trang server-side, sắp xếp whitelist cột an toàn, lọc, trạng thái đang tải skeleton & empty state) | 3 | PR Reusable DataTable; dùng chung nhất quán cho các trang quản trị Admin và Manager |
| **24** | **TV4 (Hưng)** | Tuần 1 | Xây dựng giao diện Quản lý rạp (Manager) để lập lịch suất chiếu, gán phòng chiếu, mở bán vé (`on_sale`) và theo dõi đơn đặt chỗ của cụm rạp mình | 3 | PR Manager Showtime UI; thao tác mượt trên máy tính bảng `768px` và desktop `1280px` |

### Chặng 3 (Tuần 2 — Ngày 8–11): Tích hợp SOA, Checkout, Check-in & Dashboard (`No. 25–41`)

| No | Phụ trách | Tuần | Task Description (Mô tả công việc) | Hours | Đầu ra & Minh chứng cần có (Verify / GitHub Evidence) |
| :-: | :-: | :-: | :--- | :-: | :--- |
| **25** | **TV1 (Ngọc)** | Tuần 2 | Xây dựng middleware phân quyền RBAC (`authorize`) và giới hạn phạm vi dữ liệu theo cụm rạp (`scopeToCinema`) cho Manager/Staff | 3 | PR RBAC; test Manager rạp A thao tác dữ liệu rạp B bị chặn 403/404 |
| **26** | **TV1 (Ngọc)** | Tuần 2 | Hiện thực cơ chế bảo mật server-to-server bằng API Key (so sánh hằng thời gian) và Service Token ký Ed25519 (`aud`, `scope`, hạn 60 giây) | 4 | PR S2S Auth; unit test + integration test gọi sai `aud` hoặc hết hạn 60s trả về 401 |
| **27** | **TV1 (Ngọc)** | Tuần 2 | Mở rộng `services/notification` sinh mã QR vé điện tử (`qrcode`) và gửi email xác nhận đặt vé / thông báo hủy vé (escape dữ liệu chống XSS) | 3 | PR QR Ticket Email; đặt vé thành công nhận email HTML có ảnh mã QR hợp lệ trong Mailpit |
| **28** | **TV1 (Ngọc)** | Tuần 2 | Xây dựng giao diện SPA cho luồng Đăng ký, Xác thực email, Đăng nhập (lưu access token trong bộ nhớ), Hồ sơ cá nhân & Lịch sử đặt vé | 4 | PR Auth/Profile UI; form dùng `react-hook-form` + `zod`, reload trang tự khôi phục phiên qua refresh cookie |
| **29** | **TV2 (Tiến)** | Tuần 2 | Xây dựng Trang chủ & Trang khám phá phim/lịch chiếu trên SPA (thanh tìm kiếm autocomplete với TanStack Query, bộ lọc đa tiêu chí, thẻ phim poster cố định kích thước) | 4 | PR Movie Discovery UI; không gọi lại API thừa nhờ cache TanStack Query, không lệch bố cục (CLS) |
| **30** | **TV2 (Tiến)** | Tuần 2 | Xây dựng giao diện Quản trị (Admin) quản lý Cụm rạp, Phòng chiếu & trình chỉnh sửa Sơ đồ ghế trực quan | 4 | PR Admin Cinema & Seat Designer UI; xác nhận hộp thoại trước thao tác xóa/không hoàn tác |
| **31** | **TV2 (Tiến)** | Tuần 2 | Xây dựng giao diện Quản trị (Admin) quản lý Danh mục phim, Bảng giá vé và Combo bắp nước với `react-hook-form` và `zod` | 3 | PR Admin Movie & Pricing UI; hiển thị lỗi kiểm chứng cạnh trường nhập đầy đủ `label` |
| **32** | **TV2 (Tiến)** | Tuần 2 | Xây dựng trang chia sẻ thông tin phim / vé bằng **SSR** trên Express (meta OpenGraph, escape dữ liệu chống XSS) kèm phân tích so sánh số liệu CSR vs SSR | 3 | PR SSR Share Page; curl URL chia sẻ trả về HTML hoàn chỉnh kèm số liệu đo FCP/TTFB cho báo cáo |
| **33** | **TV3 (Túc)** | Tuần 2 | Hiện thực giao tiếp Webhook từ `services/payment` sang `services/api` ký chữ ký **HMAC-SHA256** kèm timestamp & mã sự kiện (`eventId`) chống giả mạo và phát lại (replay > 5 phút) | 4 | PR HMAC Webhook; test chữ ký sai hoặc timestamp quá 5 phút trả về 401, gửi lặp `eventId` xử lý idempotent |
| **34** | **TV3 (Túc)** | Tuần 2 | Xây dựng API hoàn tất Đặt vé cho cả **Khách hàng đăng nhập** và **Khách vãng lai (Guest Checkout)**, kích hoạt thanh toán và gọi `services/notification` gửi vé QR | 4 | PR Checkout Orchestration API; đặt vé trọn vẹn sinh mã đặt chỗ duy nhất và chuyển trạng thái ghế sang `booked` |
| **35** | **TV3 (Túc)** | Tuần 2 | Xây dựng giao diện SPA chọn Combo bắp nước, biểu mẫu thông tin người đặt (tự điền sẵn cho Customer, nhập mới cho Guest) và màn hình Thanh toán / Kết quả vé điện tử | 3 | PR Checkout & Concessions UI; tích hợp `react-hook-form` + `zod` và hiển thị tóm tắt đơn hàng tức thì |
| **36** | **TV3 (Túc)** | Tuần 2 | Xây dựng API và giao diện Tra cứu vé bằng mã đặt chỗ cho khách vãng lai (che bớt thông tin cá nhân PII, trả 404 chống IDOR, gắn header `Cache-Control: no-store`) | 3 | PR Guest Ticket Lookup; kiểm tra JSON trả về đã mask email/SĐT và có `Cache-Control: no-store` |
| **37** | **TV3 (Túc)** | Tuần 2 | Xây dựng API và giao diện Hủy vé theo chính sách thời gian trước giờ chiếu (giải phóng ghế, gọi `services/payment` hoàn tiền và gửi email xác nhận hủy) | 2 | PR Ticket Cancellation; hủy vé hợp lệ giải phóng ghế trên SeatMap, hủy sát giờ chiếu bị từ chối đúng quy định |
| **38** | **TV4 (Hưng)** | Tuần 2 | Xây dựng API Soát vé (Check-in) và xem danh sách khán giả theo suất chiếu cho Nhân viên rạp (Staff), chặn soát vé trùng hoặc sai cụm rạp + giới hạn rate limit | 4 | PR Staff Check-in API; vé đã check-in quét lại báo lỗi 409 kèm thời điểm đã soát |
| **39** | **TV4 (Hưng)** | Tuần 2 | Xây dựng giao diện Nhân viên rạp (Staff) soát vé bằng mã đặt chỗ / quét mã QR và tra cứu nhanh danh sách ghế khán giả trong suất chiếu | 3 | PR Staff Check-in UI; phản hồi tức thì trạng thái vé hợp lệ / đã dùng / sai rạp |
| **40** | **TV4 (Hưng)** | Tuần 2 | Xây dựng API Thống kê & Báo cáo (doanh thu, số vé bán, tỉ lệ lấp đầy ghế theo phim, theo cụm rạp và theo khoảng thời gian; tối ưu truy vấn gộp tránh N+1) | 4 | PR Analytics Report API; Manager chỉ xem được số liệu cụm rạp mình, Admin xem toàn chuỗi |
| **41** | **TV4 (Hưng)** | Tuần 2 | Xây dựng Dashboard Thống kê trực quan bằng `Recharts` (biểu đồ doanh thu theo thời gian, top phim, tỉ lệ lấp đầy theo rạp) kèm bộ lọc ngày | 3 | PR Recharts Analytics Dashboard; hiển thị đúng định dạng tiền VND và múi giờ Việt Nam |

### Chặng 4 (Tuần 2 — Ngày 12–14): Kiểm thử, Tối ưu Hiệu năng, Bảo mật & Triển khai Cloud (`No. 42–48`)

| No | Phụ trách | Tuần | Task Description (Mô tả công việc) | Hours | Đầu ra & Minh chứng cần có (Verify / GitHub Evidence) |
| :-: | :-: | :-: | :--- | :-: | :--- |
| **42** | **TV3 (Túc)** | Tuần 2 | Viết kiểm thử Component (`React Testing Library`) cho `SeatMap` & Biểu mẫu đặt vé (hiển thị lỗi từ server) và kiểm thử tích hợp API cho luồng Booking/Payment | 2 | PR Booking RTL & Supertest; toàn bộ test xanh trên GitHub Actions CI |
| **43** | **TV4 (Hưng)** | Tuần 2 | Viết kiểm thử Component (`React Testing Library`) cho `DataTable` và kiểm thử End-to-End bằng **Playwright** cho đủ 5 luồng nghiệp vụ mục 2.2 chạy trên Docker Compose | 4 | PR Playwright E2E Suite; 5 kịch bản E2E chạy pass tự động trên môi trường Docker Compose |
| **44** | **TV4 (Hưng)** | Tuần 2 | Kiểm tra tổng thể độ bao phủ mã nguồn `services/api` (≥ 60%), rà soát chuẩn Responsive (`360/768/1280px`) & khả năng truy cập WCAG AA (`alt`, `label`, tương phản, bàn phím) | 2 | PR Coverage & Accessibility Audit; xuất báo cáo coverage ≥ 60% đính kèm báo cáo cuối |
| **45** | **TV2 (Tiến)** | Tuần 2 | Tối ưu hiệu năng CSDL & Backend: đánh chỉ mục (index) các cột lọc/sắp xếp/JOIN, cấu hình Knex pool & `statement_timeout`, bật `compression`, đo `EXPLAIN ANALYZE` | 3 | PR DB Indexing & Perf; API danh sách < 200ms, có bảng kết quả `EXPLAIN ANALYZE` trước/sau |
| **46** | **TV2 (Tiến)** | Tuần 2 | Tối ưu hiệu năng Front-end (`React.lazy` tách bundle theo route ≤ 250 KB gzip, `loading="lazy"` cho poster) đạt điểm Lighthouse Performance Desktop ≥ 80 | 2 | PR Bundle Optimization; ảnh chụp báo cáo build gzip size và điểm Lighthouse ≥ 80 |
| **47** | **TV1 (Ngọc)** | Tuần 2 | Cấu hình bảo mật hệ thống (`helmet` CSP/HSTS/nosniff, `cors` whitelist origin, kiểm tra `Origin` trên `/auth/refresh`, `express-rate-limit` toàn cục & theo route) và kiểm thử mục 3.1 | 3 | PR Security Hardening; gửi liên tục login trả 429, origin lạ gọi `/auth/refresh` trả 403 |
| **48** | **TV1 (Ngọc)** | Tuần 2 | Thiết lập GitHub Actions CI (chạy lint, `npm audit`, toàn bộ test mỗi PR) và triển khai hệ thống lên Cloud (Vercel + Render/DigitalOcean) | 2 | PR CI/CD + URL công khai hoạt động ổn định cho cả SPA và Swagger UI |

---

## 6. Phân Công Viết Báo Cáo PDF, Tự Đánh Giá & Nộp Bài (Ngày 29–30/12/2026)

### 6.1 Phân công viết Báo cáo PDF (Mục 4.1)

| Phần báo cáo | Phụ trách | Nội dung bắt buộc phải có |
| :--- | :-: | :--- |
| **1. Giới thiệu & Phân tích yêu cầu** | **TV4 (Hưng)** | User stories, sơ đồ Use Case chính của 5 vai trò (`guest`, `customer`, `staff`, `manager`, `admin`). |
| **2. Kiến trúc hệ thống (SOA & CSR vs SSR)** | **TV1 + TV2** | Sơ đồ SOA 3 dịch vụ Express + SPA; phân tích lý do chọn SOA; bảng số liệu thực nghiệm so sánh CSR và trang chia sẻ SSR. |
| **3. Thiết kế API & CSDL** | **TV2** | Quy ước REST, trích đoạn đặc tả OpenAPI 3.1; sơ đồ ERD, mô tả các bảng, ràng buộc toàn vẹn và chỉ mục (index). |
| **4. Kiến trúc Front-end** | **TV3 + TV4** | Cây route Data Router, sơ đồ component chính, luồng dữ liệu **Flux** (`Context` + `useReducer`) của luồng đặt vé, phân loại nơi lưu state (Server state/TanStack Query, URL, Context, Local state). |
| **5. Mô tả chức năng chính** | **Cả 4 TV** | Mỗi thành viên chụp ảnh màn hình **Desktop & Mobile** của luồng nghiệp vụ mình phụ trách. |
| **6. Bảo mật, Kiểm thử & Hiệu năng** | **TV1 + TV3 + TV4** | Kết quả kiểm thử từng mục bảo mật 3.1 & so sánh API Key vs HMAC vs Ed25519 (TV1, TV3); kết quả test 3.2 & ảnh báo cáo Coverage ≥ 60% (TV3, TV4); kết quả `EXPLAIN ANALYZE` & Lighthouse ≥ 80 (TV2). |
| **7. Quy trình làm việc & Tự đánh giá** | **TV1** *(Tổng hợp)* | Bảng phân công, thống kê commit/PR từ GitHub, khó khăn & bài học kinh nghiệm, **bảng tự đánh giá 5 tiêu chí đầu tiên**. |

### 6.2 Khung Tự Đánh Giá Theo 5 Tiêu Chí Đầu Tiên (Bắt buộc trong Báo cáo & Form nộp bài)

> [!WARNING]
> Giảng viên yêu cầu nhóm tự đánh giá chính xác theo **5 tiêu chí đầu tiên** trong mục `4.2 Tiêu chí đánh giá` (tổng 85% trọng số chuyên môn; 15% còn lại là *Quy trình, triển khai 10%* và *Báo cáo, demo 5%*):

1. **Tiêu chí 1 — Chức năng (40%):** Đối chiếu mức độ hoàn thành 5 vai trò người dùng, 5 luồng nghiệp vụ chính mục 2.2 (Thiết lập hệ thống, Đăng ký/Xác thực email, Đặt vé Customer, Đặt vé Guest + Tra cứu/Hủy vé, Vận hành suất chiếu + Soát vé + Thống kê).
2. **Tiêu chí 2 — Kiến trúc API, tài liệu (15%):** Đánh giá việc tách 3 dịch vụ SOA độc lập CSDL, tổ chức MVC, quy ước HTTP/REST/phân trang, kiểm chứng Zod phía server, đặc tả OpenAPI 3.1 khớp 100% mã nguồn.
3. **Tiêu chí 3 — Kiến trúc front-end (10%):** Đánh giá tính module hóa component, custom hooks, mẫu Flux (`Context` + `useReducer`) cho đặt vé, React Router 8 Data Router, đồng bộ cache bằng TanStack Query 5.
4. **Tiêu chí 4 — Bảo mật, kiểm thử (15%):** Đánh giá đủ 9 hạng mục bảo mật tại mục 3.1 (JWT, Refresh rotation, RBAC/`scopeToCinema`, Injection/XSS, CSRF/CORS, Rate limit/DoS, S2S HMAC/Ed25519, DTO/Helmet/No-store, Secrets/`npm audit`) và đủ 5 tầng kiểm thử mục 3.2 với coverage `services/api` ≥ 60%.
5. **Tiêu chí 5 — Giao diện, responsive (5%):** Đánh giá hệ thống `shadcn/ui` nhất quán, định dạng `Intl` (`Asia/Ho_Chi_Minh`, `VND`), WCAG AA và hiển thị chuẩn trên 3 mốc `360px`, `768px`, `1280px`.

---

## 7. Checklist Kiểm Tra Cuối Trước Khi Nộp (Hạn chót: Thứ Tư 30/12/2026)

- [ ] Kho mã nguồn GitHub đã cấp quyền cho giảng viên; lịch sử Git có commit & Pull Request đều đặn ở **cả Tuần 1 và Tuần 2** cho đủ 4 thành viên; có `README.md` tổng và `README.md` ngắn cho từng dịch vụ/module (kèm tài khoản demo đủ 5 vai trò).
- [ ] Lệnh `docker compose up` chạy thành công từ máy sạch, tự động tạo CSDL, chạy migrations và nạp seeds mẫu.
- [ ] URL triển khai Cloud công khai truy cập được cả **SPA** lẫn **Swagger UI**; không lộ `.env` hay secret trong lịch sử Git và bundle `dist`.
- [ ] Hoàn thành file **Project Contribution Report** (Sheet `Summary`: 4 SV, mỗi người ≥ 10 tasks, cân đối giờ & commit; Sheet `Tasks`: 48 tasks không trùng lắp kèm minh chứng).
- [ ] **4 Video cá nhân (1080p, có webcam rõ khuôn mặt)** đặt tên đúng chuẩn `<Mã nhóm> - <MSSV> - <Họ và tên>`:
  - Phần a: Demo luồng nghiệp vụ chính trên bản chạy thực tế, có **caption ghi rõ số thứ tự `No` của task** tương ứng trong sheet `Tasks`.
  - Phần b: Thao tác **trực tiếp từ bước mở GitHub** (tuyệt đối không dùng ảnh chụp màn hình có sẵn), mở thống kê commit, chi tiết các commit quan trọng của **Tuần 1** và **Tuần 2**, các Pull Request và Issue liên quan.
- [ ] Tổng hợp đủ video của cả nhóm vào **1 YouTube Playlist** (chế độ Public hoặc Unlisted xem được), hoàn tất báo cáo PDF (có mục Tự đánh giá 5 tiêu chí đầu) và điền biểu mẫu nộp bài `https://forms.gle/5GzU2mxo9L5jw7YS9` trước hết ngày **30/12/2026**.
