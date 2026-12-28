# Ứng dụng: `apps/web` (React 19 SPA)

Giao diện SPA dùng React 19, Vite, Tailwind CSS 4, `shadcn/ui`, React Router 8 (Data Router) và TanStack Query 5.

## 1. Cấu trúc định tuyến (Data Router)

Định nghĩa tập trung tại `src/routes/routes.jsx` với `createBrowserRouter`, `loader`, `action`, `middleware`, `lazy` theo từng trang và route lồng nhau:

- **Công khai / Khách (`PublicShell`):** `/`, `/showtimes`, `/movies/:slug`, `/showtimes/:showtimeId/seats`, `/showtimes/:showtimeId/checkout`, `/booking-lookup`, `/login`, `/register`, `/verify-email`, `/forbidden`, `*` (404).
- **Khách hàng (`customer`):** `/account/profile`, `/account/bookings`.
- **Nhân viên rạp (`staff`, `manager`, `admin`):** `/staff/check-in`.
- **Quản lý rạp (`manager`, `admin`):** `/manager/showtimes`, `/manager/bookings`, `/manager/reports`.
- **Quản trị viên (`admin`):** `/admin/dashboard`, `/admin/cinemas`, `/admin/movies`, `/admin/pricing`, `/admin/users`.

Route cần quyền được bảo vệ đồng thời ở hai lớp: `middleware` (`requireRoles` chặn trước khi chạy `loader`) và `<ProtectedRoute />` (phản ứng ngay khi phiên thay đổi hoặc đăng xuất). Truy cập chưa đăng nhập chuyển về `/login?redirectTo=...`; sai vai trò chuyển về `/forbidden` (403).

## 2. Quản lý trạng thái & dữ liệu

- **Server state:** `TanStack Query 5` (`QueryClientProvider` cấu hình trong `src/lib/query-client.js`), tự xóa cache khi chuyển phiên/đăng xuất.
- **Phiên xác thực:** Access Token chỉ nằm trong bộ nhớ (`src/features/auth/auth-store.js`), refresh token chỉ nằm trong cookie `HttpOnly`. `auth-session.js` lo toàn bộ vòng đời phiên: khôi phục bằng `/auth/refresh` khi tải trang, làm mới trước khi token hết hạn 1 phút, và gọi lại một lần khi API trả `ACCESS_TOKEN_EXPIRED`. Server thu hồi cả phiên nếu một refresh token bị gửi hai lần, nên các lời gọi đổi cookie chạy lần lượt giữa mọi tab (Web Locks). `localStorage` chỉ giữ thời điểm bắt đầu request đang chạy (`cinevn-auth-pending-since`) để F5 liên tục không làm mất phiên.
- **Trang tài khoản:** `/register`, `/verify-email`, `/login`, `/account/profile`, `/account/bookings` dùng `react-hook-form` với schema Zod chung ở `@cinema/shared-schemas/auth`.
- **Đăng nhập thử theo vai trò:** chỉ có ở môi trường dev và Vercel Preview (`VITE_ENABLE_DEV_LOGIN=true`). `vite.config.js` luôn tắt tính năng này khi `VERCEL_ENV=production`.
- **Luồng đặt vé (Flux - `BookingContext` + `useReducer`):** `src/features/booking/` quản lý đồng bộ 5 bước (`showtime` -> `seats` -> `concessions` -> `contact` -> `payment`) thuần trong bộ nhớ RAM (không lưu PII vào `localStorage`/`sessionStorage`). `BookingProvider` được gắn trong `PublicShell`, tự điền `contact` khi người dùng đăng nhập và tự reset phiên đặt vé khi đăng xuất hoặc đổi tài khoản. Mọi màn hình đặt vé đọc/ghi state qua hook `useBooking()`; giá tiền lưu số nguyên VND và định dạng hiển thị qua `formatCurrency` (`src/lib/intl.js`).
- **Bộ lọc URL:** Trang chủ đọc/ghi `?q=` và `?format=` qua `movieFiltersLoader` và `useSearchParams`.
- **Trợ lý ảo (`src/features/assistant/`):** `AssistantWidget` tải lười `AssistantPanel` khi khách mở khung chat để hỏi về phim, suất chiếu, giá vé và chính sách hủy vé.

## 3. Lưu ý bảo mật

- Chỉ gọi REST API JSON của các dịch vụ; không truy cập CSDL trực tiếp.
- Biến `VITE_*` được nhúng vào bundle phía client - **tuyệt đối không đặt bí mật** vào các biến này. Các biến đang dùng: `VITE_CORE_API_URL`, `VITE_PAYMENT_PUBLIC_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_ENABLE_DEV_LOGIN` (bị ép tắt khi `VERCEL_ENV=production`).
- Kiểm tra quyền phía client chỉ phục vụ điều hướng UI; mọi API vẫn phải kiểm tra `authorize` và `scopeToCinema` phía server.

## 4. Kiểm thử

```bash
npm test -w @cinema/web
npm test -w @cinema/web -- --coverage
npm run test:coverage # chạy toàn bộ workspace từ thư mục gốc
npm run build -w @cinema/web
```
