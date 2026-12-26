# Package: `@cinema/observability`

## 1. Chức năng chính

- `createLogger`: logger `pino` ghi JSON một dòng ra stdout, mỗi dòng có `level`, `time` (ISO 8601), `service` và tự che dữ liệu nhạy cảm.
- `requestLogger`: middleware `pino-http` cho Express. Middleware gắn hoặc dùng lại `x-request-id`, trả mã đó trong header phản hồi và ghi 1 dòng log khi request kết thúc (bỏ qua `/health`).
- `fetchWithRequestId` / `createHttpClient`: hàm có cùng chữ ký `fetch`, tự truyền tiếp `x-request-id` khi gọi sang dịch vụ khác.
- `getRequestId`, `getLogger`: đọc mã truy vết và logger của request hiện tại ở bất kỳ đâu (dùng `AsyncLocalStorage`).

## 2. Cách dùng

```js
// src/app.js
import { createLogger, requestLogger } from '@cinema/observability';

export function createApp({ logger = createLogger({ service: 'api' }) } = {}) {
  const app = express();
  app.use(requestLogger({ logger })); // đặt trước mọi route
  // ...
}

// Trong handler: req.log đã gắn sẵn requestId
req.log.info({ bookingId }, 'giữ ghế thành công');

// Ở tầng service không có req
import { fetchWithRequestId, getLogger } from '@cinema/observability';
getLogger(baseLogger).warn('hết ghế');
await fetchWithRequestId(`${PAYMENT_URL}/internal/payments`, { method: 'POST', body });
```

Dòng log mẫu (định dạng nhiều dòng cho dễ đọc; thực tế mỗi log là 1 dòng):

```json
{
  "level": "info",
  "time": "2026-12-17T08:00:00.000Z",
  "service": "api",
  "requestId": "5f0c…",
  "req": { "method": "GET", "url": "/api/v1/movies?page=1", "headers": { "authorization": "[REDACTED]" } },
  "res": { "statusCode": 200 },
  "responseTime": 12,
  "msg": "request completed"
}
```

## 3. Quy tắc mã truy vết `x-request-id`

- Nhận mã từ client/dịch vụ khác nếu chỉ gồm `A-Z a-z 0-9 . _ : -` và dài tối đa 128 ký tự; ngược lại sinh UUID v4 mới. Nhờ vậy không ai chèn được xuống dòng hay chuỗi giả vào log.
- Mã luôn được trả về trong header phản hồi `x-request-id`. Khi báo lỗi (issue `bug`), hãy ghi kèm mã này để tra log.
- Khi gọi dịch vụ khác, **luôn dùng `fetchWithRequestId`** thay cho `fetch` để log các dịch vụ có chung `requestId`.

## 4. Che dữ liệu nhạy cảm (redact)

- Các trường `authorization`, `cookie`, `set-cookie`, `password`, `token`, `accessToken`, `refreshToken`, `x-api-key`, `x-hold-token`, `holdToken` (kể cả dạng viết hoa như `Authorization`, `X-Api-Key`) được thay bằng `[REDACTED]` ở gốc object log và ở 1-3 cấp lồng nhau, ví dụ `req.headers.authorization`, `body.password`, `err.config.headers.authorization`.
- Tham số query nhạy cảm trong `url` cũng bị che, ví dụ `/verify?token=abc` thành `/verify?token=[REDACTED]`; mã phiên giữ ghế trong đường dẫn `/holds/<token>` cũng vậy.
- Từ cấp lồng thứ 4 trở đi **không** được che. Không log nguyên object lớn (request body, response của dịch vụ khác); hãy chọn trường cần thiết.

## 5. Mức log

- Biến `LOG_LEVEL` (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`), mặc định `info`. Khi chạy Vitest (`NODE_ENV=test`), logger mặc định im lặng.
- Request kết thúc với mã 4xx ghi mức `warn`, 5xx hoặc lỗi ghi mức `error`.
- Muốn đọc log dễ hơn khi dev: `npm --workspace=@cinema/api run dev | npx pino-pretty`.

## 6. Cách chạy kiểm thử

- `npm --workspace=@cinema/observability run test`
- `test/cross-service.test.js` mô phỏng Core API gọi sang Notification, rồi kiểm tra log hai bên có chung `requestId` và không lộ token/mật khẩu.
