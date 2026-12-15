-- Chạy MỘT LẦN khi volume PostgreSQL còn trống (docker-entrypoint-initdb.d).
-- Ràng buộc SOA: mỗi dịch vụ sở hữu CSDL riêng, không đọc/ghi chéo.
--   cinema_core    → services/api
--   cinema_payment → services/payment
-- Muốn chạy lại từ đầu: docker compose down -v

CREATE DATABASE cinema_core;
CREATE DATABASE cinema_payment;
