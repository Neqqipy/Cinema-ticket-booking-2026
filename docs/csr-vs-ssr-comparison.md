# So sánh Kiến trúc CSR (SPA) và SSR (Trang chia sẻ phim) - Hệ thống CineVN

Tài liệu này tổng hợp kết quả đo đạc thực tế trên cùng mã nguồn hệ thống đặt vé xem phim **CineVN** giữa:

- **CSR (Client-Side Rendering):** Trang chi tiết phim trên ứng dụng SPA React 19 + Vite (`apps/web`, tuyến `/movies/:slug`).
- **SSR (Server-Side Rendering):** Trang chia sẻ phim kết xuất trực tiếp HTML từ Express 5 (`services/api`, tuyến `/share/movies/:slug`).

---

## 1. Môi trường và phương pháp đo

- **Thiết bị & Runtime:** Windows 11 (x64), Node.js `v26.15.0`, Google Chrome Headless `159` điều khiển qua Chrome DevTools Protocol (`Network.setCacheDisabled: true`, đo `PerformanceNavigationTiming` cho TTFB và `PerformanceObserver` cho FCP/LCP).
- **Kịch bản đo:** Mỗi tuyến được đo **3 lần liên tiếp** (xóa cache trình duyệt trước mỗi lượt) và lấy **trung vị (median)** ở 2 chế độ mạng:
  1. **No throttling** (máy cục bộ `127.0.0.1`, độ trễ `0 ms`).
  2. **Slow 4G** (chuẩn Chrome DevTools: `1.6 Mbps` download, `750 Kbps` upload, `150 ms` RTT).
- **Kích thước gói tài nguyên:** Lấy từ bản build production `vite build` của `@cinema/web` và `Content-Length` thực tế của phản hồi SSR.

---

## 2. Bảng so sánh số liệu đo đạc thực tế

| Tiêu chí đánh giá                                     | CSR - SPA React (`/movies/dune-2`)                                                                                                                  | SSR - Trang chia sẻ Express (`/share/movies/dune-2`)                                        | Nhận xét kỹ thuật                                          |
| :---------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------ | :--------------------------------------------------------- |
| **TTFB trung vị - No throttling (3 lần)**             | **`2.2 ms`** (`[1.8, 2.2, 6.4] ms`)                                                                                                                 | **`2.0 ms`** (`[2.0, 2.0, 17.3] ms`)                                                        | Gần tương đương trên mạng cục bộ                           |
| **FCP trung vị - No throttling (3 lần)**              | **`120 ms`** (`[96, 120, 348] ms`)                                                                                                                  | **`32 ms`** (`[28, 32, 88] ms`)                                                             | SSR hiển thị nội dung đầu tiên nhanh gấp **3.75 lần**      |
| **LCP trung vị - No throttling (3 lần)**              | **`120 ms`** (`[96, 120, 348] ms`)                                                                                                                  | **`32 ms`** (`[28, 32, 88] ms`)                                                             | SSR vẽ xong phần tử chính nhanh hơn `88 ms`                |
| **TTFB trung vị - Slow 4G (3 lần)**                   | **`150.0 ms`** (`[150.0, 150.0, 150.1] ms`)                                                                                                         | **`150.1 ms`** (`[150.1, 150.1, 150.2] ms`)                                                 | Đều chịu 1 vòng RTT `150 ms` cho gói HTML đầu tiên         |
| **FCP trung vị - Slow 4G (3 lần)**                    | **`3,556 ms`** (`[3552, 3556, 3560] ms`)                                                                                                            | **`208 ms`** (`[204, 208, 212] ms`)                                                         | Trên mạng Slow 4G, SSR nhanh hơn CSR khoảng **17 lần**     |
| **LCP trung vị - Slow 4G (3 lần)**                    | **`3,556 ms`** (`[3552, 3556, 3560] ms`)                                                                                                            | **`208 ms`** (`[204, 208, 212] ms`)                                                         | CSR phải tải toàn bộ gói `585.42 KB` trước khi vẽ DOM      |
| **Kích thước HTML ban đầu**                           | **`1,546 bytes`** (`1.55 KB`, `0.77 KB` gzip) - chỉ có `<div id="root"></div>`                                                                      | **`5,665 bytes`** (`5.53 KB`) - chứa đủ nội dung phim, suất chiếu và CSS nội tuyến          | HTML SSR lớn hơn ~4.1 KB nhưng hiển thị được ngay          |
| **Tổng tải bắt buộc trước FCP**                       | **`585.42 KB`** chưa nén (**`173.30 KB` gzip**: `index.js` 502.03 KB + `index.css` 71.60 KB + `MovieDetailPage.js` 10.24 KB + `index.html` 1.55 KB) | **`5.53 KB`** HTML + **`0 KB` JavaScript**                                                  | SSR loại bỏ hoàn toàn chi phí tải và thực thi bundle React |
| **Số lượt gọi mạng tới lúc có dữ liệu**               | **3 lượt nối tiếp:** `index.html` -> tải JS/CSS -> gọi API `/movies/:slug`, `/showtimes`                                                            | **1 lượt duy nhất:** `GET /share/movies/dune-2`                                             | SSR triệt tiêu chuỗi phụ thuộc mạng (network waterfall)    |
| **Khả năng đọc của Crawler (`curl`, Zalo, Facebook)** | `curl` chỉ nhận `<div id="root"></div>`, **0 thẻ OpenGraph** riêng từng phim                                                                        | `curl` đọc **100% nội dung** và đủ `og:title`, `og:description`, `og:image`, `twitter:card` | SSR giải quyết triệt để Link Preview và SEO                |
| **Tương tác phức tạp & chuyển trang nội bộ**          | Rất mượt: React Router + TanStack Query cache tại bộ nhớ, phù hợp `SeatMap`, đếm ngược giữ chỗ, giỏ combo                                           | Tải lại toàn trang khi chuyển hướng; không phù hợp tương tác trạng thái phức tạp            | CSR vượt trội cho toàn bộ luồng đặt vé và quản trị         |

