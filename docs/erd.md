# Thiết kế CSDL & Sơ đồ ERD — Cinema Ticket Booking System

Tài liệu này mô tả sơ đồ thực thể quan hệ (ERD) tổng thể theo **Template 7 (Data Dictionary)** của nhóm (PostgreSQL 17, Knex 3 ESM) và từ điển dữ liệu chi tiết cho 8 bảng lõi do **Issue #6 (TV2)** triển khai.

## 1. Phân tách CSDL theo kiến trúc SOA

- **`cinema_core`** (sở hữu bởi `services/api`): 15 bảng.
  - **Đã triển khai ở Issue #8 (TV1):** `users`, `refresh_tokens`, `email_verifications`.
  - **Triển khai ở Issue #6 (TV2):** `cinemas`, `auditoriums`, `seats`, `genres`, `movies`, `movie_genres`, `pricing_rules`, `concessions` + khóa ngoại `fk_users_cinema_id` và hàm trigger `cinema_core_set_updated_at()`.
  - **Tham chiếu cho các Issue tiếp theo:** `showtimes` (Issue #17 — TV4); `seat_holds`, `bookings`, `booking_seats`, `booking_concessions`, `processed_webhook_events` (Issue #11 — TV3).
- **`cinema_payment`** (sở hữu bởi `services/payment`, Issue #11 — TV3): 2 bảng (`payment_transactions`, `webhook_deliveries`), liên kết logic qua `booking_code` (không tạo FK xuyên CSDL).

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
        timestamptz paid_at
        timestamptz refunded_at
    }
    webhook_deliveries {
        uuid id PK
        varchar event_id
        uuid transaction_id FK
        int http_status
        int attempts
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
    showtimes ||--o{ bookings : "showtime_id (#11)"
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

## 4. Dữ liệu mẫu đề xuất (Seeds)

Các con số dưới đây là dữ liệu mẫu đề xuất phục vụ demo đủ 5 luồng nghiệp vụ (không phải giới hạn cứng của schema):

- `02_cinemas_auditoriums_seats.js`: 3 cụm rạp (TP.HCM & Hà Nội, gồm `CinemaVN Nguyễn Văn Cừ` gắn `cinema_id` cho `manager.nvc@cinemavn.demo` và `staff.nvc@cinemavn.demo` khi `cinema_id IS NULL`), 7 phòng chiếu (`2D`, `3D`, `IMAX`, cả phòng cột chẵn và cột lẻ) kèm sơ đồ ghế đầy đủ (`standard`, `vip`, `couple`).
- `03_genres_movies.js`: 8 thể loại, 8 phim (`now_showing`, `coming_soon`, `ended`) và liên kết `movie_genres`.
- `04_pricing_and_concessions.js`: 72 quy tắc giá phủ kín 24 giờ (`[00:00:00, 24:00:00)` theo `Asia/Ho_Chi_Minh`) và 6 combo bắp nước.
