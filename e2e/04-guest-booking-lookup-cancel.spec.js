import { expect, test } from '@playwright/test';
import { provisionIsolatedShowtime } from './support/api-helpers.js';
import { completeMockPaymentFromResultCard } from './support/auth.js';
import { assertBackendStackHealthy, createUniqueId, IS_OFFLINE_SMOKE } from './support/env.js';
import { waitForMailpitMessage } from './support/mailpit.js';

test.describe('Luồng 4 - Khách vãng lai (Guest Checkout) đặt cặp ghế đôi, thanh toán, nhận mail QR và tra cứu ẩn PII', () => {
  test.skip(IS_OFFLINE_SMOKE, 'Cần cụm dịch vụ Backend, Payment, Notification và PostgreSQL đang chạy.');

  test.beforeAll(async ({ request }) => {
    await assertBackendStackHealthy(request);
  });

  test('khách vãng lai chọn cặp ghế đôi (F1 + F2), thanh toán không cần đăng nhập, nhận email QR và tra cứu che PII tại /booking-lookup', async ({
    page,
    request,
  }) => {
    const uid = createUniqueId('guest').toLowerCase();
    const guestName = 'Trần Khách Vãng Lai';
    const guestEmail = `${uid}@example.com`;
    const guestPhone = '0912345678';
    const isolated = await provisionIsolatedShowtime(request, { format: '2D', status: 'on_sale', hoursFromNow: 36 });

    try {
      // 1. Đi từ /login với tư cách khách vãng lai sang trang lịch chiếu công khai
      await page.goto('/login');
      await page.getByRole('link', { name: /Tiếp tục với tư cách khách/i }).click();
      await expect(page).toHaveURL(/\/showtimes$/);
      await expect(page.getByRole('heading', { name: 'Lịch chiếu theo rạp và ngày' })).toBeVisible();

      // 2. Mở sơ đồ ghế suất chiếu cô lập và chọn cặp ghế đôi F1 + F2
      await page.goto(`/showtimes/${encodeURIComponent(isolated.showtime.id)}/seats`);
      await expect(page.getByRole('grid', { name: 'Sơ đồ ghế phòng chiếu' })).toBeVisible();

      const coupleLeft = page.locator('button[data-seat-code="F1"]');
      const coupleRight = page.locator('button[data-seat-code="F2"]');

      await coupleLeft.click();
      await expect(coupleLeft).toHaveAttribute('data-seat-state', 'selected');
      await expect(coupleRight).toHaveAttribute('data-seat-state', 'selected');
      await expect(page.getByText('Ghế đã chọn (2)')).toBeVisible();

      const holdPromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/holds') && res.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Giữ ghế đã chọn' }).click();
      expect((await holdPromise).status()).toBe(201);

      await expect(page.getByRole('status')).toContainText('Đã giữ thành công F1, F2');

      // 3. Tiếp tục tới trang Guest Checkout và nhập thông tin liên hệ
      await page.getByRole('link', { name: /Tiếp tục chọn bắp nước & thanh toán/i }).click();
      await expect(page).toHaveURL(new RegExp(`/showtimes/${isolated.showtime.id}/checkout$`));

      await page.locator('#checkout-customer-name').fill(guestName);
      await page.locator('#checkout-customer-phone').fill(guestPhone);
      await page.locator('#checkout-customer-email').fill(guestEmail);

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

      // 4. Xác nhận thanh toán giả lập và kiểm tra email vé QR trong Mailpit
      await completeMockPaymentFromResultCard(page);

      await waitForMailpitMessage(request, {
        to: guestEmail,
        bodyIncludes: bookingCode,
      });

      // 5. Tra cứu vé tại /booking-lookup: kiểm tra từ chối sai email, sau đó tra cứu đúng kèm che PII và ảnh QR
      await page.goto('/booking-lookup');
      await expect(page.getByRole('heading', { name: 'Tra cứu vé theo mã đặt chỗ' })).toBeVisible();

      await page.locator('#booking-code-input').fill(bookingCode);
      await page.locator('#booking-email-input').fill('wrong-email@example.com');
      await page.getByRole('button', { name: 'Tra cứu vé' }).click();
      await expect(page.getByRole('alert')).toBeVisible();

      await page.locator('#booking-email-input').fill(guestEmail);
      const lookupPromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/bookings/lookup') && res.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Tra cứu vé' }).click();
      expect((await lookupPromise).status()).toBe(200);

      await expect(page.getByTestId('lookup-booking-code')).toHaveText(bookingCode);
      await expect(page.getByTestId('lookup-qr-image')).toBeVisible();

      const maskedEmailText = (await page.getByTestId('lookup-masked-email').textContent())?.trim() ?? '';
      expect(maskedEmailText).toContain('*');
      expect(maskedEmailText).not.toBe(guestEmail);

      const maskedPhoneText = (await page.getByTestId('lookup-masked-phone').textContent())?.trim() ?? '';
      expect(maskedPhoneText).toContain('*');
      expect(maskedPhoneText).not.toBe(guestPhone);
    } finally {
      await isolated.cleanup();
    }
  });
});
