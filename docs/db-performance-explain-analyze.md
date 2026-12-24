# Báo cáo Tối ưu Hiệu năng CSDL, Connection Pool, Nén Response & `EXPLAIN ANALYZE`

Tài liệu này ghi nhận toàn bộ tối ưu hiệu năng tầng Backend & PostgreSQL 17 của hệ thống **CineVN** cùng kết quả đo `EXPLAIN (ANALYZE, BUFFERS)` thực tế phục vụ minh chứng báo cáo.

---

## 1. Các hạng mục tối ưu đã triển khai

### 1.1. Hệ thống chỉ mục PostgreSQL 17 (B-tree, Composite & Partial Index)

Bên cạnh các chỉ mục nền tảng trên `cinemas`, `auditoriums`, `seats`, `movies`, `showtimes`, `seat_holds`, `bookings` và `booking_seats`, hệ thống bổ sung 5 chỉ mục chuyên biệt cho các truy vấn lọc/sắp xếp tần suất cao (`20261223100000_add_performance_indexes.js`):

| Tên chỉ mục                               | Bảng & Cột                              | Loại chỉ mục                           | Truy vấn được tối ưu                                               |
| :---------------------------------------- | :-------------------------------------- | :------------------------------------- | :----------------------------------------------------------------- |
| `idx_showtimes_on_sale_cinema_starts`     | `showtimes (cinema_id, starts_at)`      | Partial (`WHERE status = 'on_sale'`)   | Lọc lịch chiếu đang mở bán theo cụm rạp & sắp xếp giờ chiếu        |
| `idx_showtimes_on_sale_movie_starts`      | `showtimes (movie_id, starts_at)`       | Partial (`WHERE status = 'on_sale'`)   | Tải suất chiếu sắp tới tại trang Chi tiết phim & trang chia sẻ SSR |
| `idx_showtimes_on_sale_format_starts`     | `showtimes (format, starts_at)`         | Partial (`WHERE status = 'on_sale'`)   | Lọc suất chiếu đang mở bán theo định dạng `2D`/`3D`/`IMAX`         |
| `idx_bookings_user_created`               | `bookings (user_id, created_at DESC)`   | Partial (`WHERE user_id IS NOT NULL`)  | Lịch sử đặt vé cá nhân (`/account/bookings`) sắp xếp mới nhất      |
| `idx_bookings_showtime_confirmed_checkin` | `bookings (showtime_id, checked_in_at)` | Partial (`WHERE status = 'confirmed'`) | Danh sách khán giả soát vé Staff Check-in & thống kê doanh thu     |

> **So sánh Partial Index mới (`idx_showtimes_on_sale_cinema_starts`) với Composite Index có sẵn (`idx_showtimes_cinema_starts`):**
>
> - Chỉ mục tổng hợp `idx_showtimes_cinema_starts (cinema_id, starts_at)` từ migration ban đầu lưu toàn bộ suất chiếu mọi trạng thái (`draft`, `on_sale`, `started`, `completed`, `cancelled`), nên kích thước chỉ mục tăng dần theo lịch sử vận hành và vẫn phải kiểm tra lọc lại cột `status`.
> - Chỉ mục từng phần `idx_showtimes_on_sale_cinema_starts (cinema_id, starts_at) WHERE status = 'on_sale'` chỉ lập chỉ mục cho các suất đang mở bán (chiếm tỷ lệ nhỏ so với dữ liệu lịch sử đã chiếu), giữ kích thước chỉ mục gọn nhẹ nằm trọn trong bộ nhớ đệm (`shared_buffers`), bỏ qua bước lọc `status` và hỗ trợ `Index Scan` kèm thứ tự `starts_at` không cần `Sort` cho luồng đặt vé.

### 1.2. Cấu hình Knex Connection Pool & PostgreSQL `statement_timeout`

Trong `services/api/src/db/knex.js` (đồng bộ `env.js`, `.env.example` và `docker-compose.yml`):

