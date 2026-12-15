# Ứng dụng: `apps/web` (React 19 SPA)

> Khung workspace được tạo ở Task #1. Bộ khung Vite + React 19 + Tailwind CSS 4 + `shadcn/ui` sẽ được dựng ở **Task #5** (TV4), định tuyến Data Router ở **Task #7**.

## 1. Chức năng chính

- Giao diện cho 5 vai trò: khách vãng lai, khách hàng, nhân viên rạp, quản lý rạp, quản trị viên.
- Chỉ gọi REST API JSON của các dịch vụ; không truy cập CSDL trực tiếp.

## 2. Lưu ý bảo mật

- Biến `VITE_*` được nhúng vào bundle phía client — **tuyệt đối không đặt bí mật** vào các biến này.
