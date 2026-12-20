# Hướng dẫn đóng góp (CONTRIBUTING)

Tài liệu này là quy ước bắt buộc cho cả 4 thành viên. Mục tiêu: mọi thay đổi đều có Issue → nhánh riêng → Pull Request → review chéo → CI xanh → merge, để lịch sử GitHub đủ minh chứng cho _Project Contribution Report_ và video cá nhân.

## 1. Chuẩn bị môi trường

- Node.js **≥ 22.13** (khuyến nghị bản LTS 22, xem `.nvmrc`) và npm 10+.
- Kiểm tra Git đúng tài khoản GitHub cá nhân (commit sai email sẽ không được tính vào biểu đồ Contributors):

  ```bash
  git config user.name   # tên hiển thị của bạn
  git config user.email  # email gắn với tài khoản GitHub (hoặc <id>+<username>@users.noreply.github.com)
  ```

- Cài đặt và kiểm tra nhanh:

  ```bash
  npm ci
  cp .env.example .env   # rồi thay các giá trị change_me_*
  npm run lint && npm run format:check && npm test
  ```

## 2. Quy trình làm một Task

1. Nhận Issue `#<No>` của mình trên GitHub (số Issue trùng số Task trong sheet `Tasks`). Kiểm tra cột **Chờ Task #**: task tiền đề phải được merge trước.
2. Cập nhật `main` và tạo nhánh mới:

   ```bash
   git switch main && git pull
   git switch -c feature/tv1-task14-jwt-refresh-rotation
   ```

3. Commit nhỏ, đều đặn theo từng bước (migration → service/API → test → UI). Mỗi commit tối đa khoảng **400–500 dòng thay đổi** (trừ `package-lock.json`, seed).
4. Trước khi đẩy code, chạy lại `npm run lint && npm run format:check && npm test`.
5. Đẩy nhánh và mở Pull Request theo template, ghi `Closes #<số_issue>`. Bot tự gán người review theo cặp và đăng kết quả CI lên PR.
6. Khi CI xanh: nhắn nhóm Zalo, @tag người review kèm **Task #No + link PR + hạn review**.
7. Merge khi đủ điều kiện ở mục 5, sau đó xóa nhánh.

## 3. Quy ước đặt tên nhánh

Tiếng Anh không dấu, chữ thường, nối bằng `-`:

```text
<loại>/tv<1-4>-task<số>-<mô-tả-ngắn>
```

| Loại       | Trường hợp sử dụng                                    | Ví dụ                                         |
| ---------- | ----------------------------------------------------- | --------------------------------------------- |
| `feature/` | Phát triển chức năng, API hoặc màn hình mới           | `feature/tv1-task14-jwt-refresh-rotation`     |
| `fix/`     | Sửa lỗi logic, giao diện hoặc bảo mật                 | `fix/tv3-task21-seat-hold-race-condition`     |
| `test/`    | Bổ sung Unit test, Supertest, RTL hoặc Playwright E2E | `test/tv4-task46-playwright-booking-flows`    |
| `docs/`    | Cập nhật OpenAPI, README hoặc tài liệu kiến trúc      | `docs/tv2-task04-openapi-redocly-setup`       |
| `chore/`   | Cấu hình Docker, GitHub Actions CI, tối ưu build      | `chore/tv1-task02-docker-compose-healthcheck` |

## 4. Quy ước Commit message (Conventional Commits)

```text
<tiền-tố>(<phạm-vi>): <nội dung bắt đầu bằng động từ, tiếng Việt có dấu> (#<số-issue>)
```

- **Tiền tố:** `feat`, `fix`, `test`, `docs`, `perf`, `refactor`, `chore`.
- **Phạm vi:** `api`, `payment`, `notification`, `web`, `shared`, `docker`, `ci`, `e2e`, `repo` (cấu hình gốc monorepo: ESLint, Prettier, workspaces).
- Tiêu đề Pull Request dùng cùng định dạng.

| Không nên                              | Nên                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `update`, `fix bug`, `wip`, `test`     | `fix(api): chặn manager rạp A truy cập suất chiếu rạp B (#25)`             |
| `full code tuan 1` (1 commit khổng lồ) | Chia 10–12 commit nhỏ theo từng bước migration, model, API, test, UI       |
| `feat: add env` (kèm file `.env` thật) | `chore(repo): bổ sung mẫu biến môi trường .env.example cho 3 dịch vụ (#1)` |

