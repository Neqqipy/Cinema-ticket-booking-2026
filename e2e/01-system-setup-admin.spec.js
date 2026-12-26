import { expect, test } from '@playwright/test';
import { buildAuthHeaders } from './support/api-helpers.js';
import { navigateSpa, signInToWebApp } from './support/auth.js';
import { assertBackendStackHealthy, createUniqueId, E2E_API_URL, IS_OFFLINE_SMOKE } from './support/env.js';

test.describe('Luồng 1 - Thiết lập hệ thống (Admin: Cụm rạp, Phòng/Sơ đồ ghế, Phim, Bảng giá và Dashboard)', () => {
  test.skip(IS_OFFLINE_SMOKE, 'Cần cụm dịch vụ Backend và PostgreSQL đang chạy.');

  test.beforeAll(async ({ request }) => {
    await assertBackendStackHealthy(request);
  });

  test('Admin cấu hình trọn bộ cụm rạp, phòng chiếu VIP/ghế đôi, phim mới, combo bắp nước và xem Dashboard hệ thống', async ({
    page,
    request,
  }) => {
    const uid = createUniqueId('sys').toLowerCase();
    const cinemaName = `CineVN Kiểm Thử ${uid}`;
    const auditoriumName = `Phòng IMAX ${uid}`;
    const movieTitle = `Bình Minh Đại Dương ${uid}`;
    const comboCode = `COMBO_${uid
      .replace(/[^a-z0-9]/g, '_')
      .toUpperCase()
      .slice(0, 22)}`;
    const comboName = `Combo Bắp Lớn ${uid}`;

    let createdCinemaId = null;
    let createdAuditoriumId = null;
    let createdMovieId = null;
    let createdComboId = null;

    const adminSession = await signInToWebApp(page, 'admin', { redirectTo: '/admin/cinemas' });

    try {
      // 1. Tạo cụm rạp mới và kiểm chứng DataTable đồng bộ query ?q=
      await expect(page.getByRole('heading', { name: 'Cụm rạp & Phòng chiếu' })).toBeVisible();

      await page.getByRole('button', { name: 'Thêm cụm rạp' }).click();
      const cinemaDialog = page.getByRole('dialog');
      await expect(cinemaDialog).toBeVisible();
      await cinemaDialog.getByLabel(/Tên cụm rạp/i).fill(cinemaName);
      await cinemaDialog.getByLabel(/Tỉnh \/ Thành phố/i).fill('TP. Hồ Chí Minh');
      await cinemaDialog.getByLabel(/Địa chỉ chi tiết/i).fill(`268 Lý Thường Kiệt, Quận 10 (${uid})`);

      const createCinemaPromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/cinemas') && res.request().method() === 'POST',
      );
      await cinemaDialog.getByRole('button', { name: 'Tạo cụm rạp' }).click();
      const createCinemaRes = await createCinemaPromise;
      expect(createCinemaRes.status()).toBe(201);
      createdCinemaId = (await createCinemaRes.json())?.data?.id ?? null;

      await page.getByRole('searchbox').fill(uid);
      await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(uid)}`));
      await expect(page.getByRole('cell', { name: new RegExp(cinemaName) }).first()).toBeVisible();

      // 2. Tạo phòng chiếu IMAX kèm hàng ghế VIP và ghế đôi
      await page.getByRole('button', { name: 'Thêm phòng chiếu' }).click();
      const auditoriumDialog = page.getByRole('dialog');
      await expect(auditoriumDialog).toBeVisible();
      await auditoriumDialog.getByLabel(/Tên phòng chiếu/i).fill(auditoriumName);
      await auditoriumDialog.getByLabel(/Định dạng chiếu/i).selectOption('IMAX');
      await auditoriumDialog.getByLabel(/Số hàng/i).fill('5');
      await auditoriumDialog.getByLabel(/Số cột mỗi hàng/i).fill('6');
      await auditoriumDialog.getByLabel(/Hàng ghế VIP/i).fill('C');
      await auditoriumDialog.getByLabel(/Hàng ghế đôi/i).fill('E');

      const createAuditoriumPromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/auditoriums') && res.request().method() === 'POST',
      );
      await auditoriumDialog.getByRole('button', { name: 'Tạo phòng chiếu' }).click();
      const createAuditoriumRes = await createAuditoriumPromise;
      expect(createAuditoriumRes.status()).toBe(201);
      createdAuditoriumId = (await createAuditoriumRes.json())?.data?.id ?? null;

      await expect(page.getByText(auditoriumName).first()).toBeVisible();

      // 3. Thêm phim mới trên /admin/movies
      await navigateSpa(page, '/admin/movies');
      await expect(page.getByRole('heading', { name: 'Quản lý Phim & Thể loại' })).toBeVisible();

      await page.getByRole('button', { name: 'Thêm phim mới' }).click();
      const movieDialog = page.getByRole('dialog');
      await expect(movieDialog).toBeVisible();
      await movieDialog.getByLabel(/Tên phim/i).fill(movieTitle);
      await movieDialog.getByLabel(/Thời lượng/i).fill('118');
      await movieDialog.getByLabel(/Nhãn độ tuổi/i).selectOption('T13');
      await movieDialog.getByLabel(/Ngôn ngữ/i).fill('Tiếng Việt');

      const createMoviePromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/movies') && res.request().method() === 'POST',
      );
      await movieDialog.getByRole('button', { name: 'Tạo phim mới' }).click();
      const createMovieRes = await createMoviePromise;
      expect(createMovieRes.status()).toBe(201);
      createdMovieId = (await createMovieRes.json())?.data?.id ?? null;

      await page.getByRole('searchbox').fill(uid);
      await expect(page.getByText(new RegExp(movieTitle, 'i')).first()).toBeVisible();

      // 4. Tạo combo bắp nước trên /admin/pricing
      await navigateSpa(page, '/admin/pricing');
      await expect(page.getByRole('heading', { name: 'Bảng giá vé & Combo bắp nước' })).toBeVisible();

      await page.getByRole('tab', { name: 'Combo bắp nước' }).click();
      await expect(page).toHaveURL(/tab=concessions/);

      await page.getByRole('button', { name: 'Thêm combo mới' }).click();
      const comboDialog = page.getByRole('dialog');
      await expect(comboDialog).toBeVisible();
      await comboDialog.getByLabel(/Mã combo/i).fill(comboCode);
      await comboDialog.getByLabel(/Giá bán/i).fill('95000');
      await comboDialog.getByLabel(/Tên combo/i).fill(comboName);

      const createComboPromise = page.waitForResponse(
        (res) => res.url().includes('/api/v1/concessions') && res.request().method() === 'POST',
      );
      await comboDialog.getByRole('button', { name: 'Tạo combo' }).click();
      const createComboRes = await createComboPromise;
      expect(createComboRes.status()).toBe(201);
      createdComboId = (await createComboRes.json())?.data?.id ?? null;

      await page.getByRole('searchbox').fill(comboCode);
      await expect(page.getByText(comboName).first()).toBeVisible();

      // 5. Kiểm tra Dashboard Thống kê toàn hệ thống của Admin (/admin/dashboard)
      await navigateSpa(page, '/admin/dashboard');
      await expect(page.locator('main').getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('table')).toBeVisible();
    } finally {
      const cleanupHeaders = buildAuthHeaders(adminSession.accessToken);
      if (createdMovieId) {
        await request
          .delete(`${E2E_API_URL}/movies/${encodeURIComponent(createdMovieId)}`, { headers: cleanupHeaders })
          .catch(() => {});
      }
      if (createdComboId) {
        await request
          .delete(`${E2E_API_URL}/concessions/${encodeURIComponent(createdComboId)}`, { headers: cleanupHeaders })
          .catch(() => {});
      }
      if (createdAuditoriumId) {
        await request
          .delete(`${E2E_API_URL}/auditoriums/${encodeURIComponent(createdAuditoriumId)}`, { headers: cleanupHeaders })
          .catch(() => {});
      }
      if (createdCinemaId) {
        await request
          .delete(`${E2E_API_URL}/cinemas/${encodeURIComponent(createdCinemaId)}`, { headers: cleanupHeaders })
          .catch(() => {});
      }
    }
  });
});
