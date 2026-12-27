import { expect, test } from '@playwright/test';
import { provisionIsolatedShowtime } from './support/api-helpers.js';
import { completeMockPaymentFromResultCard, navigateSpa, signInToWebApp } from './support/auth.js';
import { assertBackendStackHealthy, DEMO_ACCOUNTS, IS_OFFLINE_SMOKE } from './support/env.js';
import { waitForMailpitMessage } from './support/mailpit.js';

test.describe('Luồng 3 - Khách hàng đăng nhập đặt vé trọn quy trình (BR-01, Giữ ghế đồng bộ, Combo, Thanh toán, QR & Lịch sử)', () => {
  test.skip(IS_OFFLINE_SMOKE, 'Cần cụm dịch vụ Backend, Payment, Notification và PostgreSQL đang chạy.');

  test.beforeAll(async ({ request }) => {
    await assertBackendStackHealthy(request);
  });

  test('khách hàng kiểm tra BR-01, giữ ghế đồng bộ 2 tab, chọn combo, thanh toán giả lập, nhận email QR và xem tại /account/bookings', async ({
    browser,
    page,
    request,
  }) => {
    const isolated = await provisionIsolatedShowtime(request, { format: '2D', status: 'on_sale', hoursFromNow: 30 });
    let peerContext = null;

    try {
      const movieDetailPath = `/movies/${encodeURIComponent(isolated.movie.slug)}`;
      await signInToWebApp(page, 'customer', { redirectTo: movieDetailPath });

      // 1. Kiểm tra trang chi tiết phim cô lập vừa tạo
      await expect(page.getByRole('heading', { name: isolated.movie.title })).toBeVisible();

      // 2. Mở sơ đồ ghế suất chiếu cô lập qua SPA
      const seatPagePath = `/showtimes/${encodeURIComponent(isolated.showtime.id)}/seats`;
      await navigateSpa(page, seatPagePath);
      await expect(page.getByRole('heading', { name: 'Sơ đồ ghế suất chiếu' })).toBeVisible();
      await expect(page.getByRole('grid', { name: 'Sơ đồ ghế phòng chiếu' })).toBeVisible();

      const seatA1 = page.locator('button[data-seat-code="A1"]');
      const seatA2 = page.locator('button[data-seat-code="A2"]');
      const holdButton = page.getByRole('button', { name: 'Giữ ghế đã chọn' });

      await expect(seatA1).toBeVisible();

      // 3. Vi phạm BR-01: chọn A2 làm A1 bị kẹp lẻ 1 ghế ở bìa trái -> hiện cảnh báo và khóa nút giữ ghế
      await seatA2.click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(holdButton).toBeDisabled();

      // 4. Chọn thêm A1 để liền khối A1 + A2 -> giữ ghế thành công
      await seatA1.click();
      await expect(holdButton).toBeEnabled();

      const holdPromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/holds') && res.request().method() === 'POST',
      );
      await holdButton.click();
      expect((await holdPromise).status()).toBe(201);

      const statusBanner = page.getByRole('status');
      await expect(statusBanner).toContainText('Đã giữ thành công');
      await expect(statusBanner).toContainText('A1');
      await expect(statusBanner).toContainText('A2');
      await expect(page.getByText(/Giữ ghế còn \d{2}:\d{2}/)).toBeVisible();

      // 5. Phiên trình duyệt thứ 2 độc lập phải thấy A1, A2 ở trạng thái "held"
      peerContext = await browser.newContext();
      const peerPage = await peerContext.newPage();
      await peerPage.goto(seatPagePath);
      await expect(peerPage.locator('button[data-seat-code="A1"]')).toHaveAttribute('data-seat-state', 'held');
      await expect(peerPage.locator('button[data-seat-code="A2"]')).toHaveAttribute('data-seat-state', 'held');
      await expect(peerPage.locator('button[data-seat-code="A3"]')).toHaveAttribute('data-seat-state', 'standard');

      // 6. Chuyển sang bước Chọn bắp nước & Thanh toán (/checkout)
      await page.getByRole('link', { name: /Tiếp tục chọn bắp nước & thanh toán/i }).click();
      await expect(page).toHaveURL(new RegExp(`/showtimes/${isolated.showtime.id}/checkout$`));
      await expect(page.getByRole('heading', { name: 'Xác nhận đặt vé' })).toBeVisible();

      // Tự điền sẵn email từ tài khoản khách hàng đang đăng nhập
      await expect(page.locator('#checkout-customer-email')).toHaveValue(DEMO_ACCOUNTS.customer.email);

      // Tăng số lượng 1 combo bắp nước đầu tiên nếu danh mục combo đang mở bán
      const firstIncreaseComboBtn = page.getByRole('button', { name: /^Tăng số lượng / }).first();
      await expect(firstIncreaseComboBtn).toBeVisible();
      await firstIncreaseComboBtn.click();

      // 7. Xác nhận đặt vé -> tạo đơn -> mở cổng thanh toán giả lập và xác nhận thanh toán thành công
      await page.getByRole('button', { name: 'Xác nhận đặt vé' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();

      const createBookingPromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/bookings') && res.request().method() === 'POST',
      );
      await page.getByRole('dialog').getByRole('button', { name: 'Đồng ý thanh toán' }).click();
      expect((await createBookingPromise).status()).toBe(201);

      const bookingCodeEl = page.getByTestId('booking-code');
      await expect(bookingCodeEl).toBeVisible();
      const bookingCode = (await bookingCodeEl.textContent())?.trim() ?? '';
      expect(bookingCode).toMatch(/^CVN-/);

      await completeMockPaymentFromResultCard(page);

      // 8. Email vé điện tử kèm mã QR phải được Notification Service gửi tới Mailpit
      await waitForMailpitMessage(request, {
        to: DEMO_ACCOUNTS.customer.email,
        bodyIncludes: bookingCode,
      });

      // 9. Mở trang Lịch sử đặt vé (/account/bookings) và xem mã QR vé vừa mua
      await navigateSpa(page, '/account/bookings');
      await expect(page.getByRole('heading', { name: 'Vé của tôi' })).toBeVisible();
      await expect(page.getByText(`#${bookingCode}`)).toBeVisible();

      await page.getByRole('button', { name: `Xem mã QR vé ${bookingCode}` }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByRole('dialog')).toContainText(bookingCode);
    } finally {
      if (peerContext) {
        await peerContext.close().catch(() => {});
      }
      await isolated.cleanup();
    }
  });
});
