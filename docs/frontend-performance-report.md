# Báo cáo Tối ưu Hiệu năng Frontend & Kiểm định Lighthouse Desktop

Tài liệu ghi nhận kết quả tối ưu tách gói mã nguồn (code splitting) bằng `React.lazy` + `Suspense`, chiến lược tải ảnh chống xô lệch bố cục (CLS) và kiểm định **Lighthouse Desktop** trên bản dựng production của ứng dụng web CineVN (`apps/web`).

## 1. Mục tiêu kỹ thuật

- Tách bundle theo từng route bằng `React.lazy` + `Suspense` (tách riêng toàn bộ khu vực vận hành `Admin` / `Manager` / `Staff`, thư viện biểu đồ `Recharts` và bộ quét mã `jsQR` khỏi trang chủ khách hàng `/`).
- Tổng dung lượng gói tải ban đầu (initial bundle JS + CSS) sau `vite build` đạt **<= 250 KB (gzip)**, không còn cảnh báo chunk vượt `500 kB`.
- Tối ưu hình ảnh poster: khóa tỷ lệ cố định `aspect-[2/3]` (`width="400" height="600"`), **không** gắn `loading="lazy"` lên ảnh ưu tiên màn hình đầu (LCP, dùng `loading="eager"` + `fetchPriority="high"`), gắn `loading="lazy"` + `decoding="async"` cho các poster nằm dưới màn hình đầu.
- Đạt điểm **Lighthouse Performance Desktop >= 80** khi đo trên bản build production (`vite preview`).

---

## 2. Các tối ưu đã triển khai

1. **Tách lười giao diện vận hành (`apps/web/src/routes/routes.jsx`):**
   - Chuyển `OpsShell` (`AdminLayout` cùng nhóm biểu tượng điều hướng quản trị) sang nạp lười bằng `React.lazy` + `<Suspense fallback={<RouteSkeleton />}>`.
   - Giữ toàn bộ các trang con (`HomePage`, `ShowtimesDiscoveryPage`, `MovieDetailPage`, `SeatSelectionPage`, `BookingCheckoutPage`, `BookingLookupPage`, `AdminDashboardPage`, `AdminCinemasPage`, `AdminMoviesPage`, `AdminPricingPage`, `AdminUsersPage`, `ManagerShowtimesPage`, `ManagerBookingsPage`, `ManagerReportsPage`, `StaffCheckInPage`, ...) ở dạng route lazy loading.
   - Thư viện `Recharts` được nạp lười bên trong `AnalyticsDashboardView` (`RechartsChartsBundle`), hoàn toàn không xuất hiện ở trang chủ `/`.
2. **Tách chunk thư viện lõi (`apps/web/vite.config.js`):**
   - Bổ sung `build.rollupOptions.output.manualChunks` tách riêng:
     - `vendor-react` (`react`, `react-dom`, `scheduler`)
     - `vendor-router` (`react-router`)
     - `vendor-query` (`@tanstack/react-query`)
     - `vendor-recharts` (`recharts`, `d3-*`, `victory-vendor`)
   - Nhờ tách ổn định theo nhóm thư viện, trình duyệt tái sử dụng được bộ nhớ đệm dài hạn (long-term caching) giữa các lần triển khai và loại bỏ hoàn toàn cảnh báo chunk > `500 kB`.
3. **Tối ưu ảnh LCP & chống CLS (`MoviePosterCard.jsx`, `MovieDetailPage.jsx`):**
   - Poster ưu tiên màn hình đầu (`priority={true}`) và poster chính ở trang chi tiết phim dùng `loading="eager"` kèm `fetchPriority="high"`.
   - Poster ngoài màn hình đầu (`priority={false}`) dùng `loading="lazy"` và `decoding="async"`, giữ cố định tỷ lệ `aspect-[2/3]` (`400 × 600`) cùng fallback khi ảnh lỗi.
4. **Kiểm chứng tự động ngưỡng ngân sách bundle (`apps/web/scripts/check-bundle-budget.mjs`):**
   - Phân tích trực tiếp `dist/index.html` sau `vite build`, đo dung lượng `gzip` thực tế của mọi tệp JS/CSS nạp ban đầu, xác nhận tổng `<= 250 KB gzip` và kiểm tra các chunk nặng (`recharts`, `OpsShell`, `AdminDashboard`, `jsQR`, `AdminCinemas`) không nằm trong danh sách nạp ban đầu.

---

## 3. So sánh dung lượng Bundle trước và sau tối ưu (`vite build`)

