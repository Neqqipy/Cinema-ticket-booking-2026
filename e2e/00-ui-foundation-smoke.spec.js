import { expect, test } from '@playwright/test';
import { navigateSpa, signInToWebApp } from './support/auth.js';
import { IS_OFFLINE_SMOKE } from './support/env.js';

const RESPONSIVE_VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 640, height: 900 },
  { width: 375, height: 812 },
  { width: 320, height: 568 },
];

test.describe('Nền tảng UI, Data Router Guards và Responsive 6 mốc', () => {
  test('chặn truy cập trái phép vào khu vực quản trị và chuyển hướng về /login kèm redirectTo', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/admin/cinemas');
    await expect(page).toHaveURL(/\/login\?redirectTo=%2Fadmin%2Fcinemas$/);
    await expect(page.getByRole('button', { name: 'Đăng nhập ngay' })).toBeVisible();

    await page.goto('/manager/showtimes');
    await expect(page).toHaveURL(/\/login\?redirectTo=%2Fmanager%2Fshowtimes$/);

    // Chặn open-redirect khi query redirectTo chứa domain ngoài
    await page.goto('/login?redirectTo=//evil.example.com');
    await expect(page.getByText(/evil\.example\.com/i)).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('hiển thị trang 403 Forbidden khi vai trò thấp truy cập khu vực Admin hoặc Manager', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Đăng nhập ngay' })).toBeVisible();

    const customerDevButton = page.getByRole('button', { name: 'Khách hàng', exact: true });
    const hasDevLogin = await customerDevButton.isVisible().catch(() => false);

    if (hasDevLogin) {
      await customerDevButton.click();
      await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
    } else if (!IS_OFFLINE_SMOKE) {
      await signInToWebApp(page, 'customer2');
    } else {
      test.skip(true, 'Chế độ offline smoke tắt đăng nhập thử theo vai trò.');
    }

    await navigateSpa(page, '/admin/cinemas');
    await expect(page.getByText('403 · Không có quyền truy cập')).toBeVisible();
    await expect(page.getByText('Bạn không có quyền truy cập khu vực này')).toBeVisible();

    await page.getByRole('link', { name: 'Về trang chủ' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('không phát sinh tràn ngang (overflow-x) trên trang chủ và trang đăng nhập ở đủ 6 mốc responsive', async ({
    page,
  }) => {
    for (const path of ['/', '/login']) {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();

      for (const viewport of RESPONSIVE_VIEWPORTS) {
        await page.setViewportSize(viewport);
        const dimensions = await page.evaluate(() => ({
          scrollWidth: globalThis.document.documentElement.scrollWidth,
          clientWidth: globalThis.document.documentElement.clientWidth,
        }));

        expect(
          dimensions.scrollWidth,
          `Phát sinh overflow-x tại ${path} ở viewport ${viewport.width}x${viewport.height}`,
        ).toBeLessThanOrEqual(dimensions.clientWidth);
      }
    }
  });
});
