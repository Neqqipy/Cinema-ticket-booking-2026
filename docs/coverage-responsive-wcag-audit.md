# Báo cáo kiểm định Coverage, Responsive và WCAG AA

- Ngày kiểm định: `27/12/2026`
- Commit tham chiếu: `e1477a8` (nhánh `main`, sau PR `#132`)
- Nguồn đo Coverage: GitHub Actions CI Run `52111651210` (PostgreSQL 17, Mailpit)
- Phạm vi: Mục 3.2 (Coverage `services/api >= 60%`), Mục 3.4 (Responsive và WCAG 2.1 AA), kiểm tra dung lượng và an toàn bản dựng production của hệ thống CineVN.

## 1. Độ bao phủ mã nguồn (Coverage)

Độ bao phủ được đo tự động bằng `@vitest/coverage-v8` trên CI, xuất báo cáo HTML đầy đủ theo artifact `coverage-report`. Để chạy đầy đủ bộ kiểm thử tích hợp cục bộ bằng `npm run test:coverage`, môi trường cần có PostgreSQL cùng hai biến `TEST_CORE_DATABASE_URL` và `TEST_PAYMENT_DATABASE_URL`.

Bảng 1.1: Tổng hợp độ bao phủ mã nguồn các workspace

| Workspace                 |                      Lines | Statements |  Functions |   Branches | Trạng thái ngưỡng  |
| :------------------------ | -------------------------: | ---------: | ---------: | ---------: | :----------------- |
| **`services/api`**        | **86,96%** (`2.796/3.215`) | **85,14%** | **90,41%** | **75,77%** | **Đạt (`>= 60%`)** |
| `services/payment`        |         83,91% (`459/547`) |     82,70% |     88,99% |     71,22% | Tham khảo          |
| `services/notification`   |         91,97% (`172/187`) |     91,66% |     96,61% |     85,05% | Tham khảo          |
| `apps/web`                |     81,13% (`3.797/4.680`) |     80,64% |     78,32% |     72,02% | Tham khảo          |
| `packages/shared-schemas` |         89,19% (`685/768`) |     87,94% |     79,06% |     69,37% | Tham khảo          |
| `packages/observability`  |           98,18% (`54/55`) |     98,50% |    100,00% |     96,00% | Tham khảo          |

Chi tiết phạm vi đo của `services/api` (cấu hình ngưỡng `60%` cho cả 4 chỉ số trong `services/api/vitest.config.js`):

- Loại trừ `src/db/migrations/**` và `src/db/seeds/**` vì đây là script khởi tạo dữ liệu chạy một lần.
- Có `51/87` tệp nguồn đạt `100%` Line Coverage, gồm `src/app.js`, `src/config/env.js`, `src/db/knex.js`, toàn bộ `12/12` tệp `*.openapi.js` và toàn bộ `src/http/*` (trừ `rate-limit.js` đạt `86,20%`). Nhóm `*.dto.js` có `7/9` tệp đạt `100%` (`analytics.dto.js`: `98,64%`, `showtime.dto.js`: `87,50%`).
- Các module nghiệp vụ chính đều đạt từ `84%` trở lên: `showtimes` (`87,50% - 100%`), `check-in` (`90,62% - 100%`), `analytics` (`84,04% - 100%`), `auth` (`96,15% - 100%`), `bookings` (`86,13% - 100%`) và `seat-holds` (`85,47% - 100%`).
- Hai tệp `0%` là `src/server.js` và `src/db/cli.js` do là điểm khởi chạy tiến trình trực tiếp, không chứa logic nghiệp vụ.

## 2. Kiểm tra Responsive (Light Mode và Dark Mode)

Giao diện `apps/web` được kiểm thử tự động bằng Chromium (Playwright) trên `21` route và trạng thái (Khách hàng, Đặt vé/Checkout, Tra cứu vé QR, Tài khoản, Staff, Manager, Admin) tại `7` mốc chiều rộng `1280px`, `1024px`, `768px`, `640px`, `375px`, `360px`, `320px` cho cả Light Mode và Dark Mode (`294` lượt đo).

- Không ghi nhận lỗi tràn ngang tài liệu (`overflow-x`) trên cả `294` lượt đo.
- Bổ sung quy tắc ẩn thanh cuộn thừa cho màn hình `< 768px` tại `apps/web/src/index.css`, vẫn giữ thao tác cuộn ngang/dọc mượt trên `SeatMap` và `SeatLayoutEditor`.
- Đồng bộ lưới poster phim `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` ở cả `HomePage` và `ShowtimesDiscoveryPage`.
- Thành phần `DataTable` tự chuyển sang bố cục thẻ ở `< 1024px`, bỏ `!min-w-0`, căn phải cột số kèm `tabular-nums` (`Suất chiếu`, `Vé bán`, `Doanh thu`, `Tổng tiền`, `Giá vé`) và đưa biểu tượng sắp xếp sang bên trái tiêu đề ở cột căn phải để chữ tiêu đề thẳng mép với số liệu.
- Bổ sung `text-balance` và `text-pretty` cho các tiêu đề, đoạn mô tả chính để xử lý ngắt dòng cân đối trên màn hình hẹp.