| Chỉ số                                                         |                     Trước tối ưu                     |                                       Sau tối ưu                                       | Kết luận                   |
| :------------------------------------------------------------- | :--------------------------------------------------: | :------------------------------------------------------------------------------------: | :------------------------- |
| Entry chunk lớn nhất                                           | `524.09 kB` (`165.55 kB` gzip) - cảnh báo `> 500 kB` |                     `223.65 kB` (`69.41 kB` gzip) - `vendor-react`                     | Đạt (0 cảnh báo)           |
| Tổng Initial Bundle nạp từ `dist/index.html` (JS + CSS)        |          `616.04 kB` raw (`180.18 kB` gzip)          |                         `607.11 KB` raw (**`177.90 KB` gzip**)                         | **Đạt (`<= 250 KB` gzip)** |
| Tách riêng `OpsShell` (`AdminLayout`)                          |              Gộp chung trong `index.js`              |                         Chunk riêng `4.45 kB` (`1.79 kB` gzip)                         | Đạt                        |
| Tách riêng `Recharts` (`/admin/dashboard`, `/manager/reports`) |            `479.75 kB` (`137.07 kB` gzip)            | `vendor-recharts`: `464.01 kB` (`133.22 kB` gzip) + `RechartsChartsBundle`: `15.95 kB` | Đạt (không nạp ở `/`)      |
| Tách riêng `jsQR` (`/staff/check-in`)                          |            `130.72 kB` (`47.46 kB` gzip)             |                             `130.72 kB` (`47.46 kB` gzip)                              | Đạt (không nạp ở `/`)      |

### Chi tiết các tệp nạp ban đầu tại `dist/index.html` (đo bằng `node apps/web/scripts/check-bundle-budget.mjs`)

| Tệp tài nguyên                                 |       Raw       | Gzip (level 9)  |
| :--------------------------------------------- | :-------------: | :-------------: |
| `/assets/index-*.js` (App shell + PublicShell) |   `152.51 KB`   |   `50.04 KB`    |
| `/assets/vendor-react-*.js`                    |   `218.41 KB`   |   `67.63 KB`    |
| `/assets/vendor-router-*.js`                   |   `106.11 KB`   |   `34.24 KB`    |
| `/assets/vendor-query-*.js`                    |   `40.28 KB`    |   `11.93 KB`    |
| `/assets/index-*.css`                          |   `89.80 KB`    |   `14.06 KB`    |
| **Tổng nạp ban đầu (Initial JS + CSS)**        | **`607.11 KB`** | **`177.90 KB`** |

_(Khi truy cập trang chủ `/`, trình duyệt nạp thêm chunk `HomePage` khoảng `4.14 kB` gzip, đưa tổng dung lượng tải trang chủ lên khoảng `182 KB` gzip - vẫn thấp hơn ngưỡng `250 KB` gzip gần `68 KB`.)_

---

## 4. Kết quả kiểm định Lighthouse Desktop (Production Build)

- **Môi trường đo:** Bản dựng production chạy qua `vite preview --host 127.0.0.1 --port 4173 --strictPort` (không đo trên dev server).
- **Công cụ:** Lighthouse `13.9.1`, preset `desktop`, Google Chrome `159.0.0.0` (Windows x64, `--headless=new`).
- **URL kiểm định:** `http://127.0.0.1:4173/` (Trang chủ).

| Hạng mục Lighthouse |    Điểm số    | Mục tiêu | Trạng thái |
| :------------------ | :-----------: | :------: | :--------: |
| **Performance**     | **100 / 100** | `>= 80`  |  **Đạt**   |
| **Accessibility**   | **92 / 100**  |    -     |    Tốt     |
| **Best Practices**  | **96 / 100**  |    -     |    Tốt     |
| **SEO**             | **91 / 100**  |    -     |    Tốt     |

### Chỉ số Core Web Vitals chi tiết

| Chỉ số                         | Giá trị thực đo | Điểm chuẩn hóa |
| :----------------------------- | :-------------: | :------------: |
| First Contentful Paint (FCP)   |     `0.5 s`     |     `1.00`     |
| Largest Contentful Paint (LCP) |     `0.5 s`     |     `1.00`     |
| Total Blocking Time (TBT)      |     `0 ms`      |     `1.00`     |
| Cumulative Layout Shift (CLS)  |     `0.001`     |     `1.00`     |
| Speed Index                    |     `0.7 s`     |     `1.00`     |
| Time to Interactive (TTI)      |     `0.5 s`     |     `1.00`     |

---

## 5. Cách tái lập kiểm tra nhanh

```bash
# 1. Dựng bản production và kiểm tra ngưỡng ngân sách <= 250 KB gzip
npm --workspace=@cinema/web run build
node apps/web/scripts/check-bundle-budget.mjs

# 2. Chạy server preview bản production (cổng 4173)
npm --workspace=@cinema/web run preview -- --host 127.0.0.1 --port 4173 --strictPort

# 3. Ở terminal khác, chạy Lighthouse Desktop
npx lighthouse http://127.0.0.1:4173/ --preset=desktop --view
```