## 5. Review & Merge

- **1 Task = 1 người làm + 1 người review (khác người làm).** Cặp review chéo:
  - **TV1 Ngọc (`@Acrylite`) ↔ TV3 Túc (`@Tac-sudo`)**: Auth, Notification, S2S, Booking, Payment, Security.
  - **TV2 Tiến (`@Tienshatescodesing`) ↔ TV4 Hưng (`@Neqqipy`)**: Catalog/DB, OpenAPI, Showtimes, Check-in, UI/E2E.
  - Người review bận đột xuất → 1 trong 2 bạn còn lại review thay để không tắc chuỗi task.
- **Không push thẳng lên `main`.** Nhánh `main` được bảo vệ, chỉ merge khi:
  1. CI xanh toàn bộ (`Lint`, `npm audit`, `Test`);
  2. Có **≥ 1 Approve** từ người review;
  3. Các task tiền đề ở cột **Chờ Task #** đã merge.
- **Hạn mỗi task (UTC+7):** mở PR trước **18:00**, review xong trước **21:00**, merge trước **23:59** của ngày deadline.
- Quá 6–12 giờ chưa có phản hồi → @tag nhắc lại lần 2 trên nhóm. Bị chặn quá 2–3 giờ → gắn nhãn `blocked` lên Issue và báo nhóm.
- Người review: kiểm tra đúng phạm vi task, chạy thử theo mục _Hướng dẫn kiểm tra nhanh_, không lọt lỗ hổng (IDOR, `scopeToCinema`, SQLi/XSS, secret), có test đi kèm; yêu cầu sửa thì ghi rõ file/dòng và cách khắc phục.

## 6. Ràng buộc kỹ thuật trong mọi PR

- **Ngôn ngữ:** UI và tài liệu tiếng Việt có dấu; mã nguồn, tên bảng/cột, endpoint và trường JSON bằng tiếng Anh.
- **Định dạng:** tiền (`95.000 ₫`), ngày (`20/12/2026`), giờ (`19:30`) dùng chung helper `Intl` múi giờ `Asia/Ho_Chi_Minh`.
- **Ranh giới SOA:** `apps/web` chỉ gọi REST API JSON; mỗi dịch vụ chỉ đọc/ghi CSDL của chính nó; thay đổi API phải cập nhật OpenAPI 3.1.
- **Biến môi trường:** thêm biến mới vào schema `src/config/env.js` của dịch vụ **và** `.env.example`. Dịch vụ phải báo lỗi rõ ràng khi thiếu biến (test `env.test.js` kiểm tra `.env.example` luôn hợp lệ).
- **Migration & Seed (Docker):** dịch vụ có CSDL khai báo script `db:migrate` và `db:seed` trong `package.json` của workspace; container tự chạy 2 script này mỗi lần khởi động, nên seed phải **chạy lại nhiều lần vẫn cho cùng kết quả** (idempotent). Ở `services/api`, thêm file migration ES Module vào `src/db/migrations` (tên `YYYYMMDDHHmmss_<mô_tả>.js`, export `up`/`down`) và seed vào `src/db/seeds`; đặt tên ràng buộc theo Data dictionary (`pk_`, `fk_<bảng>_<cột>`, `uq_`, `idx_`, `ck_`).
- **Bí mật:** tuyệt đối không commit `.env` hay khóa bí mật; không đặt secret vào biến `VITE_*` (bị nhúng vào bundle client).

## 7. Các lệnh hữu ích

| Lệnh                                      | Tác dụng                                     |
| ----------------------------------------- | -------------------------------------------- |
| `npm run lint` / `npm run lint:fix`       | Kiểm tra / tự sửa lỗi ESLint toàn monorepo   |
| `npm run format` / `npm run format:check` | Định dạng / kiểm tra định dạng bằng Prettier |
| `npm test`                                | Chạy test của mọi workspace                  |
| `npm run audit:ci`                        | `npm audit` mức `high` (giống CI)            |
| `npm --workspace=@cinema/api run dev`     | Chạy riêng 1 dịch vụ, đọc `.env` ở gốc repo  |
