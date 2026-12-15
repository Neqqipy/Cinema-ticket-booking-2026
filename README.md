# Cinema Ticket Booking System

Nền tảng đặt vé xem phim trực tuyến cho chuỗi rạp tại Việt Nam (Full-stack SOA: React 19 SPA + 3 Express 5 Services + PostgreSQL 17 + Docker).

## Kiến trúc hệ thống (Monorepo)

```text
cinema-booking-system/
├── .github/
│   ├── scripts/              # Script cho Bot nhắc việc & Bot nhắc review (4h -> 1h)
│   └── workflows/            # GitHub Actions (CI, Task Reminder, Review Reminder)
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

## Phân công nhóm (4 thành viên)

| Thành viên | Vai trò chính |
| :--- | :--- |
| **TV1 — Ngọc** (`@Acrylite`) | Tech Lead, Auth, Notification/QR, Monorepo, Docker/CI/Deploy, Security |
| **TV2 — Tiến** (`@vyntien`) | Catalog, Cinema/Auditorium/Seat Setup, Pricing, SSR Share, OpenAPI, DB/FE Perf |
| **TV3 — Túc** (`@Tac-sudo`) | Booking Engine, SeatMap, Guest Checkout, Payment Service + HMAC |
| **TV4 — Hưng** (`@Neqqipy`) | UI Foundation (`shadcn/ui` + `Intl`), Data Router, Showtime Ops, Staff Check-in, Recharts, E2E/QA |

## Tài liệu kế hoạch
- Xem chi tiết 48 tasks và lộ trình tại [cinema-booking-team-plan.md](./cinema-booking-team-plan.md).
