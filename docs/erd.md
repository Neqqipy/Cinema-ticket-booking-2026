# Thiết kế CSDL & Sơ đồ ERD — Cinema Ticket Booking System

Tài liệu này mô tả sơ đồ thực thể quan hệ (ERD) tổng thể theo **Template 7 (Data Dictionary)** của nhóm (PostgreSQL 17, Knex 3 ESM) và từ điển dữ liệu chi tiết cho 8 bảng lõi do **Issue #6 (TV2)** triển khai.

## 1. Phân tách CSDL theo kiến trúc SOA

- **`cinema_core`** (sở hữu bởi `services/api`): 15 bảng.
  - **Đã triển khai ở Issue #8 (TV1):** `users`, `refresh_tokens`, `email_verifications`.
  - **Triển khai ở Issue #6 (TV2):** `cinemas`, `auditoriums`, `seats`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `concessions` + khóa ngoại `fk_users_cinema_id` và hàm trigger `cinema_core_set_updated_at()`.
  - **Đã triển khai ở Issue #11 (TV3):** `seat_holds`, `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events`.
  - **Đã triển khai ở Issue #17 (TV4) & #21 (TV3):** bảng `showtimes` (#17) cùng 3 khóa ngoại `fk_seat_holds_showtime_id` (`ON DELETE CASCADE`), `fk_bookings_showtime_id` (`ON DELETE RESTRICT`), `fk_booking_seats_showtime_id` (`ON DELETE RESTRICT`) (#21).
