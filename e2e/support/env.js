import { expect } from '@playwright/test';

export const E2E_WEB_URL = (process.env.E2E_WEB_URL || 'http://localhost:5173').replace(/\/+$/, '');
export const E2E_API_ORIGIN = (process.env.E2E_API_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '');
export const E2E_API_URL = (process.env.E2E_API_URL || `${E2E_API_ORIGIN}/api/v1`).replace(/\/+$/, '');
export const E2E_PAYMENT_ORIGIN = (process.env.E2E_PAYMENT_ORIGIN || 'http://localhost:3001').replace(/\/+$/, '');
export const E2E_NOTIFICATION_ORIGIN = (process.env.E2E_NOTIFICATION_ORIGIN || 'http://localhost:3002').replace(
  /\/+$/,
  '',
);
export const E2E_MAILPIT_URL = (process.env.E2E_MAILPIT_URL || 'http://localhost:8025').replace(/\/+$/, '');

/**
 * Chế độ chỉ chạy smoke UI phía client khi phát triển cục bộ chưa bật Docker/PostgreSQL.
 * Trên CI hoặc khi chạy `npx playwright test` mặc định trên `docker compose up`, cờ này luôn tắt.
 */
export const IS_OFFLINE_SMOKE = process.env.E2E_OFFLINE_SMOKE === 'true' && !process.env.CI;

export const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD || 'CinemaVN@2026';

export const DEMO_ACCOUNTS = Object.freeze({
  admin: {
    role: 'admin',
    email: 'admin@cinemavn.demo',
    password: DEMO_PASSWORD,
    roleButtonLabel: 'Quản trị viên',
  },
  manager: {
    role: 'manager',
    email: 'manager.nvc@cinemavn.demo',
    password: DEMO_PASSWORD,
    roleButtonLabel: 'Quản lý rạp',
  },
  staff: {
    role: 'staff',
    email: 'staff.nvc@cinemavn.demo',
    password: DEMO_PASSWORD,
    roleButtonLabel: 'Nhân viên rạp',
  },
  customer: {
    role: 'customer',
    email: 'customer01@cinemavn.demo',
    password: DEMO_PASSWORD,
    roleButtonLabel: 'Khách hàng',
  },
  customer2: {
    role: 'customer',
    email: 'customer02@cinemavn.demo',
    password: DEMO_PASSWORD,
    roleButtonLabel: 'Khách hàng',
  },
});

export function createUniqueId(prefix = 'e2e') {
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${timePart}-${randPart}`;
}

/**
 * Kiểm tra nhanh toàn bộ dịch vụ SOA trên Docker Compose đều phản hồi healthy trước khi chạy kịch bản E2E.
 */
export async function assertBackendStackHealthy(request) {
  const endpoints = [
    { name: 'Core API', url: `${E2E_API_ORIGIN}/health` },
    { name: 'Payment Service', url: `${E2E_PAYMENT_ORIGIN}/health` },
    { name: 'Notification Service', url: `${E2E_NOTIFICATION_ORIGIN}/health` },
    { name: 'Mailpit', url: `${E2E_MAILPIT_URL}/api/v1/info` },
  ];

  for (const endpoint of endpoints) {
    const response = await request.get(endpoint.url);
    expect(
      response.ok(),
      `Dịch vụ ${endpoint.name} (${endpoint.url}) chưa sẵn sàng (HTTP ${response.status()}). Hãy đảm bảo docker compose up --wait đã hoàn tất.`,
    ).toBeTruthy();
  }
}
