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
│   └── shared-schemas/       # Zod 4 schemas dùng chung FE/BE + hằng số domain
├── services/
│   ├── api/                  # Core Service (Auth, Catalog, Cinemas, Showtimes, Booking, Check-in, Reports, SSR Share)
│   ├── payment/              # Payment Service (Thanh toán giả lập + Webhook HMAC-SHA256)
│   └── notification/         # Notification Service (Email + QR vé điện tử + Mailpit)
├── apps/
│   └── web/                  # React 19 SPA (Vite, React Router 8 Data Router, TanStack Query 5, shadcn/ui)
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
npm --workspace=@cinema/api run dev   # chạy riêng 1 dịch vụ (đọc .env ở gốc repo)
```

Mỗi dịch vụ kiểm chứng biến môi trường bằng Zod khi khởi động; thiếu hoặc sai biến sẽ in danh sách lỗi và thoát ngay. Khởi chạy toàn bộ hệ thống bằng `docker compose up` sẽ được bổ sung ở Task #2.

Quy trình nhánh, commit, Pull Request và review xem tại [CONTRIBUTING.md](./CONTRIBUTING.md).

## Phân công nhóm (4 thành viên)

| Thành viên                   | Vai trò chính                                                                                     |
| :--------------------------- | :------------------------------------------------------------------------------------------------ |
| **TV1 — Ngọc** (`@Acrylite`) | Tech Lead, Auth, Notification/QR, Monorepo, Docker/CI/Deploy, Security                            |
| **TV2 — Tiến** (`@vyntien`)  | Catalog, Cinema/Auditorium/Seat Setup, Pricing, SSR Share, OpenAPI, DB/FE Perf                    |
| **TV3 — Túc** (`@Tac-sudo`)  | Booking Engine, SeatMap, Guest Checkout, Payment Service + HMAC                                   |
| **TV4 — Hưng** (`@Neqqipy`)  | UI Foundation (`shadcn/ui` + `Intl`), Data Router, Showtime Ops, Staff Check-in, Recharts, E2E/QA |

## Tài liệu kế hoạch

- Số thứ tự Task chính thức là số **GitHub Issue #1–#48** (khớp sheet `Tasks` của _Project Contribution Report_ và tài liệu Drive của nhóm).
- Bản kế hoạch ban đầu: [cinema-booking-team-plan.md](./cinema-booking-team-plan.md) — lưu ý số thứ tự task trong file này **khác** số Issue, khi tham chiếu hãy dùng số Issue.