- **`cinema_payment`** (sở hữu bởi `services/payment`, **đã triển khai ở Issue #11 - TV3**): 2 bảng (`payment_transactions`, `webhook_deliveries`) + hàm trigger `cinema_payment_set_updated_at()`, liên kết logic qua `booking_code` (không tạo FK xuyên CSDL).

## 2. Sơ đồ ERD tổng thể (17 bảng)

```mermaid
erDiagram
    %% ===== cinema_core: Auth & Users (#8 - TV1) =====
    users {
        uuid id PK
        varchar email UK
        text password_hash
        varchar full_name
        varchar phone
        varchar role
        uuid cinema_id FK "FK added in #6"
        timestamptz email_verified_at
        varchar google_sub UK "#122"
        text avatar_url "data URL (#133)"
        timestamptz deleted_at "soft delete (#133)"
        timestamptz created_at
        timestamptz updated_at
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        char token_hash UK
        uuid family_id
        timestamptz expires_at
        timestamptz revoked_at
        uuid replaced_by_id FK
        timestamptz created_at
    }
    email_verifications {
        uuid id PK
        uuid user_id FK
        char token_hash UK
        timestamptz expires_at
        timestamptz used_at
        timestamptz created_at
    }

    %% ===== cinema_core: Core Catalog, Cinemas & Pricing (#6 - TV2) =====
    cinemas {
        uuid id PK
        varchar name
        varchar slug UK
        text address
        varchar city
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }
    auditoriums {
        uuid id PK
        uuid cinema_id FK
        varchar name
        varchar format
        int row_count
        int col_count
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }
    seats {
        uuid id PK
        uuid auditorium_id FK
        varchar row_label
        int seat_number
        varchar seat_type
        varchar couple_group
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }
    genres {
        uuid id PK
        varchar name UK
        varchar slug UK
        timestamptz created_at
        timestamptz updated_at
    }
    movies {
        uuid id PK
        varchar title
        varchar slug UK
        text description
        varchar director
        text cast_members
        int duration_minutes
        date release_date
        varchar age_rating
        varchar language
        text poster_url
        text banner_url
        text trailer_url
        varchar status
        timestamptz created_at
        timestamptz updated_at
    }
    movie_genres {
        uuid movie_id PK,FK
        uuid genre_id PK,FK
        timestamptz created_at
    }
    pricing_rules {
        uuid id PK
        varchar name
        varchar format
        varchar seat_type
        varchar day_type
        varchar time_slot
        time start_time
        time end_time
        int price_vnd
        int priority
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }
    concessions {
        uuid id PK
        varchar code UK
        varchar name
        text description
        int price_vnd
        text image_url
        boolean is_available
        timestamptz created_at
        timestamptz updated_at
    }

    %% ===== cinema_core: Showtimes (#17 - TV4) & Booking (#11 - TV3) =====
    showtimes {
        uuid id PK
        uuid movie_id FK
        uuid auditorium_id FK
        uuid cinema_id FK
        timestamptz starts_at
        timestamptz ends_at
        varchar format
        varchar status
    }
    seat_holds {
        uuid id PK
        uuid showtime_id FK
        uuid seat_id FK
        varchar hold_token
        uuid user_id FK
        timestamptz expires_at
    }
    bookings {
        uuid id PK
        varchar booking_code UK
        uuid user_id FK
        uuid showtime_id FK
        varchar customer_name
        varchar customer_email
        varchar customer_phone
        int total_amount_vnd
        varchar status
        timestamptz checked_in_at
        uuid checked_in_by FK
    }
    booking_seats {
        uuid id PK
        uuid booking_id FK
        uuid showtime_id FK
        uuid seat_id FK
        int price_vnd
        boolean is_active
    }
    booking_concessions {
        uuid id PK
        uuid booking_id FK
        uuid concession_id FK
        int quantity
        int unit_price_vnd
    }
    processed_webhook_events {
        varchar event_id PK
        timestamptz received_at
    }

    %% ===== cinema_payment (#11 - TV3, separate DB) =====
    payment_transactions {
        uuid id PK
        varchar booking_code
        int amount_vnd
        varchar status
        varchar provider_ref
        varchar refund_idempotency_key "#143"
        timestamptz paid_at
        timestamptz refunded_at
    }
    webhook_deliveries {
        uuid id PK
        varchar event_id UK
        uuid transaction_id FK
        varchar event_type
        int http_status
        int attempts
        timestamptz last_attempt_at
        timestamptz delivered_at
    }

    %% ===== Relationships =====
    cinemas ||--o{ users : "cinema_id (ON DELETE SET NULL)"
    users ||--o{ refresh_tokens : "user_id"
    refresh_tokens |o--o{ refresh_tokens : "replaced_by_id"
    users ||--o{ email_verifications : "user_id"

    cinemas ||--o{ auditoriums : "cinema_id (RESTRICT)"
    auditoriums ||--o{ seats : "auditorium_id (CASCADE)"
    movies ||--o{ movie_genres : "movie_id (CASCADE)"
    genres ||--o{ movie_genres : "genre_id (RESTRICT)"

    movies ||--o{ showtimes : "movie_id (#17)"
    auditoriums ||--o{ showtimes : "auditorium_id (#17)"
    cinemas ||--o{ showtimes : "cinema_id (#17)"

    showtimes ||--o{ seat_holds : "showtime_id (#11)"
    seats ||--o{ seat_holds : "seat_id (#11)"
    users |o--o{ seat_holds : "user_id (#11)"

    users |o--o{ bookings : "user_id (#11)"
    users |o--o{ bookings : "checked_in_by (SET NULL, #11)"
    showtimes ||--o{ bookings : "showtime_id (#11, FK in #17)"
    bookings ||--o{ booking_seats : "booking_id (#11)"
    showtimes ||--o{ booking_seats : "showtime_id (#11)"
    seats ||--o{ booking_seats : "seat_id (#11)"
    bookings ||--o{ booking_concessions : "booking_id (#11)"
    concessions ||--o{ booking_concessions : "concession_id (#11)"

    payment_transactions ||--o{ webhook_deliveries : "transaction_id (#11)"
```

## 3. Từ điển dữ liệu 8 bảng lõi (Issue #6)

### Quy ước chung & điểm thiết kế đề xuất

- **Chuẩn bắt buộc (Template 7):** `snake_case`, khóa chính `uuid` (`gen_random_uuid()`), thời gian `timestamptz` (UTC), tiền tệ `integer` VND, ràng buộc đặt tên rõ `pk_*`, `uq_*`, `fk_*`, `ck_*`, `idx_*`.
- **Trigger `cinema_core_set_updated_at()`:** Tách riêng ở migration `20261220095900_create_updated_at_trigger_fn.js`, gắn cho 7 bảng có cột `updated_at` (`cinemas`, `auditoriums`, `seats`, `genres`, `movies`, `pricing_rules`, `concessions`).
- **Quyết định thiết kế đề xuất (chưa khóa cứng trong Template 7):**
  - `movies.age_rating` dùng chuẩn phân loại phim Việt Nam (`P`, `K`, `T13`, `T16`, `T18`); `movies.status` dùng `coming_soon`, `now_showing`, `ended`.
  - `concessions.code` là khóa tự nhiên bổ sung để đảm bảo seed idempotent mà không ghi đè tên/giá Admin đã chỉnh sửa.
  - `pricing_rules.time_slot` kiểm tra định dạng `^[a-z][a-z0-9_]*$` (không hardcode 4 giá trị cố định) để mở rộng khung giờ linh hoạt; quy tắc không chồng lấp khoảng `[start_time, end_time)` kiểm soát ở tầng service (Issue #20).
  - Ràng buộc đa dòng của `seats.couple_group` (đúng 2 ghế liền kề cùng hàng) và quy tắc không để ghế lẻ (`BR-01`) kiểm soát ở tầng seed (#6), API sơ đồ ghế (#15) và validator đặt vé (#22).

### Tóm tắt 8 bảng & chỉ mục

| Bảng            | Khóa chính / Khóa ngoại                                                                  | Ràng buộc UNIQUE & CHECK chính                                                                                                                                                                    | Chỉ mục (Indexes)                                                                                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cinemas`       | `pk_cinemas (id)` · `users.cinema_id` → `fk_users_cinema_id` (`ON DELETE SET NULL`)      | `uq_cinemas_slug`, `ck_cinemas_slug_format`                                                                                                                                                       | `idx_cinemas_active_city (is_active, city)`                                                                                                                        |
| `auditoriums`   | `pk_auditoriums (id)` · `fk_auditoriums_cinema_id` (`ON DELETE RESTRICT`)                | `uq_auditoriums_cinema_name (cinema_id, name)`, `ck_auditoriums_format ('2D','3D','IMAX')`, `ck_auditoriums_dimensions`                                                                           | `idx_auditoriums_cinema_active (cinema_id, is_active)`                                                                                                             |
| `seats`         | `pk_seats (id)` · `fk_seats_auditorium_id` (`ON DELETE CASCADE`)                         | `uq_seats_auditorium_position (auditorium_id, row_label, seat_number)`, `ck_seats_seat_type ('standard','vip','couple')`, `ck_seats_couple_group`                                                 | `idx_seats_auditorium_active (auditorium_id, is_active)`, partial `idx_seats_auditorium_couple_group (auditorium_id, couple_group) WHERE couple_group IS NOT NULL` |
| `genres`        | `pk_genres (id)`                                                                         | `uq_genres_name`, `uq_genres_slug`, `ck_genres_slug_format`                                                                                                                                       | Unique indexes trên `name`, `slug`                                                                                                                                 |
| `movies`        | `pk_movies (id)`                                                                         | `uq_movies_slug`, `ck_movies_duration (1..600)`, `ck_movies_age_rating`, `ck_movies_status`                                                                                                       | `idx_movies_status_release (status, release_date)`, `idx_movies_title_lower (lower(title) varchar_pattern_ops)`                                                    |
| `movie_genres`  | `pk_movie_genres (movie_id, genre_id)` · `movie_id` (`CASCADE`), `genre_id` (`RESTRICT`) | PK kép chống gán trùng thể loại                                                                                                                                                                   | `idx_movie_genres_genre_id (genre_id)`                                                                                                                             |
| `pricing_rules` | `pk_pricing_rules (id)`                                                                  | `uq_pricing_rules_slot (format, seat_type, day_type, time_slot)`, `ck_pricing_rules_time_slot_format`, `ck_pricing_rules_time_range (start_time < end_time)`, `ck_pricing_rules_price_vnd (>= 0)` | `idx_pricing_rules_lookup (is_active, format, seat_type, day_type)`                                                                                                |
| `concessions`   | `pk_concessions (id)`                                                                    | `uq_concessions_code`, `ck_concessions_code_format`, `ck_concessions_price_vnd (>= 0)`                                                                                                            | `idx_concessions_available (is_available)`                                                                                                                         |

## 4. Từ điển dữ liệu các bảng Đặt vé & Thanh toán (Issue #11)

### Quy ước dùng chung cho các Issue phụ thuộc (`#17`, `#18`, `#21`, `#30`, `#32`, `#43`)

- **Khóa ngoại `showtime_id` (bổ sung ở Issue `#21` sau khi `#17` tạo bảng `showtimes`):** `fk_seat_holds_showtime_id` (`ON DELETE CASCADE`), `fk_bookings_showtime_id` (`ON DELETE RESTRICT`), `fk_booking_seats_showtime_id` (`ON DELETE RESTRICT`).
- **Chống đặt trùng ghế & nhả ghế khi hủy vé (`booking_seats.is_active`):** Partial Unique Index `uq_booking_seats_active_showtime_seat` trên `(showtime_id, seat_id) WHERE is_active = true` chặn đặt trùng ở tầng CSDL. Khi hủy/hết hạn đơn đặt vé (Issue `#43`), đặt `is_active = false` thay vì xóa dòng để nhả ghế mà vẫn giữ nguyên lịch sử vé.
- **Trạng thái chuẩn & liên kết SOA:**
  - `bookings.status`: `pending_payment` | `confirmed` | `cancelled` | `expired`.
  - `payment_transactions.status`: `pending` | `succeeded` | `failed` | `refunded`.
  - Liên kết giữa `cinema_core` và `cinema_payment` dùng chung `booking_code` (không tạo FK xuyên CSDL).

### Tóm tắt 7 bảng đặt vé & thanh toán

| CSDL             | Bảng                       | Khóa chính / Khóa ngoại                                                                                                                                                                         | Ràng buộc UNIQUE & CHECK chính                                                                                                                                                                                                                                      | Chỉ mục (Indexes)                                                                                                                               |
| ---------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `cinema_core`    | `seat_holds`               | `pk_seat_holds (id)` · `fk_seat_holds_showtime_id (CASCADE)` · `fk_seat_holds_seat_id (CASCADE)` · `fk_seat_holds_user_id (SET NULL)`                                                           | `uq_seat_holds_showtime_seat (showtime_id, seat_id)`, `ck_seat_holds_hold_token`                                                                                                                                                                                    | `idx_seat_holds_showtime_expires (showtime_id, expires_at)`, `idx_seat_holds_expires_at`, `idx_seat_holds_hold_token`, `idx_seat_holds_user_id` |
| `cinema_core`    | `bookings`                 | `pk_bookings (id)` · `fk_bookings_showtime_id (RESTRICT)` · `fk_bookings_user_id (SET NULL)` · `fk_bookings_checked_in_by (SET NULL)`                                                           | `uq_bookings_booking_code`, `uq_bookings_id_showtime (id, showtime_id)`, `ck_bookings_booking_code_format`, `ck_bookings_status`, `ck_bookings_total_amount_vnd (>= 0)`                                                                                             | `idx_bookings_user_id`, `idx_bookings_showtime_status (showtime_id, status)`, `idx_bookings_status`                                             |
| `cinema_core`    | `booking_seats`            | `pk_booking_seats (id)` · `fk_booking_seats_showtime_id (RESTRICT)` · `fk_booking_seats_booking_showtime (booking_id, showtime_id -> bookings CASCADE)` · `fk_booking_seats_seat_id (RESTRICT)` | Partial `uq_booking_seats_active_showtime_seat (showtime_id, seat_id) WHERE is_active = true`, `uq_booking_seats_booking_seat`, `ck_booking_seats_price_vnd (>= 0)`                                                                                                 | `idx_booking_seats_booking_id`, `idx_booking_seats_showtime_id`                                                                                 |
| `cinema_core`    | `booking_concessions`      | `pk_booking_concessions (id)` · `fk_booking_concessions_booking_id (CASCADE)` · `fk_booking_concessions_concession_id (RESTRICT)`                                                               | `uq_booking_concessions_booking_item (booking_id, concession_id)`, `ck_booking_concessions_quantity (> 0)`, `ck_booking_concessions_unit_price_vnd (>= 0)`                                                                                                          | `idx_booking_concessions_booking_id`                                                                                                            |
| `cinema_core`    | `processed_webhook_events` | `pk_processed_webhook_events (event_id)`                                                                                                                                                        | `ck_processed_webhook_events_event_id`                                                                                                                                                                                                                              | Primary key index trên `event_id`                                                                                                               |
| `cinema_payment` | `payment_transactions`     | `pk_payment_transactions (id)`                                                                                                                                                                  | `uq_payment_transactions_provider_ref`, Partial `uq_payment_transactions_succeeded_booking (booking_code) WHERE status = 'succeeded'`, `ck_payment_transactions_booking_code_format`, `ck_payment_transactions_amount_vnd (>= 0)`, `ck_payment_transactions_status` | `idx_payment_transactions_booking_code`, `idx_payment_transactions_status_created (status, created_at)`                                         |
| `cinema_payment` | `webhook_deliveries`       | `pk_webhook_deliveries (id)` · `fk_webhook_deliveries_transaction_id (CASCADE)`                                                                                                                 | `uq_webhook_deliveries_event_id`, `ck_webhook_deliveries_event_id`, `ck_webhook_deliveries_attempts (>= 0)`, `ck_webhook_deliveries_http_status (100..599)`                                                                                                         | `idx_webhook_deliveries_transaction_id`                                                                                                         |

## 5. Dữ liệu mẫu đề xuất (Seeds)

Các con số dưới đây là dữ liệu mẫu đề xuất phục vụ demo đủ 5 luồng nghiệp vụ (không phải giới hạn cứng của schema):

- `02_cinemas_auditoriums_seats.js`: 3 cụm rạp (TP.HCM & Hà Nội, gồm `CinemaVN Nguyễn Văn Cừ` gắn `cinema_id` cho `manager.nvc@cinemavn.demo` và `staff.nvc@cinemavn.demo` khi `cinema_id IS NULL`), 7 phòng chiếu (`2D`, `3D`, `IMAX`, cả phòng cột chẵn và cột lẻ) kèm sơ đồ ghế đầy đủ (`standard`, `vip`, `couple`).
- `03_genres_movies.js`: 8 thể loại, 8 phim (`now_showing`, `coming_soon`, `ended`) và liên kết `movie_genres`.
- `04_pricing_and_concessions.js`: 72 quy tắc giá phủ kín 24 giờ (`[00:00:00, 24:00:00)` theo `Asia/Ho_Chi_Minh`) và 6 combo bắp nước.
