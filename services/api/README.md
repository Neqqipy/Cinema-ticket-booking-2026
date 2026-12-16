# Dịch vụ: `services/api` (Core API Service)

## 1. Chức năng chính

- Auth, Catalog, Cinemas, Showtimes, Booking, Check-in, Reports, SSR Share.
- Khi khởi động, kiểm chứng biến môi trường bằng Zod (`src/config/env.js`); thiếu/sai biến sẽ in danh sách lỗi và thoát với mã 1.

## 2. Danh sách Endpoint chính

| Phương thức | Đường dẫn   | Quyền truy cập | Mô tả                                                  |
| ----------- | ----------- | -------------- | ------------------------------------------------------ |
| `GET`       | `/health`   | Công khai      | Kiểm tra dịch vụ đang chạy                             |
| `GET`       | `/api-docs` | Công khai      | Giao diện Swagger UI sinh tự động từ Zod (OpenAPI 3.1) |

## 3. Biến môi trường & CSDL

- Biến bắt buộc: `API_PORT`, `CORE_DATABASE_URL`, `CORS_ORIGIN` (xem `.env.example` ở gốc repo); `NODE_ENV` tùy chọn, mặc định `development`.
- CSDL sở hữu: `cinema_core`.

_(Lưu ý SOA: dịch vụ này chỉ đọc và ghi trên CSDL của chính nó, không truy cập trực tiếp bảng của dịch vụ khác.)_

## 4. Chạy & kiểm thử

- Chạy local (đọc `.env` ở gốc repo nếu có): `npm --workspace=@cinema/api run dev` → `http://localhost:3000/health` và `http://localhost:3000/api-docs`
- Chạy kiểm thử: `npm --workspace=@cinema/api run test`
- Kiểm tra đặc tả OpenAPI (Redocly CLI): `npm --workspace=@cinema/api run openapi:lint`