- **Connection Pool:** `min: 2` (`DB_POOL_MIN`), `max: 10` (`DB_POOL_MAX`, kiểm chứng fail-fast `DB_POOL_MIN <= DB_POOL_MAX` trong `env.js`), `idleTimeoutMillis: 30000`, `acquireTimeoutMillis: 10000`.
- **PostgreSQL `statement_timeout`:** Mặc định **`5000 ms`** (`DB_STATEMENT_TIMEOUT_MS`), gắn trực tiếp vào cấu hình kết nối `pg` để chủ động hủy truy vấn chạy quá lâu (trả lỗi `57014`, được `errorHandler` chuyển sang HTTP `504 DB_STATEMENT_TIMEOUT` thân thiện), ngăn chặn tình trạng 1 truy vấn chậm làm treo và cạn kiệt toàn bộ pool (`max: 10`). Riêng tiến trình CLI `migrate`/`seed` (`services/api/src/db/cli.js`) đặt tường minh `statementTimeoutMs: 0` để không bị ngắt giữa chừng khi tạo chỉ mục lớn.

### 1.3. Nén HTTP Response (`compression`)

- Bật middleware `compression({ threshold: 1024 })` trong `services/api/src/app.js`.
- Tự động nén `gzip` mọi phản hồi JSON/HTML có kích thước từ `1 KB` trở lên khi client gửi `Accept-Encoding: gzip` (giảm ~60–75% dung lượng băng thông cho các danh sách phim, suất chiếu, sơ đồ ghế), đồng thời bỏ qua các endpoint siêu nhỏ như `/health`.

---

## 2. Kết quả đo `EXPLAIN (ANALYZE, BUFFERS)` thực tế trên PostgreSQL 17

> **Lưu ý quan trọng về hành vi PostgreSQL Query Planner trên dữ liệu seed nhỏ:**
> Khi bảng dữ liệu mẫu (seed) chỉ chứa vài dòng (nằm gọn trong 1 trang bộ nhớ 8 KB), bộ lập kế hoạch chi phí của PostgreSQL **chủ động chọn `Seq Scan`** vì đọc trực tiếp 1 trang heap nhanh hơn đọc thêm trang chỉ mục — đây là hành vi hoàn toàn bình thường và tối ưu của PostgreSQL. Để xác minh kế hoạch sử dụng chỉ mục ở quy mô dữ liệu lớn (khi chi phí `Seq Scan` vượt `Index Scan`), ta kiểm chứng song song với `SET LOCAL enable_seqscan = off` trong transaction chỉ đọc.

### 2.1. Truy vấn danh sách suất chiếu theo cụm rạp (`GET /api/v1/showtimes`)

```sql
SELECT id, movie_id, starts_at, format
FROM showtimes
WHERE status = 'on_sale' AND cinema_id = $1
ORDER BY starts_at ASC
LIMIT 20;
```

**Trên bảng seed nhỏ (mặc định — PostgreSQL chọn `Seq Scan` + `Sort`):**

```text
Limit  (cost=1.10..1.10 rows=1 width=78) (actual time=0.036..0.037 rows=3 loops=1)
  ->  Sort  (Sort Key: starts_at, Sort Method: quicksort Memory: 25kB)
        ->  Seq Scan on showtimes
              Filter: (status = 'on_sale' AND cinema_id = $1)
Planning Time: 0.426 ms
Execution Time: 0.058 ms
```

**Xác minh chỉ mục mới (`idx_showtimes_on_sale_cinema_starts` — loại bỏ hoàn toàn bước `Sort`):**

```text
Limit  (cost=0.13..8.15 rows=1 width=78) (actual time=0.038..0.041 rows=3 loops=1)
  Buffers: shared hit=1 read=1
  ->  Index Scan using idx_showtimes_on_sale_cinema_starts on showtimes
        Index Cond: (cinema_id = $1)
Planning Time: 0.116 ms
Execution Time: 0.056 ms
```

### 2.2. Truy vấn trạng thái sơ đồ ghế theo suất chiếu (`GET /api/v1/showtimes/:id/seats`)

