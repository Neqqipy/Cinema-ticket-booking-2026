import { expect, test } from '@playwright/test';
import { isoUtcToVnDateTimeLocal } from '../apps/web/src/features/manager-ops/datetime-vn.js';
import {
  buildAuthHeaders,
  createConfirmedBookingViaApi,
  loginViaApi,
  provisionIsolatedShowtime,
} from './support/api-helpers.js';
import { navigateSpa, signInToWebApp } from './support/auth.js';
import { assertBackendStackHealthy, createUniqueId, E2E_API_URL, IS_OFFLINE_SMOKE } from './support/env.js';

test.describe('Luồng 5 - Manager vận hành vòng đời suất chiếu, Báo cáo cụm rạp và Staff soát vé QR', () => {
  test.skip(IS_OFFLINE_SMOKE, 'Cần cụm dịch vụ Backend, Payment và PostgreSQL đang chạy.');

  test.beforeAll(async ({ request }) => {
    await assertBackendStackHealthy(request);
  });

  test('Manager tạo suất chiếu tại cụm rạp phụ trách, điều phối vòng đời draft -> on_sale -> started -> completed và xem báo cáo', async ({
    page,
    request,
  }) => {
    const uid = createUniqueId('ops').toLowerCase();
    const adminSession = await loginViaApi(request, 'admin');
    const adminHeaders = buildAuthHeaders(adminSession.accessToken);

    const managerSession = await signInToWebApp(page, 'manager', { redirectTo: '/manager/showtimes' });
    const managerCinemaId = managerSession.user?.cinemaId;
    expect(managerCinemaId, 'Tài khoản manager.nvc@cinemavn.demo phải được gắn cinemaId trong seed').toBeTruthy();

    // Tạo phòng chiếu + phim riêng trong cụm rạp của Manager để không bao giờ trùng lịch với suất seed
    const auditoriumRes = await request.post(`${E2E_API_URL}/auditoriums`, {
      headers: adminHeaders,
      data: {
        cinemaId: managerCinemaId,
        name: `Phòng Ops ${uid}`,
        format: '2D',
        rowCount: 4,
        colCount: 6,
        isActive: true,
        generateSeats: true,
      },
    });
    expect(auditoriumRes.status()).toBe(201);
    const auditorium = (await auditoriumRes.json()).data;

    const movieRes = await request.post(`${E2E_API_URL}/movies`, {
      headers: adminHeaders,
      data: {
        title: `Đêm Sài Gòn ${uid}`,
        slug: `dem-sai-gon-${uid}`,
        description: 'Phim kiểm thử vòng đời vận hành suất chiếu Manager.',
        durationMinutes: 95,
        ageRating: 'P',
        language: 'Tiếng Việt',
        status: 'now_showing',
        genreIds: [],
      },
    });
    expect(movieRes.status()).toBe(201);
    const movie = (await movieRes.json()).data;

    try {
      // Tải lại để danh sách phòng và phim nhận bản ghi cô lập vừa tạo (phiên tự khôi phục qua refresh cookie)
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Vận hành suất chiếu cụm rạp' })).toBeVisible();

      // 1. Tạo suất chiếu mới (mặc định Nháp / draft)
      await page.getByRole('button', { name: 'Tạo suất chiếu' }).click();
      await page.getByLabel(/Phòng chiếu/i).selectOption(auditorium.id);
      await page.getByLabel(/Phim chiếu/i).selectOption(movie.id);

      // Dùng giờ cố định 08:00 để luôn đứng trước các suất seed (sớm nhất 09:30/10:00) trên trang 1 (5 dòng/trang)
      const futureDate = isoUtcToVnDateTimeLocal(new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)).slice(0, 10);
      const futureStartsAtLocal = `${futureDate}T08:00`;
      await page.getByLabel(/Giờ bắt đầu/i).fill(futureStartsAtLocal);

      const createShowtimePromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/showtimes') && res.request().method() === 'POST',
      );
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Tạo suất chiếu|Lưu/i })
        .click();
      expect((await createShowtimePromise).status()).toBe(201);

      await page.locator('#showtime-filter-from').fill(futureDate);
      await page.locator('#showtime-filter-to').fill(futureDate);
      await page.getByRole('combobox', { name: 'Lọc theo trạng thái' }).selectOption('draft');
      const targetRow = page.locator('tbody tr').filter({ hasText: movie.title }).first();
      await expect(targetRow).toBeVisible();
      await expect(targetRow).toContainText('Nháp');

      // 2. Chuyển trạng thái draft -> on_sale (Mở bán)
      const toOnSalePromise = page.waitForResponse(
        (res) => res.url().includes('/status') && res.request().method() === 'PATCH',
      );
      await targetRow.getByRole('button', { name: 'Mở bán' }).click();
      expect((await toOnSalePromise).status()).toBe(200);

      await page.getByRole('combobox', { name: 'Lọc theo trạng thái' }).selectOption('on_sale');
      const onSaleRow = page.locator('tbody tr').filter({ hasText: movie.title }).first();
      await expect(onSaleRow).toContainText('Đang mở bán');

      // 3. Chuyển trạng thái on_sale -> started (Bắt đầu chiếu, có hộp thoại xác nhận)
      await onSaleRow.getByRole('button', { name: 'Bắt đầu chiếu' }).click();
      const toStartedPromise = page.waitForResponse(
        (res) => res.url().includes('/status') && res.request().method() === 'PATCH',
      );
      await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).click();
      expect((await toStartedPromise).status()).toBe(200);

      await page.getByRole('combobox', { name: 'Lọc theo trạng thái' }).selectOption('started');
      const startedRow = page.locator('tbody tr').filter({ hasText: movie.title }).first();
      await expect(startedRow).toContainText('Đang chiếu');

      // 4. Chuyển trạng thái started -> completed (Hoàn tất)
      const toCompletedPromise = page.waitForResponse(
        (res) => res.url().includes('/status') && res.request().method() === 'PATCH',
      );
      await startedRow.getByRole('button', { name: 'Hoàn tất' }).click();
      expect((await toCompletedPromise).status()).toBe(200);

      await page.getByRole('combobox', { name: 'Lọc theo trạng thái' }).selectOption('completed');
      const completedRow = page.locator('tbody tr').filter({ hasText: movie.title }).first();
      await expect(completedRow).toContainText('Đã kết thúc');

      // 5. Xem Báo cáo thống kê phạm vi cụm rạp (/manager/reports)
      await navigateSpa(page, '/manager/reports');
      await expect(page.locator('main').getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('table')).toBeVisible();
    } finally {
      const delMovie = await request
        .delete(`${E2E_API_URL}/movies/${encodeURIComponent(movie.id)}`, { headers: adminHeaders })
        .catch(() => null);
      if (!delMovie || !delMovie.ok()) {
        await request
          .patch(`${E2E_API_URL}/movies/${encodeURIComponent(movie.id)}`, {
            headers: adminHeaders,
            data: { status: 'ended' },
          })
          .catch(() => {});
      }
      const delAud = await request
        .delete(`${E2E_API_URL}/auditoriums/${encodeURIComponent(auditorium.id)}`, { headers: adminHeaders })
        .catch(() => null);
      if (!delAud || !delAud.ok()) {
        await request
          .patch(`${E2E_API_URL}/auditoriums/${encodeURIComponent(auditorium.id)}`, {
            headers: adminHeaders,
            data: { isActive: false },
          })
          .catch(() => {});
      }
    }
  });

  test('Staff soát vé QR hợp lệ tại /staff/check-in và chặn soát trùng khi quét lại lần 2', async ({
    page,
    request,
  }) => {
    const uid = createUniqueId('chk').toLowerCase();
    const staffSession = await signInToWebApp(page, 'staff', { redirectTo: '/staff/check-in' });
    const staffCinemaId = staffSession.user?.cinemaId;
    expect(staffCinemaId, 'Tài khoản staff.nvc@cinemavn.demo phải được gắn cinemaId trong seed').toBeTruthy();

    const isolated = await provisionIsolatedShowtime(request, {
      cinemaId: staffCinemaId,
      format: '2D',
      status: 'on_sale',
      hoursFromNow: 6,
    });

    try {
      const confirmedBooking = await createConfirmedBookingViaApi(request, {
        showtimeId: isolated.showtime.id,
        seatCodes: ['A1', 'A2'],
        customerName: 'Lê Khán Giả Check-in',
        customerEmail: `${uid}@example.com`,
      });

      await expect(page.getByLabel('Mã đặt chỗ hoặc dữ liệu mã QR')).toBeVisible();

      // 1. Lần soát đầu tiên với mã đặt chỗ hợp lệ -> thành công (success)
      await page.getByLabel('Mã đặt chỗ hoặc dữ liệu mã QR').fill(confirmedBooking.bookingCode);
      const firstCheckInPromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/staff/check-in') && res.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Xác nhận vào rạp' }).click();
      expect((await firstCheckInPromise).status()).toBe(200);

      const feedbackBox = page.locator('[data-slot="check-in-feedback"]');
      await expect(feedbackBox).toBeVisible();
      await expect(feedbackBox).toHaveAttribute('data-feedback-kind', 'success');
      await expect(feedbackBox).toContainText(confirmedBooking.bookingCode);

      // 2. Quét lại đúng mã đặt chỗ đó lần 2 -> cảnh báo vé đã sử dụng (already_used / HTTP 409)
      await page.getByLabel('Mã đặt chỗ hoặc dữ liệu mã QR').fill(confirmedBooking.bookingCode);
      const duplicateCheckInPromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/staff/check-in') && res.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Xác nhận vào rạp' }).click();
      expect((await duplicateCheckInPromise).status()).toBe(409);

      await expect(feedbackBox).toHaveAttribute('data-feedback-kind', 'already_used');
    } finally {
      await isolated.cleanup();
    }
  });
});
