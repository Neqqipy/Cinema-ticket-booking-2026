/**
 * Gộp `coverage/coverage-summary.json` của từng workspace thành một bảng Markdown trong Job Summary của CI.
 * Chạy local (không có GITHUB_STEP_SUMMARY) thì in ra màn hình.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const WORKSPACES = [
  'services/api',
  'services/payment',
  'services/notification',
  'apps/web',
  'packages/shared-schemas',
  'packages/observability',
];

const METRICS = ['lines', 'statements', 'functions', 'branches'];

const rows = WORKSPACES.map((workspace) => {
  const file = `${workspace}/coverage/coverage-summary.json`;
  // Vitest không ghi báo cáo khi có test lỗi
  if (!existsSync(file)) return `| ${workspace} | ${METRICS.map(() => 'không có').join(' | ')} |`;
  const { total } = JSON.parse(readFileSync(file, 'utf8'));
  return `| ${workspace} | ${METRICS.map((metric) => `${total[metric].pct}%`).join(' | ')} |`;
});

const markdown = [
  '### Độ bao phủ mã nguồn (Coverage)',
  '',
  '| Workspace | Lines | Statements | Functions | Branches |',
  '| --- | ---: | ---: | ---: | ---: |',
  ...rows,
  '',
  'Ngưỡng bắt buộc: `services/api` từ 60% ở cả 4 chỉ số. Báo cáo HTML chi tiết nằm trong artifact `coverage-report`.',
  '',
].join('\n');

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
} else {
  console.log(markdown);
}
