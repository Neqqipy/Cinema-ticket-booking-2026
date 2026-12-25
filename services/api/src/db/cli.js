/**
 * Lệnh quản lý CSDL `cinema_core` (chỉ cần biến `CORE_DATABASE_URL`):
 *   node src/db/cli.js migrate    chạy mọi migration chưa áp dụng
 *   node src/db/cli.js rollback   hoàn tác nhóm migration gần nhất
 *   node src/db/cli.js seed       nạp dữ liệu mẫu (idempotent, chạy lại không tạo trùng)
 */
import { z } from 'zod';
import { EnvValidationError, envFields, parseEnv } from '@cinema/shared-schemas/env';
import { createDb } from './knex.js';

const COMMANDS = {
  async migrate(db) {
    const [batch, files] = await db.migrate.latest();
    console.log(
      files.length ? `[db] Đã chạy ${files.length} migration (batch ${batch})` : '[db] CSDL đã ở bản mới nhất',
    );
    files.forEach((file) => console.log(`  - ${file}`));
  },
  async rollback(db) {
    const [batch, files] = await db.migrate.rollback();
    console.log(files.length ? `[db] Đã hoàn tác batch ${batch}` : '[db] Không còn migration để hoàn tác');
    files.forEach((file) => console.log(`  - ${file}`));
  },
  async seed(db) {
    const [files] = await db.seed.run();
    console.log(`[db] Đã chạy ${files.length} seed`);
  },
};

const command = process.argv[2];
if (!COMMANDS[command]) {
  console.error(`Lệnh không hợp lệ: ${command ?? '(trống)'}. Dùng một trong: ${Object.keys(COMMANDS).join(', ')}`);
  process.exit(1);
}

let env;
try {
  env = parseEnv('api:db', z.object({ CORE_DATABASE_URL: envFields.databaseUrl(), DB_SSL: envFields.dbSsl() }));
} catch (err) {
  if (err instanceof EnvValidationError) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}

// Tắt statement_timeout (0) cho tiến trình CLI migrate/seed để tránh ngắt giữa chừng khi tạo chỉ mục lớn
const db = createDb(env.CORE_DATABASE_URL, { pool: { max: 1 }, statementTimeoutMs: 0, ssl: env.DB_SSL });
try {
  await COMMANDS[command](db);
} catch (err) {
  console.error(`[db] ${command} thất bại: ${err.message}`);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
