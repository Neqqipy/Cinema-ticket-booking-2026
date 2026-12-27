export default {
  test: {
    coverage: {
      include: ['src/**/*.js'],
      reporter: ['text-summary', 'html', 'json-summary'],
    },
  },
};