---

## 3. Output thực tế khi kiểm tra bằng `curl` / HTTP

### 3.1. Phản hồi thực tế của trang chia sẻ SSR (`GET /share/movies/dune-2`)

```text
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
X-Content-Type-Options: nosniff
Cache-Control: public, max-age=60
Content-Length: 5665

  <title>Dune: Hành Tinh Cát 2 - Đặt vé tại CineVN</title>
  <meta property="og:url" content="http://127.0.0.1:57438/share/movies/dune-2" />
  <meta property="og:type" content="video.movie" />
  <meta property="og:site_name" content="CineVN" />
  <meta property="og:locale" content="vi_VN" />
  <meta property="og:title" content="Dune: Hành Tinh Cát 2" />
  <meta property="og:description" content="Hành trình trở lại hành tinh cát Arrakis của Paul Atreides." />
  <meta property="og:image" content="http://localhost:5173/images/posters/dune-2.jpg" />
  <meta name="twitter:image" content="http://localhost:5173/images/posters/dune-2.jpg" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="Dune: Hành Tinh Cát 2" />
  <meta name="twitter:description" content="Hành trình trở lại hành tinh cát Arrakis của Paul Atreides." />
```

### 3.2. Phản hồi thực tế của trang CSR (`GET /movies/dune-2` trên bản build SPA)

```html
<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>CineVN - Đặt vé xem phim trực tuyến</title>
    <script type="module" crossorigin src="/assets/index-Cf1frdCt.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-DT1mRVYv.css" />
  </head>
  <body class="min-h-screen bg-background text-foreground antialiased">
    <div id="root"></div>
  </body>
</html>
```

---

## 4. Phòng thủ bảo mật trên trang SSR

1. **Escape toàn bộ dữ liệu động:** Hàm `escapeHtml()` mã hóa đủ 5 ký tự `&`, `<`, `>`, `"`, `'` trước khi nội suy vào HTML và thuộc tính `<meta>`. Dữ liệu chứa `<script>alert(1)</script>` được mã hóa thành `&lt;script&gt;alert(1)&lt;/script&gt;`.
2. **Kiểm chứng URL ảnh/liên kết:** Hàm `sanitizeShareUrl()` chỉ chấp nhận giao thức `http://`, `https://` hợp lệ hoặc đường dẫn nội bộ bắt đầu bằng `/`; loại bỏ `javascript:`, `data:`, `//` và ký tự điều khiển.
3. **Không công khai mã đặt chỗ qua URL chia sẻ:** Chỉ mở tuyến chia sẻ công khai cho trang phim (`/share/movies/:slug`), không công khai trang chia sẻ vé theo `booking_code` để tránh nguy cơ lộ mã tra cứu/hủy vé hoặc dò mã tuần tự.
4. **Giới hạn thời gian truy vấn & thứ tự middleware:** Kết hợp `AbortSignal.timeout` và Knex `.timeout(ms, { cancel: true })` để hủy truy vấn quá hạn (trả `504`), đồng thời gắn router `/share` **trước** `notFoundHandler` và `errorHandler`.

---

## 5. Kết luận kiến trúc (Hybrid CSR + SSR chọn lọc)

Hệ thống **CineVN** giữ nguyên **CSR (React SPA)** cho toàn bộ luồng đặt vé, lọc suất chiếu, chọn ghế và quản trị, đồng thời áp dụng **SSR chọn lọc** tại `/share/movies/:slug` để đảm bảo tốc độ hiển thị lần đầu cực nhanh (`208 ms` so với `3,556 ms` trên Slow 4G, `0 KB` JS) và xem trước liên kết OpenGraph chuẩn trên mọi nền tảng mạng xã hội.
