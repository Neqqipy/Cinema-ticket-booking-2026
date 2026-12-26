import { expect, test } from '@playwright/test';
import { buildAuthHeaders } from './support/api-helpers.js';
import {
  assertBackendStackHealthy,
  createUniqueId,
  E2E_API_URL,
  E2E_WEB_URL,
  IS_OFFLINE_SMOKE,
} from './support/env.js';
import { extractVerifyEmailToken, waitForMailpitMessage } from './support/mailpit.js';

test.describe('Luồng 2 - Đăng ký SPA, Xác thực Email qua Mailpit, Đăng nhập JWT, Khôi phục phiên F5 và Refresh Rotation', () => {
  test.skip(IS_OFFLINE_SMOKE, 'Cần cụm dịch vụ Backend, Notification và Mailpit đang chạy.');

  test.beforeAll(async ({ request }) => {
    await assertBackendStackHealthy(request);
  });

  test('đăng ký qua /register, chặn đăng nhập khi chưa kích hoạt, xác thực qua /verify-email từ Mailpit, giữ phiên sau F5 và chặn dùng lại Refresh Token', async ({
    page,
    request,
  }) => {
    const uid = createUniqueId('user').toLowerCase();
    const email = `${uid}@example.com`;
    const password = 'CinemaUser@2026';
    const fullName = 'Nguyễn Minh Kiểm Thử';

    // 1. Đăng ký tài khoản mới trực tiếp trên biểu mẫu SPA /register
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Đăng ký tài khoản' })).toBeVisible();

    await page.locator('#register-full-name').fill(fullName);
    await page.locator('#register-email').fill(email);
    await page.locator('#register-phone').fill('0909123456');
    await page.locator('#register-password').fill(password);
    await page.locator('#register-confirm-password').fill(password);

    const registerResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/register') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
    expect((await registerResponsePromise).status()).toBe(201);

    await expect(page.getByRole('heading', { name: 'Kiểm tra email của bạn' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText(email);

    // 2. Đăng nhập trên /login khi chưa xác thực email phải bị chặn 403
    await page.goto('/login');
    await page.locator('#auth-email').fill(email);
    await page.locator('#auth-password').fill(password);

    const prematureLoginPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Đăng nhập ngay' }).click();
    expect((await prematureLoginPromise).status()).toBe(403);
    await expect(page.getByRole('alert')).toContainText('xác thực email');

    // 3. Đọc hộp thư Mailpit để lấy mã xác thực từ liên kết /verify-email?token=...
    const mailMessage = await waitForMailpitMessage(request, { to: email });
    const verifyToken = extractVerifyEmailToken(mailMessage);

    // 4. Mở trang SPA /verify-email?token=... để kích hoạt tài khoản
    await page.goto(`/verify-email?token=${encodeURIComponent(verifyToken)}`);
    await expect(page.getByRole('heading', { name: 'Xác thực email thành công!' })).toBeVisible();

    // Tải lại liên kết cũ phải báo hết hạn / đã dùng (token dùng một lần)
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Link không còn dùng được' })).toBeVisible();

    // 5. Đăng nhập thành công trên /login, mở /account/profile và kiểm chứng F5 khôi phục phiên qua refresh cookie
    await page.locator('main').getByRole('link', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.locator('#auth-email').fill(email);
    await page.locator('#auth-password').fill(password);

    const loginPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Đăng nhập ngay' }).click();
    const loginRes = await loginPromise;
    expect(loginRes.status()).toBe(200);
    await expect(page).toHaveURL(/\/$/);

    const cookiesAfterLogin = await page.context().cookies(`${E2E_API_URL}/auth`);
    const firstRefreshCookie = cookiesAfterLogin.find((item) => item.name === 'refresh_token')?.value;
    expect(firstRefreshCookie, 'Cookie HttpOnly refresh_token phải được thiết lập sau khi đăng nhập').toBeTruthy();

    // Tải cứng trang /account/profile (F5) để kiểm chứng SPA tự gọi POST /auth/refresh khôi phục phiên
    const refreshOnReloadPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/refresh') && res.request().method() === 'POST',
    );
    await page.goto('/account/profile');
    expect((await refreshOnReloadPromise).status()).toBe(200);
    await expect(page.locator('#profile-email')).toHaveValue(email);
    await expect(page.locator('#profile-full-name')).toHaveValue(fullName);

    // 6. Bảo mật 3.1: Origin lạ gọi /auth/refresh phải bị từ chối 403; dùng lại refresh token cũ phải trả về 401
    const untrustedOriginRes = await request.post(`${E2E_API_URL}/auth/refresh`, {
      headers: {
        ...buildAuthHeaders(null),
        origin: 'https://evil.example.com',
        cookie: `refresh_token=${firstRefreshCookie}`,
      },
    });
    expect(untrustedOriginRes.status()).toBe(403);

    const reuseOldRefreshRes = await request.post(`${E2E_API_URL}/auth/refresh`, {
      headers: {
        ...buildAuthHeaders(null),
        origin: E2E_WEB_URL,
        cookie: `refresh_token=${firstRefreshCookie}`,
      },
    });
    expect(reuseOldRefreshRes.status()).toBe(401);
  });
});
