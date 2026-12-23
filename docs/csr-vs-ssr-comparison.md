# So sánh Kiến trúc CSR (SPA) và SSR (Trang chia sẻ) — Hệ thống CineVN

Tài liệu này tổng hợp kết quả đo đạc thực tế trên cùng mã nguồn hệ thống đặt vé xem phim **CineVN** giữa:

- **CSR (Client-Side Rendering):** Trang chi tiết phim trên ứng dụng SPA React 19 + Vite (`apps/web`, tuyến `/movies/:slug`).
- **SSR (Server-Side Rendering):** Trang chia sẻ phim & vé kết xuất trực tiếp HTML từ Express 5 (`services/api`, tuyến `/share/movies/:slug` và `/share/tickets/:code`).

---

## 1. Bảng so sánh số liệu đo đạc thực tế

| Tiêu chí đánh giá                                                      | CSR — SPA React (`/movies/:slug`)                                                                                               | SSR — Trang chia sẻ Express (`/share/movies/:slug`)                                                                        | Nhận xét kỹ thuật                                                                      |
| :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| **Kích thước HTML ban đầu**                                            | `1.55 KB` (`0.77 KB` gzip) — chỉ chứa `<div id="root"></div>`                                                                   | `~6.0 KB` (`~2.2 KB` gzip) — đã chứa toàn bộ nội dung phim, suất chiếu và CSS nội tuyến                                    | HTML của SSR lớn hơn ~4.5 KB nhưng đủ nội dung hiển thị ngay lập tức                   |
| **JS/CSS bắt buộc để vẽ lần đầu**                                      | `~580 KB` chưa nén (`~173 KB` gzip: `index.js` 157 KB + `index.css` 11.5 KB + `MovieDetailPage.js` 3.5 KB + chunk dùng chung)   | **`0 KB` JavaScript** (CSS nội tuyến trong HTML)                                                                           | SSR loại bỏ hoàn toàn chi phí tải, giải mã và thực thi bundle JS trên trình duyệt      |
| **Số lượt gọi mạng (Round-trip) đến lúc có dữ liệu**                   | **3 lượt nối tiếp:** `index.html` → tải JS/CSS → gọi `GET /api/v1/movies/:slug`, `/showtimes`, `/cinemas`                       | **1 lượt duy nhất:** `GET /share/movies/:slug` trả HTML đầy đủ                                                             | SSR giảm độ trễ chuỗi phụ thuộc mạng (waterfall) rõ rệt trên mạng di động              |
| **TTFB (Time to First Byte)**                                          | Rất thấp khi phục vụ file tĩnh từ CDN/Edge (`~5–20 ms`)                                                                         | Cao hơn nhẹ do server phải truy vấn PostgreSQL và render HTML (`~15–45 ms` cục bộ)                                         | CSR lợi thế về TTFB file tĩnh, nhưng TTFB sớm chưa đồng nghĩa người dùng thấy nội dung |
| **FCP (First Contentful Paint)**                                       | Chậm hơn vì phải chờ tải & chạy React + chờ API JSON hoàn tất                                                                   | Gần như tức thì ngay sau TTFB (trình duyệt dựng DOM và vẽ ngay khi nhận gói HTML đầu tiên)                                 | SSR cho tốc độ hiển thị nội dung đầu tiên (FCP/LCP) vượt trội ở lần truy cập đầu       |
| **Khả năng đọc của Crawler & Mạng xã hội (`curl`, Zalo, Facebook, X)** | `curl` chỉ thấy vỏ `<div id="root"></div>`, **không đọc được** `og:title`, `og:description`, `og:image` riêng từng phim         | `curl` đọc được **100% nội dung** và đầy đủ thẻ `<meta property="og:title">`, `og:description`, `og:image`, `twitter:card` | SSR giải quyết triệt để bài toán xem trước liên kết (Link Preview) và SEO              |
| **Chuyển trang nội bộ & tương tác phức tạp**                           | Rất mượt: React Router + TanStack Query cache tại bộ nhớ trình duyệt, phù hợp sơ đồ ghế `SeatMap`, đếm ngược giữ chỗ, giỏ combo | Tải lại toàn trang nếu điều hướng tiếp; không phù hợp cho màn hình chọn ghế thời gian thực                                 | CSR vượt trội cho các luồng tương tác giàu trạng thái                                  |

