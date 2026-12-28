# Cinema Ticket Booking System

Nền tảng đặt vé xem phim trực tuyến cho chuỗi rạp tại Việt Nam (Full-stack SOA: React 19 SPA + 3 Express 5 Services + PostgreSQL 17 + Docker).

## Kiến trúc hệ thống (Monorepo)

```text
cinema-booking-system/
├── .github/
│   ├── scripts/              # Script cho Bot nhắc việc & Bot nhắc review (4h -> 1h)
│   ├── ISSUE_TEMPLATE/       # Mẫu Issue (Tính năng, Báo lỗi, Hạ tầng/Tài liệu)
│   └── workflows/            # GitHub Actions (CI, Auto-assign Reviewer, Task Reminder, Review Reminder)
├── packages/
│   ├── observability/        # Logger pino + x-request-id xuyên dịch vụ + che dữ liệu nhạy cảm
│   └── shared-schemas/       # Zod 4 schemas dùng chung FE/BE + hằng số domain
├── services/
│   ├── api/                  # Core Service (Auth, Catalog, Cinemas, Showtimes, Booking, Check-in, Reports, SSR Share)
│   ├── payment/              # Payment Service (Thanh toán giả lập / SePay VietQR + Webhook HMAC-SHA256)
│   └── notification/         # Notification Service (Email + QR vé điện tử + Mailpit)
├── apps/
│   └── web/                  # React 19 SPA (Vite, React Router 8 Data Router, TanStack Query 5, shadcn/ui)
├── docs/                     # Tài liệu ERD, bảo mật 3.1, hiệu năng DB/FE, Coverage/RWD/WCAG, triển khai Cloud
├── e2e/                      # Playwright E2E tests
└── docker-compose.yml        # PostgreSQL 17, api, payment, notification, mailpit, web
```

## Phát triển cục bộ

Yêu cầu: Node.js **≥ 22.13** (xem `.nvmrc`), npm 10+.

```bash
npm ci                     # cài dependency cho mọi workspace
cp .env.example .env       # rồi thay các giá trị change_me_*
npm run lint               # ESLint toàn monorepo
npm run format:check       # Prettier
npm test                   # Vitest của mọi workspace
npm run test:coverage      # Như trên, kèm báo cáo <workspace>/coverage/index.html (services/api phải đạt từ 60%)
npm --workspace=@cinema/api run dev   # chạy riêng 1 dịch vụ (đọc .env ở gốc repo)
```

Mỗi dịch vụ kiểm chứng biến môi trường bằng Zod khi khởi động; thiếu hoặc sai biến sẽ in danh sách lỗi và thoát ngay.

Mỗi dịch vụ ghi log JSON (pino) kèm `requestId` lấy từ header `x-request-id`; khi gọi sang dịch vụ khác, dùng `fetchWithRequestId` để giữ chung mã truy vết. Xem [`packages/observability`](packages/observability/README.md).

## Khởi chạy toàn bộ hệ thống bằng Docker Compose

Yêu cầu: Docker Engine kèm **Docker Compose v2.24+** (Docker Desktop bản mới đã có sẵn).

```bash
docker compose up --build          # build image, chờ PostgreSQL sẵn sàng rồi khởi động các dịch vụ
docker compose ps                  # mọi container phải ở trạng thái "healthy"
docker compose down                # dừng hệ thống (giữ dữ liệu CSDL)
docker compose down -v             # dừng và XÓA dữ liệu CSDL để khởi tạo lại từ đầu
```

Không có file `.env` vẫn chạy được với giá trị trong `.env.example`; tạo `.env` khi cần đổi cổng hoặc bí mật.

