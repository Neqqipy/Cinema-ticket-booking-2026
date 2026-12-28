/**
 * Tuần tự hóa thực thi các file test trong `@cinema/api` để các file kiểm thử tích hợp
 * dùng chung `TEST_CORE_DATABASE_URL` (`auth.integration.test.js`, `core-db.integration.test.js`)
 * không chạy `migrate.rollback` / `migrate.latest` đè lên nhau trên CI.
 */
export default {
  test: {
    fileParallelism: false,
    coverage: {
      include: ['src/**/*.js'],
      // Migration và seed chạy một lần khi dựng CSDL, không tính vào độ bao phủ mã nghiệp vụ
      exclude: ['src/db/migrations/**', 'src/db/seeds/**'],
      // Ngưỡng tối thiểu của đồ án; tụt dưới mức này thì `npm run test:coverage` báo lỗi
      thresholds: { lines: 60, statements: 60, functions: 60, branches: 60 },
      reporter: ['text-summary', 'html', 'json-summary'],
    },
  },
};
