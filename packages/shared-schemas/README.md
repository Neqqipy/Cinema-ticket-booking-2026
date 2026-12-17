# Package: `@cinema/shared-schemas`

## 1. Chức năng chính

- Schema Zod 4 dùng chung giữa FE và BE (Booking, SeatHold, Payment… bổ sung ở các task sau) và hằng số domain.
- Tiện ích kiểm chứng biến môi trường `parseEnv` + bộ trường dựng sẵn `envFields` (`port`, `databaseUrl`, `string`, `nodeEnv`, `logLevel`).

## 2. Cách dùng `parseEnv`

```js
import { z } from 'zod';
import { envFields, parseEnv } from '@cinema/shared-schemas/env';

const envSchema = z.object({ NODE_ENV: envFields.nodeEnv(), API_PORT: envFields.port() });
const env = parseEnv('api', envSchema); // ném EnvValidationError liệt kê mọi biến thiếu/sai
```

## 3. Cách chạy kiểm thử

- `npm --workspace=@cinema/shared-schemas run test`
