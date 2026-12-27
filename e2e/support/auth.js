import { expect } from '@playwright/test';
import { cacheApiSession } from './api-helpers.js';
import { DEMO_ACCOUNTS } from './env.js';

/**
 * Đăng nhập thật qua biểu mẫu `/login` của SPA (đã kết nối `/api/v1/auth/login` + cookie HttpOnly `refresh_token`),
 * đồng thời giữ lại `accessToken` và `user` từ chính phản hồi đăng nhập để tái sử dụng cho bước dọn dữ liệu.
 */
export async function signInToWebApp(page, accountKeyOrCredentials, { redirectTo } = {}) {
  const account =
    typeof accountKeyOrCredentials === 'string' ? DEMO_ACCOUNTS[accountKeyOrCredentials] : accountKeyOrCredentials;
  expect(account?.email, `Tài khoản đăng nhập E2E không hợp lệ: ${accountKeyOrCredentials}`).toBeTruthy();

  const loginUrl = redirectTo ? `/login?redirectTo=${encodeURIComponent(redirectTo)}` : '/login';
  await page.goto(loginUrl);

  await page.locator('#auth-email').fill(account.email);
  await page.locator('#auth-password').fill(account.password);

  const loginResponsePromise = page.waitForResponse(
    (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Đăng nhập ngay' }).click();

  const loginResponse = await loginResponsePromise;
  expect(loginResponse.status(), `Đăng nhập UI thất bại cho ${account.email} (HTTP ${loginResponse.status()})`).toBe(
    200,
  );

  const body = await loginResponse.json();
  const session = {
    accessToken: body?.data?.accessToken,
    user: body?.data?.user,
  };
  cacheApiSession(account.email, session);

  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  return session;
}

/**
 * Mở liên kết cổng thanh toán giả lập từ `BookingResultCard`, xác nhận thanh toán thành công
 * để Payment Service gửi webhook ký HMAC-SHA256 về Core API, sau đó đóng tab thanh toán.
 */
export async function completeMockPaymentFromResultCard(page) {
  const paymentLink = page.getByRole('link', { name: /Mở cổng thanh toán ngay/i });
  await expect(paymentLink).toBeVisible();

  const popupPromise = page.context().waitForEvent('page');
  await paymentLink.click();
  const paymentPage = await popupPromise;

  try {
    await paymentPage.waitForLoadState('domcontentloaded');
    await expect(paymentPage.getByRole('heading', { name: 'Cổng thanh toán giả lập CinemaVN' })).toBeVisible();

    const confirmPromise = paymentPage.waitForResponse(
      (res) => res.url().includes('/confirm') && res.request().method() === 'POST',
    );
    await paymentPage.locator('#btn-success').click();
    const confirmRes = await confirmPromise;
    expect(confirmRes.status(), 'Xác nhận thanh toán trên cổng thanh toán giả lập thất bại').toBe(200);

    await expect(paymentPage.locator('#status-text')).toHaveText('Thanh toán thành công');
  } finally {
    await paymentPage.close().catch(() => {});
  }
}

/**
 * Điều hướng phía client trên React Router Data Router mà không reload toàn trang,
 * giúp giữ nguyên phiên `authStore` chỉ lưu trong RAM (mục 3.1 không lưu token vào localStorage).
 */
export async function navigateSpa(page, targetPath) {
  await page.evaluate((nextPath) => {
    globalThis.history.pushState({}, '', nextPath);
    globalThis.dispatchEvent(new globalThis.PopStateEvent('popstate'));
  }, targetPath);
}
