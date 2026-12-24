# So sánh Kiến trúc CSR (SPA) và SSR (Trang chia sẻ phim) - Hệ thống CineVN

Tài liệu này tổng hợp kết quả đo đạc thực tế trên cùng mã nguồn hệ thống đặt vé xem phim **CineVN** giữa:

- **CSR (Client-Side Rendering):** Trang chi tiết phim trên ứng dụng SPA React 19 + Vite (`apps/web`, tuyến `/movies/:slug`).
- **SSR (Server-Side Rendering):** Trang chia sẻ phim kết xuất trực tiếp HTML từ Express 5 (`services/api`, tuyến `/share/movies/:slug`).

---

## 1. Môi trường và phương pháp đo

- **Môi trường:** Windows 11, Node.js `v26.15.0`, máy cục bộ (`127.0.0.1`), không bật network throttling.
- **Phương pháp:** Chạy 1 lượt warm-up, sau đó đo liên tiếp **5 lần** bằng `fetch` HTTP trực tiếp tới Express 5 (`/share/movies/dune-2`) và máy chủ phục vụ bản build production `apps/web/dist/` (`/movies/dune-2`), lấy giá trị **trung vị (median)**.
- **Kích thước gói tài nguyên:** Đọc trực tiếp từ kết quả build production `vite build` của `@cinema/web` và `Content-Length` thực tế của phản hồi SSR.

---

## 2. Bảng so sánh số liệu đo đạc thực tế

| Tiêu chí đánh giá                                     | CSR - SPA React (`/movies/dune-2`)                                                                                                                 | SSR - Trang chia sẻ Express (`/share/movies/dune-2`)                                                         | Nhận xét kỹ thuật                                                                     |
| :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------ |
| **TTFB trung vị (5 lần đo, local `127.0.0.1`)**       | **`0.69 ms`** (`[0.44, 0.64, 0.69, 0.84, 1.14] ms`)                                                                                                | **`1.62 ms`** (`[1.31, 1.44, 1.62, 2.35, 3.09] ms`, cộng `~0.1 ms` truy vấn PostgreSQL 17)                   | CSR phục vụ file tĩnh nhanh hơn ~0.9 ms ở gói đầu tiên, nhưng chưa chứa nội dung phim |
| **Kích thước HTML ban đầu**                           | **`1,546 bytes`** (`1.55 KB`, `0.77 KB` gzip) - chỉ chứa `<div id="root"></div>`                                                                   | **`5,665 bytes`** (`5.53 KB`) - chứa toàn bộ nội dung phim, suất chiếu và CSS nội tuyến                      | HTML của SSR lớn hơn ~4.1 KB nhưng đã đủ toàn bộ DOM hiển thị                         |
| **JS/CSS bắt buộc trước khi có nội dung (FCP/LCP)**   | **`585.42 KB`** chưa nén (**`173.30 KB` gzip**: `index.js` 157.18 KB + `index.css` 11.85 KB + `MovieDetailPage.js` 3.50 KB + `index.html` 0.77 KB) | **`0 KB` JavaScript** (CSS nội tuyến ngay trong HTML)                                                        | SSR loại bỏ hoàn toàn bước tải, giải mã và thực thi bundle React                      |
| **Số lượt gọi mạng (Round-trip) tới lúc có dữ liệu**  | **3 lượt nối tiếp:** `index.html` -> tải JS/CSS -> gọi `GET /api/v1/movies/dune-2` và `/api/v1/showtimes`                                          | **1 lượt duy nhất:** `GET /share/movies/dune-2` trả HTML đầy đủ                                              | SSR loại bỏ hoàn toàn chuỗi phụ thuộc mạng (network waterfall)                        |
| **FCP / Thời điểm thấy nội dung đầu tiên**            | Chỉ vẽ khung rỗng `<div id="root"></div>` sau TTFB; phải chờ tải & chạy `502 KB` JS + hoàn tất API JSON mới vẽ được tiêu đề và poster phim         | Vẽ toàn bộ nội dung ngay sau gói HTML đầu tiên (`~1.6 ms` TTFB + parse HTML/CSS nội tuyến, không chờ JS/API) | SSR cải thiện mạnh tốc độ hiển thị lần đầu, đặc biệt trên mạng 4G/3G                  |
| **Khả năng đọc của Crawler (`curl`, Zalo, Facebook)** | `curl` chỉ nhận `<div id="root"></div>`, **0 thẻ OpenGraph** riêng từng phim                                                                       | `curl` đọc **100% nội dung** và đủ thẻ `og:title`, `og:description`, `og:image`, `twitter:card`              | SSR giải quyết triệt để bài toán Link Preview và SEO                                  |
| **Tương tác phức tạp & chuyển trang nội bộ**          | Rất mượt: React Router + TanStack Query cache trong bộ nhớ, phù hợp `SeatMap`, đếm ngược giữ chỗ, giỏ combo                                        | Tải lại toàn trang khi chuyển hướng; không phù hợp tương tác trạng thái phức tạp                             | CSR vượt trội cho toàn bộ luồng đặt vé và quản trị                                    |

---

## 3. Output thực tế khi kiểm tra bằng `curl` / HTTP

### 3.1. Phản hồi thực tế của trang chia sẻ SSR (`GET /share/movies/dune-2`)

```html
HTTP/1.1 200 OK Content-Type: text/html; charset=utf-8 X-Content-Type-Options: nosniff Cache-Control: public, max-age=60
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

Hệ thống **CineVN** giữ nguyên **CSR (React SPA)** cho toàn bộ luồng đặt vé, lọc suất chiếu, chọn ghế và quản trị, đồng thời áp dụng **SSR chọn lọc** tại `/share/movies/:slug` để đảm bảo hiển thị tức thì (`0 KB` JS) và xem trước liên kết OpenGraph chuẩn trên mọi nền tảng mạng xã hội.