```sql
SELECT s.id, s.row_label, s.seat_number, sh.expires_at, bs.id AS booked_id
FROM seats s
LEFT JOIN seat_holds sh
  ON sh.seat_id = s.id AND sh.showtime_id = $1 AND sh.expires_at > NOW()
LEFT JOIN booking_seats bs
  ON bs.seat_id = s.id AND bs.showtime_id = $1 AND bs.is_active = true
WHERE s.auditorium_id = $2 AND s.is_active = true
ORDER BY s.row_label, s.seat_number;
```

**Kế hoạch thực thi (sử dụng đồng thời cả 3 chỉ mục trên `seats`, `seat_holds`, `booking_seats`):**

```text
Sort  (cost=34.62..34.82 rows=80 width=46) (actual time=0.767..0.773 rows=80 loops=1)
  ->  Hash Left Join (s.id = bs.seat_id)
        ->  Hash Left Join (s.id = sh.seat_id)
              ->  Bitmap Heap Scan on seats s
                    ->  Bitmap Index Scan on uq_seats_auditorium_position
              ->  Hash
                    ->  Index Scan using uq_seat_holds_showtime_seat on seat_holds sh
        ->  Hash
              ->  Bitmap Heap Scan on booking_seats bs
                    ->  Bitmap Index Scan on uq_booking_seats_active_showtime_seat
Planning Time: 5.375 ms
Execution Time: 0.914 ms
```

### 2.3. Truy vấn tra cứu đơn theo mã đặt chỗ (`booking_code`)

```text
Index Scan using uq_bookings_booking_code on bookings  (cost=0.14..8.16 rows=1 width=160) (actual time=0.007..0.007 rows=0 loops=1)
  Index Cond: ((booking_code)::text = 'CINE-DEMO-0001'::text)
Execution Time: 0.021 ms
```

---

## 3. Đối chiếu với chỉ tiêu hiệu năng (SLA - SQL & HTTP End-to-End)

Đo thời gian phản hồi HTTP (5 lần chạy nối tiếp sau 1 lần warm-up, lấy trung vị, có bật `Accept-Encoding: gzip` qua Express 5 + Zod + `compression`) kết hợp cùng `Execution Time` thực tế trên PostgreSQL 17:

| Hạng mục đo                                                   | Chỉ tiêu mục tiêu               | SQL Execution (PG 17)                                                    | HTTP Pipeline (trung vị 5 lần, gzip)                   | Trạng thái |
| :------------------------------------------------------------ | :------------------------------ | :----------------------------------------------------------------------- | :----------------------------------------------------- | :--------- |
| `GET /api/v1/showtimes` (lọc `on_sale` theo cụm rạp)          | `< 200 ms`                      | **`0.056 ms`** (`Index Scan` trên `idx_showtimes_on_sale_cinema_starts`) | **`4.98 ms`** (`3.76 KB` nén `gzip`)                   | **Đạt**    |
| `GET /api/v1/showtimes/:id/seats` (80 ghế + holds + bookings) | `< 100 ms`                      | **`0.914 ms`** (`Index Scan` / `Bitmap Index Scan` trên cả 3 bảng)       | **`4.22 ms`** (`7.20 KB` nén `gzip`)                   | **Đạt**    |
| Tra cứu đơn theo mã đặt chỗ (`booking_code`)                  | `< 100 ms`                      | **`0.021 ms`** (`Index Scan` trên `uq_bookings_booking_code`)            | `< 10 ms`                                              | **Đạt**    |
| Nén phản hồi HTTP (`compression`, payload >= 1 KB)            | Bật `gzip`                      | N/A                                                                      | Header `Content-Encoding: gzip` xác minh qua Supertest | **Đạt**    |
| Bảo vệ connection pool khỏi truy vấn treo                     | `max: 10` + `statement_timeout` | Hủy `pg_sleep(0.5)` với mã `57014` (`50ms`)                              | Chuyển sang HTTP `504 DB_STATEMENT_TIMEOUT`            | **Đạt**    |
