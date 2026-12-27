/**
 * Tuần tự hóa thực thi các file test trong `@cinema/payment` để các bài kiểm thử tích hợp
 * dùng chung `TEST_PAYMENT_DATABASE_URL` không chạy `migrate.rollback` / `migrate.latest` đè nhau.
 */
export default {
  test: {
    fileParallelism: false,
    coverage: {
      include: ['src/**/*.js'],
      exclude: ['src/db/migrations/**'],
      reporter: ['text-summary', 'html', 'json-summary'],
    },
  },
};
