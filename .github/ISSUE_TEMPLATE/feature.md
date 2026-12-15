---
name: Tính năng / Task kỹ thuật
about: Thực hiện một task trong bảng phân công 48 tasks
title: '[TVx][Task #No] '
labels: ['feature']
---

## Mô tả công việc

- Thuộc Task số: `#<No>` trong sheet `Tasks` (Project Contribution Report)
- Dịch vụ / Ứng dụng liên quan: `<services/api | services/payment | services/notification | apps/web | packages/shared-schemas>`
- Tóm tắt mục tiêu: <2–3 câu mô tả chức năng và lý do cần làm>

## Đầu vào & Ràng buộc kỹ thuật

- Luồng nghiệp vụ liên quan: `<Luồng 1 / 2 / 3 / 4 / 5>`
- Schema Zod / OpenAPI endpoint: `<đường dẫn hoặc tên endpoint>`
- Yêu cầu bảo mật / hiệu năng (nếu có): `<RBAC scopeToCinema / HMAC / Ed25519 / Rate limit / < 200ms>`

## Phân công & Thời hạn

<!-- Bot nhắc việc đọc các dòng dưới đây: giữ nguyên phần in đậm, chỉ thay nội dung sau dấu hai chấm. -->

- **Người phụ trách:** <Tên (TVx) @github-username>
- **Người review 1-1:** <Tên (TVy) @github-username>
- **Chờ Task #:** <#số, #số hoặc —>
- Mở PR: **DD/MM (18:00)**
- Review xong: **DD/MM (21:00)**
- Hoàn tất (Merge): **DD/MM (23:59)**

## Tiêu chí hoàn thành (Definition of Done)

- [ ] Đã kiểm chứng dữ liệu đầu vào bằng `zod` và cập nhật đặc tả OpenAPI 3.1 khớp mã nguồn
- [ ] Có kiểm thử tự động (Vitest / Supertest / RTL) cho cả trường hợp thành công và trường hợp lỗi
- [ ] Pull Request xanh trên GitHub Actions CI, có ≥ 1 Approve và đã merge vào `main`