---

## 2. Minh chứng kiểm tra bằng `curl` (Khả năng đọc của Crawler)

### 2.1. Gọi trực tiếp trang chia sẻ SSR (`/share/movies/:slug`)

```bash
curl -i http://localhost:3000/share/movies/lat-mat-chuyen-tau-dem
```

Kết quả trả về `HTTP/1.1 200 OK`, `Content-Type: text/html; charset=utf-8` cùng đầy đủ thẻ OpenGraph ngay trong thân HTML:

```html
<meta property="og:type" content="video.movie" />
<meta property="og:site_name" content="CineVN" />
<meta property="og:locale" content="vi_VN" />
<meta property="og:title" content="..." />
<meta property="og:description" content="..." />
<meta property="og:image" content="http://localhost:5173/images/posters/..." />
```

### 2.2. Phòng thủ bảo mật bắt buộc trên trang SSR

Khác với React (mặc định tự escape nội dung text trong JSX), việc ghép chuỗi HTML phía máy chủ tiềm ẩn rủi ro **Stored/Reflected XSS** nếu không xử lý chặt. Hệ thống áp dụng 4 lớp bảo vệ trên các tuyến `/share/*`:

1. **Escape toàn bộ dữ liệu động:** Hàm `escapeHtml()` mã hóa 5 ký tự `&`, `<`, `>`, `"`, `'` trước khi nội suy vào nội dung HTML và thuộc tính thẻ `<meta>`. Dữ liệu chứa `<script>alert("xss")</script>` được chuyển thành chuỗi vô hại `&lt;script&gt;...`.
2. **Kiểm chứng URL ảnh/liên kết:** Hàm `sanitizeShareUrl()` chỉ chấp nhận giao thức `http://`, `https://` hợp lệ hoặc đường dẫn nội bộ bắt đầu bằng `/`; loại bỏ hoàn toàn `javascript:`, `data:`, `//` và ký tự điều khiển.
3. **Bảo vệ dữ liệu riêng tư & chống treo kết nối:**
   - Tuyến `/share/tickets/:code` gắn `Cache-Control: no-store`, `<meta name="robots" content="noindex, nofollow">` và tuyệt đối không truy vấn hay hiển thị thông tin định danh cá nhân (email, số điện thoại, họ tên).
   - Mọi truy vấn nội bộ được bọc bởi `AbortSignal.timeout` (timeout ngắn) để trả về `504` an toàn nếu CSDL phản hồi chậm.
4. **Thứ tự middleware Express:** Router `/share` được đăng ký **trước** middleware catch-all `notFoundHandler` và `errorHandler`.

---

## 3. Kết luận kiến trúc (Hybrid CSR + SSR chọn lọc)

Hệ thống **CineVN** áp dụng mô hình **lai (Hybrid)** thay vì ép toàn bộ ứng dụng sang SSR:

- **Dùng CSR (React SPA)** cho toàn bộ luồng đặt vé, lọc suất chiếu đa tiêu chí, chọn ghế thời gian thực, thanh toán và khu vực quản trị/nhân viên — nơi cần tương tác nhanh, quản lý trạng thái phức tạp và chia sẻ cache qua TanStack Query.
- **Dùng SSR chọn lọc** đúng tại các tuyến chia sẻ công khai (`/share/movies/:slug`, `/share/tickets/:code`) — nơi cần tốc độ hiển thị lần đầu cực nhanh, `0 KB` JavaScript và thẻ OpenGraph hoàn chỉnh cho công cụ tìm kiếm cùng các nền tảng nhắn tin (Zalo, Messenger, Facebook).