| Thành phần                   | URL trên máy host            | Ghi chú                                    |
| ---------------------------- | ---------------------------- | ------------------------------------------ |
| Giao diện SPA                | http://localhost:5173        | Nginx phục vụ bản build Vite               |
| Core API (`services/api`)    | http://localhost:3000/health | CSDL `cinema_core`                         |
| Payment (`services/payment`) | http://localhost:3001/health | CSDL `cinema_payment`                      |
| Notification                 | http://localhost:3002/health | Gửi mail qua Mailpit                       |
| Mailpit (hộp thư giả lập)    | http://localhost:8025        | SMTP `localhost:1025`                      |
| PostgreSQL 17                | `localhost:5432`             | Tài khoản `postgres` / `postgres_dev_only` |

Khi khởi động, container `api` và `payment` tự chạy `npm run db:migrate` rồi `npm run db:seed` nếu workspace có khai báo các script này (xem [CONTRIBUTING.md](./CONTRIBUTING.md) mục 6).

### Tài khoản demo (nạp sẵn bằng seed)

Mật khẩu chung: `CinemaVN@2026` (chỉ dùng cho môi trường demo). Mọi tài khoản đã xác thực email.

| Vai trò                     | Email                       | Phạm vi                                           |
| --------------------------- | --------------------------- | ------------------------------------------------- |
| Quản trị viên (`admin`)     | `admin@cinemavn.demo`       | Toàn chuỗi rạp                                    |
| Quản lý rạp (`manager`)     | `manager.nvc@cinemavn.demo` | Cụm rạp Nguyễn Văn Cừ (gắn khi có seed `cinemas`) |
| Nhân viên soát vé (`staff`) | `staff.nvc@cinemavn.demo`   | Cụm rạp Nguyễn Văn Cừ (gắn khi có seed `cinemas`) |
| Khách hàng (`customer`)     | `customer01@cinemavn.demo`  | Hồ sơ và lịch sử đặt vé của chính mình            |
| Khách hàng (`customer`)     | `customer02@cinemavn.demo`  | Hồ sơ và lịch sử đặt vé của chính mình            |
| Khách vãng lai (`guest`)    | _(không cần tài khoản)_     | Đặt vé và tra cứu vé bằng mã đặt chỗ              |

Quy trình nhánh, commit, Pull Request và review xem tại [CONTRIBUTING.md](./CONTRIBUTING.md).

## Triển khai Cloud

SPA chạy trên Vercel, 3 dịch vụ Express chạy trên Render Free (Docker) với CSDL Supabase. Cấu hình nằm trong
[`render.yaml`](./render.yaml) và [`apps/web/vercel.json`](./apps/web/vercel.json); các bước chi tiết xem
[docs/deploy-cloud.md](./docs/deploy-cloud.md).

## Phân công nhóm (4 thành viên)

| Thành viên                             | Vai trò chính                                                                                     |
| :------------------------------------- | :------------------------------------------------------------------------------------------------ |
| **TV1 — Ngọc** (`@Acrylite`)           | Tech Lead, Auth, Notification/QR, Monorepo, Docker/CI/Deploy, Security                            |
| **TV2 — Tiến** (`@Tienshatescodesing`) | Catalog, Cinema/Auditorium/Seat Setup, Pricing, SSR Share, OpenAPI, DB/FE Perf                    |
| **TV3 — Túc** (`@Tac-sudo`)            | Booking Engine, SeatMap, Guest Checkout, Payment Service + HMAC                                   |
| **TV4 — Hưng** (`@Neqqipy`)            | UI Foundation (`shadcn/ui` + `Intl`), Data Router, Showtime Ops, Staff Check-in, Recharts, E2E/QA |

## Tài liệu kế hoạch

- Số thứ tự Task chính thức là số **GitHub Issue #1–#48** (khớp sheet `Tasks` của _Project Contribution Report_ và tài liệu Drive của nhóm).
- Bản kế hoạch ban đầu: [cinema-booking-team-plan.md](./cinema-booking-team-plan.md) — lưu ý số thứ tự task trong file này **khác** số Issue, khi tham chiếu hãy dùng số Issue.
