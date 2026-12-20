/**
 * Tuần tự hóa thực thi các file test trong `@cinema/api` để các file kiểm thử tích hợp
 * dùng chung `TEST_CORE_DATABASE_URL` (`auth.integration.test.js`, `core-db.integration.test.js`)
 * không chạy `migrate.rollback` / `migrate.latest` đè lên nhau trên CI.
 */
export default {
  test: {
    fileParallelism: false,
  },
};
