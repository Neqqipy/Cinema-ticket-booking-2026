# Package: `@cinema/shared-schemas`

## 1. Chức năng chính

- Schema Zod 4 dùng chung giữa FE và BE (`auth`, `catalog`, `cinema`, `auditorium`, `pricing`, `showtimes`, `seat-holds`, `bookings`, `payment`, `check-in`, `analytics`, `notification`, `assistant`) và hằng số domain.
- Schema Auth (`@cinema/shared-schemas/auth`): `registerBodySchema`, `verifyEmailBodySchema`, `USER_ROLES` và quy tắc mật khẩu (tối thiểu 8 ký tự, tối đa 72 byte, có chữ cái và chữ số). Dùng chung cho API và form Đăng ký trên SPA.
- Quy tắc chọn ghế BR-01 (`@cinema/shared-schemas/seat-rules`): hàm thuần khiết `validateSeatSelection` và `expandCoupleSeatSelection` (chặn để trống 1 ghế lẻ giữa hàng/đầu hàng, bắt buộc chọn đủ cặp ghế đôi `couple`, mặc định tối đa `8` ghế/lần đặt). Module thuần JS không phụ thuộc Zod/OpenAPI - trên SPA (`apps/web`) import trực tiếp từ `@cinema/shared-schemas/seat-rules` để giữ bundle nhẹ.
- Tích hợp OpenAPI 3.1 (`@cinema/shared-schemas/openapi`, `@cinema/shared-schemas/common`): mở rộng Zod 4 với `@asteasolutions/zod-to-openapi` và cung cấp các schema dùng chung (`ErrorDetailSchema`, `ErrorResponseSchema`, `HealthResponseSchema`, `PaginationQuerySchema`, `PaginationMetaSchema`).
  - **Lưu ý quan trọng:** Khi định nghĩa schema mới có sử dụng `.openapi(...)` bên trong package này, luôn `import { z } from './openapi.js'` (hoặc `@cinema/shared-schemas/openapi`) thay vì `import { z } from 'zod'` thuần để tránh lỗi thiếu method `.openapi()` khi import qua subpath export.
- Xác thực liên dịch vụ (`@cinema/shared-schemas/s2s`, chỉ dùng ở back-end): `createServiceCredentials` (Core API dựng header), `createServiceAuthenticator` (dịch vụ nhận kiểm chứng), `S2S_AUDIENCES`, `S2S_SCOPES`, `s2sEnvFields`.
- Tiện ích kiểm chứng biến môi trường `parseEnv` + bộ trường dựng sẵn `envFields` (`port`, `databaseUrl`, `url`, `string`, `nodeEnv`, `logLevel`).

## 2. Cách dùng `parseEnv`

```js
import { z } from 'zod';
import { envFields, parseEnv } from '@cinema/shared-schemas/env';

const envSchema = z.object({ NODE_ENV: envFields.nodeEnv(), API_PORT: envFields.port() });
const env = parseEnv('api', envSchema); // ném EnvValidationError liệt kê mọi biến thiếu/sai
```

## 3. Cách chạy kiểm thử

- `npm --workspace=@cinema/shared-schemas run test`
