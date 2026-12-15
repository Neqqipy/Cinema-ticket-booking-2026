<!-- Tiêu đề PR theo chuẩn commit: <loại>(<phạm-vi>): <mô tả tiếng Việt có dấu> (#<số_issue>) -->

## Liên kết Issue & Task

- Closes #<số_issue>
- Task trong Project Contribution Report: `Task #<No>` (`TV<1|2|3|4>`)
- Người review được chỉ định: `@<github-username-reviewer>`

## Tóm tắt thay đổi

- <Thay đổi chính 1>
- <Thay đổi chính 2>

## Hướng dẫn kiểm tra nhanh (How to Verify)

1. <Bước chạy lệnh hoặc thao tác trên UI / Swagger>
2. <Kết quả mong đợi>

## Ảnh chụp màn hình (bắt buộc nếu có thay đổi giao diện)

- Desktop (`1280px`): <dán ảnh>
- Mobile (`360px`): <dán ảnh>

## Checklist tự kiểm trước khi xin Review

- [ ] Nhánh đặt đúng chuẩn `<loại>/tv<1-4>-task<số>-<mô-tả>`, mỗi PR chỉ giải quyết 1 Task
- [ ] Các task tiền đề (`Chờ Task #`) đã được merge vào `main`
- [ ] CI & Bot xanh toàn bộ (`lint`, `npm audit`, `Vitest` / `Supertest` / `RTL`)
- [ ] Mọi dữ liệu đầu vào ở server đều được kiểm chứng bằng `zod 4`
- [ ] Nếu thêm/sửa API: đặc tả **OpenAPI 3.1** (`zod-to-openapi`) đã cập nhật khớp mã nguồn
- [ ] Nếu thêm/sửa bảng CSDL: đã có file Knex migration và seed tương ứng
- [ ] Nếu thêm/sửa biến môi trường: đã cập nhật schema `src/config/env.js` và `.env.example`
- [ ] Đảm bảo bảo mật mục 3.1: không lộ `password_hash`/`token_hash`, có `authorize` & `scopeToCinema` (nếu là API bảo vệ), không commit `.env` hay khóa bí mật
- [ ] Nếu có giao diện: tiếng Việt có dấu, định dạng qua `Intl` (`Asia/Ho_Chi_Minh`, `VND`), biểu mẫu có `label` và thông báo lỗi rõ ràng
