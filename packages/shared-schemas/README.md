# Package: `@cinema/shared-schemas`

## 1. Chức năng chính

- Schema Zod 4 dùng chung giữa FE và BE (`ErrorDetailSchema`, `ErrorResponseSchema`, `HealthResponseSchema`, `PaginationQuerySchema`, `PaginationMetaSchema`, và các schema nghiệp vụ bổ sung ở các task sau) cùng tiện ích mở rộng OpenAPI 3.1 (`OpenAPIRegistry`, `OpenApiGeneratorV31`, `z` đã gắn `extendZodWithOpenApi`).
- Tiện ích kiểm chứng biến môi trường `parseEnv` + bộ trường dựng sẵn `envFields` (`port`, `databaseUrl`, `string`, `nodeEnv`).

## 2. Cách dùng `parseEnv`

```js
import { z } from 'zod';
import { envFields, parseEnv } from '@cinema/shared-schemas/env';

const envSchema = z.object({ NODE_ENV: envFields.nodeEnv(), API_PORT: envFields.port() });
const env = parseEnv('api', envSchema); // ném EnvValidationError liệt kê mọi biến thiếu/sai
```

## 3. Cách chạy kiểm thử

- `npm --workspace=@cinema/shared-schemas run test`