## 3. Kiểm tra Khả năng Truy cập (WCAG 2.1 AA)

Bảng 3.1: Tổng hợp kết quả kiểm tra khả năng truy cập WCAG 2.1 AA

| Hạng mục                                                   |    Kết quả    | Chi tiết áp dụng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| :--------------------------------------------------------- | :-----------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thuộc tính `alt` hình ảnh                                  | Đạt (`19/19`) | Toàn bộ `<img>` (`17` trong `apps/web/src`, `1` trong `services/api/.../share.html.js`, `1` trong `services/payment/.../sepay-checkout.routes.js`) đều có `alt` tiếng Việt rõ nghĩa hoặc `alt=""` khi chỉ mang tính trang trí.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Nhãn `label` biểu mẫu                                      | Đạt (`100%`)  | Mọi `<input>`, `<select>`, `<textarea>` đều gắn `<label htmlFor>` hoặc `aria-label`; đã bổ sung `aria-invalid` và `aria-describedby` tại `ShowtimeFormDialog.jsx`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Tương phản màu sắc (`>= 4,5:1` chữ, `>= 3:1` viền control) |      Đạt      | Nâng viền `--input` từ `1,48:1` lên `3,09:1` (Light Mode trên nền `#ffffff`) và `3,34:1` (Dark Mode trên nền `#141115`); tăng tương phản `Badge` `warning`/`success` và `AVATAR_TONES` (`AdminUsersPage.jsx`) ở Light Mode; chuyển badge `bg-primary/15 text-primary` sang `variant="accent"`; đổi `text-amber-600` -> `text-amber-700`, `text-emerald-600` -> `text-emerald-700`, `text-amber-700` -> `text-amber-800` (`SeatLayoutEditor.jsx`); bổ sung `dark:text-rose-400` / `dark:text-red-400` cho chữ nhấn, mã lỗi và thông báo `text-destructive` trên nền tối (`ForbiddenPage`, `BookingLookupPage`, `BookingResultCard`, `ManagerBookingsPage`, `ManagerShowtimesPage`, `AnalyticsFilterBar`, `QrScannerPanel`, `SeatLayoutEditor`). |
| Điều hướng bàn phím và ARIA                                |      Đạt      | Có liên kết bỏ qua điều hướng (`skip-to-content`) ở `CustomerLayout` và `AdminLayout`; chuẩn hóa `role="tablist"`, `aria-controls`, phím `ArrowLeft`/`ArrowRight` kèm gọi `.focus()` chuyển tiêu điểm sang nút mới tại `AdminPricingPage`, `HomePage` và `radiogroup` tại `SeatLayoutEditor` (có unit test kiểm chứng `toHaveFocus()` khi bấm mũi tên liên tiếp); đổi `role="listbox"` sang `role="group"`/`aria-pressed` tại `StaffCheckInPage`; bổ sung `role="status"` trên `Skeleton` đang tải ở `CustomerLayout` và `aria-hidden="true"` cho badge góc poster ở `MoviePosterCard`; thêm `<h1>` cho `ForbiddenPage`, `NotFoundPage`, `RouteErrorBoundary` và trạng thái hết phiên `BookingCheckoutPage`.                                   |
| Giảm chuyển động (`prefers-reduced-motion`)                |      Đạt      | Bổ sung `motion-reduce:transition-none motion-reduce:transform-none` cho hiệu ứng phóng to poster, thẻ suất chiếu và nút CTA.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## 4. Bản dựng production và hệ thống tài liệu `README.md`

- Dung lượng Initial Bundle (`dist/index.html`): `174,71 KB` gzip (`603,10 KB` raw, đạt ngưỡng `<= 250 KB` gzip), đã tách riêng `OpsShell`, `Recharts` và `jsQR`.
- Quét tĩnh bản dựng `apps/web/dist`: không phát hiện khóa bí mật, chuỗi kết nối CSDL, token hay mật khẩu; `VITE_ENABLE_DEV_LOGIN` bị ép tắt khi `VERCEL_ENV=production`.
- Hệ thống `README.md`: đã cập nhật đồng bộ `README.md` gốc, `services/api/README.md`, `services/payment/README.md`, `apps/web/README.md` và `packages/shared-schemas/README.md` theo đúng endpoint, bảng CSDL, biến môi trường và lệnh kiểm thử hiện hành.

## 5. Lệnh tái lập và ghi chú tồn đọng

```bash
npm run test:coverage
npm run lint
npm run format:check
npm test -w @cinema/web
npm run build -w @cinema/web
node apps/web/scripts/check-bundle-budget.mjs
```

Ghi chú tồn đọng: trang SSR chia sẻ tại `services/api/src/modules/share/share.html.js` hiện còn hiển thị chuỗi kỹ thuật `(Asia/Ho_Chi_Minh)` và `(UTC+7)` ở phần giờ chiếu/chân trang; hạng mục này cần được rà soát riêng trong đợt cập nhật module `share`.
