import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AdminUserListResponseSchema, CinemaListResponseSchema, ErrorResponseSchema } from '@cinema/shared-schemas';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/http/errors.js';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CINEMA_ID = '11111111-1111-4111-8111-111111111101';

function makeAuthGuard(role) {
  return (req, _res, next) => {
    if (!role) return next(new HttpError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để tiếp tục'));
    req.user = { id: ADMIN_ID, role };
    if (role !== 'admin') return next(new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
    return next();
  };
}

describe('Issue #12 — API CRUD Cụm rạp và Quản lý người dùng (Supertest với auth test double)', () => {
  const sampleCinema = {
    id: CINEMA_ID,
    name: 'CinemaVN Landmark 81',
    slug: 'cinemavn-landmark-81',
    address: '720A Điện Biên Phủ, Bình Thạnh, TP. Hồ Chí Minh',
    city: 'TP. Hồ Chí Minh',
    isActive: true,
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
  };

  const sampleUser = {
    id: USER_ID,
    email: 'customer@cinemavn.vn',
    fullName: 'Nguyễn Văn A',
    phone: '0901234567',
    role: 'customer',
    cinemaId: null,
    emailVerified: true,
    emailVerifiedAt: '2026-12-20T10:00:00.000Z',
    createdAt: '2026-12-20T10:00:00.000Z',
  };

  it('GET /api/v1/cinemas trả danh sách chuẩn hợp đồng OpenAPI', async () => {
    const cinemasService = {
      list: vi.fn().mockResolvedValue({
        data: [sampleCinema],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }),
    };
    const app = createApp({ cinemasService });

    const res = await request(app).get('/api/v1/cinemas?city=Hồ%20Chí%20Minh&page=1&pageSize=20&sort=-createdAt');
    expect(res.status).toBe(200);
    expect(() => CinemaListResponseSchema.parse(res.body)).not.toThrow();
    expect(cinemasService.list).toHaveBeenCalledWith(
      expect.objectContaining({ city: 'Hồ Chí Minh', page: 1, pageSize: 20, sort: '-createdAt' }),
    );
  });

  it("chặn pageSize=500 và sort SQL injection (' OR 1=1--) bằng 422 VALIDATION_ERROR", async () => {
    const cinemasService = { list: vi.fn() };
    const adminUsersService = { list: vi.fn() };
    const app = createApp({ cinemasService, adminUsersService, requireAdmin: makeAuthGuard('admin') });

    const resPageSize = await request(app).get('/api/v1/cinemas?pageSize=500');
    expect(resPageSize.status).toBe(422);
    expect(resPageSize.body.error.code).toBe('VALIDATION_ERROR');
    expect(() => ErrorResponseSchema.parse(resPageSize.body)).not.toThrow();

    const resSqlSort = await request(app).get(`/api/v1/cinemas?sort=${encodeURIComponent("' OR 1=1--")}`);
    expect(resSqlSort.status).toBe(422);
    expect(resSqlSort.body.error.code).toBe('VALIDATION_ERROR');

    const resUserSqlSort = await request(app).get(`/api/v1/admin/users?sort=${encodeURIComponent("' OR 1=1--")}`);
    expect(resUserSqlSort.status).toBe(422);
    expect(cinemasService.list).not.toHaveBeenCalled();
    expect(adminUsersService.list).not.toHaveBeenCalled();
  });

  it('trả 401 khi chưa đăng nhập và 403 khi không phải Admin', async () => {
    const cinemasService = { create: vi.fn() };
    const adminUsersService = { list: vi.fn() };

    const appNoAuth = createApp({ cinemasService, adminUsersService });
    const res401 = await request(appNoAuth).get('/api/v1/admin/users');
    expect(res401.status).toBe(401);
    expect(res401.body.error.code).toBe('UNAUTHORIZED');

    const appCustomer = createApp({
      cinemasService,
      adminUsersService,
      requireAdmin: makeAuthGuard('customer'),
    });
    const res403 = await request(appCustomer).post('/api/v1/cinemas').send({
      name: 'Rạp mới',
      slug: 'rap-moi',
      address: '123 Đường ABC, Quận 1',
      city: 'TP. Hồ Chí Minh',
    });
    expect(res403.status).toBe(403);
    expect(res403.body.error.code).toBe('FORBIDDEN');
  });

  it('POST /api/v1/cinemas tạo mới 201 và trả 409 khi trùng slug', async () => {
    const cinemasService = {
      create: vi
        .fn()
        .mockResolvedValueOnce(sampleCinema)
        .mockRejectedValueOnce(new HttpError(409, 'CINEMA_SLUG_CONFLICT', 'Slug cụm rạp đã tồn tại')),
    };
    const app = createApp({ cinemasService, requireAdmin: makeAuthGuard('admin') });

    const payload = {
      name: 'CinemaVN Landmark 81',
      slug: 'cinemavn-landmark-81',
      address: '720A Điện Biên Phủ, Bình Thạnh, TP. Hồ Chí Minh',
      city: 'TP. Hồ Chí Minh',
    };

    const ok = await request(app).post('/api/v1/cinemas').send(payload);
    expect(ok.status).toBe(201);
    expect(ok.body.data.slug).toBe('cinemavn-landmark-81');

    const conflict = await request(app).post('/api/v1/cinemas').send(payload);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('CINEMA_SLUG_CONFLICT');
  });

  it('GET /api/v1/cinemas/:id trả 404 khi không tồn tại và 422 khi UUID sai', async () => {
    const cinemasService = {
      getById: vi.fn().mockRejectedValue(new HttpError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp')),
    };
    const app = createApp({ cinemasService });

    const invalid = await request(app).get('/api/v1/cinemas/not-a-uuid');
    expect(invalid.status).toBe(422);

    const missing = await request(app).get(`/api/v1/cinemas/${CINEMA_ID}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('CINEMA_NOT_FOUND');
  });

  it('GET /api/v1/admin/users trả DTO an toàn tuyệt đối không chứa password_hash', async () => {
    const adminUsersService = {
      list: vi.fn().mockResolvedValue({
        data: [sampleUser],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }),
    };
    const app = createApp({ adminUsersService, requireAdmin: makeAuthGuard('admin') });

    const res = await request(app).get('/api/v1/admin/users?role=customer&emailVerified=true');
    expect(res.status).toBe(200);
    expect(() => AdminUserListResponseSchema.parse(res.body)).not.toThrow();
    expect(res.body.data[0]).not.toHaveProperty('password_hash');
    expect(res.body.data[0]).not.toHaveProperty('passwordHash');
  });

  it('PATCH /api/v1/admin/users/:id chuyển actorId để chặn tự hạ quyền Admin', async () => {
    const adminUsersService = {
      update: vi
        .fn()
        .mockRejectedValue(
          new HttpError(400, 'SELF_ROLE_CHANGE_FORBIDDEN', 'Quản trị viên không thể tự hạ quyền của chính mình'),
        ),
    };
    const app = createApp({ adminUsersService, requireAdmin: makeAuthGuard('admin') });

    const res = await request(app).patch(`/api/v1/admin/users/${ADMIN_ID}`).send({ role: 'customer' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SELF_ROLE_CHANGE_FORBIDDEN');
    expect(adminUsersService.update).toHaveBeenCalledWith(ADMIN_ID, { role: 'customer' }, { actorId: ADMIN_ID });
  });

  it('PATCH /api/v1/cinemas/:id từ chối body {} (422), không tự chèn isActive khi chỉ sửa name và hỗ trợ cập nhật isActive=false', async () => {
    const cinemasService = {
      update: vi
        .fn()
        .mockResolvedValueOnce({ ...sampleCinema, name: 'Rạp Mới' })
        .mockResolvedValueOnce({ ...sampleCinema, isActive: false }),
    };
    const app = createApp({ cinemasService, requireAdmin: makeAuthGuard('admin') });

    const emptyRes = await request(app).patch(`/api/v1/cinemas/${CINEMA_ID}`).send({});
    expect(emptyRes.status).toBe(422);
    expect(emptyRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(cinemasService.update).not.toHaveBeenCalled();

    const renameRes = await request(app).patch(`/api/v1/cinemas/${CINEMA_ID}`).send({ name: 'Rạp Mới' });
    expect(renameRes.status).toBe(200);
    expect(renameRes.body.data.name).toBe('Rạp Mới');
    expect(cinemasService.update).toHaveBeenNthCalledWith(1, CINEMA_ID, { name: 'Rạp Mới' });
    expect(cinemasService.update.mock.calls[0][1]).not.toHaveProperty('isActive');

    const deactivateRes = await request(app).patch(`/api/v1/cinemas/${CINEMA_ID}`).send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.isActive).toBe(false);
    expect(cinemasService.update).toHaveBeenNthCalledWith(2, CINEMA_ID, { isActive: false });
  });

  it('PATCH /api/v1/cinemas/:id chấp nhận { isActive: true } và trả về isActive=true', async () => {
    const cinemasService = {
      update: vi.fn().mockResolvedValue({ ...sampleCinema, isActive: true }),
    };
    const app = createApp({ cinemasService, requireAdmin: makeAuthGuard('admin') });

    const res = await request(app).patch(`/api/v1/cinemas/${CINEMA_ID}`).send({ isActive: true });
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(true);
    expect(cinemasService.update).toHaveBeenCalledWith(CINEMA_ID, { isActive: true });
  });

  it('POST /api/v1/cinemas mặc định isActive=true khi không truyền isActive', async () => {
    const cinemasService = {
      create: vi.fn().mockImplementation(async (body) => ({ ...sampleCinema, ...body })),
    };
    const app = createApp({ cinemasService, requireAdmin: makeAuthGuard('admin') });

    const payloadWithoutIsActive = {
      name: 'CinemaVN Mặc Định',
      slug: 'cinemavn-mac-dinh',
      address: '123 Lê Lợi, Quận 1, TP. Hồ Chí Minh',
      city: 'TP. Hồ Chí Minh',
    };

    const res = await request(app).post('/api/v1/cinemas').send(payloadWithoutIsActive);
    expect(res.status).toBe(201);
    expect(res.body.data.isActive).toBe(true);
    expect(cinemasService.create).toHaveBeenCalledWith({ ...payloadWithoutIsActive, isActive: true });
  });

  it('DELETE /api/v1/cinemas/:id xóa thành công 204', async () => {
    const cinemasService = {
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const app = createApp({ cinemasService, requireAdmin: makeAuthGuard('admin') });

    const res = await request(app).delete(`/api/v1/cinemas/${CINEMA_ID}`);
    expect(res.status).toBe(204);
    expect(cinemasService.remove).toHaveBeenCalledWith(CINEMA_ID);
  });

  it('GET /api/v1/admin/users/:id trả chi tiết người dùng 200 (không lộ password_hash) và 404 khi không tồn tại', async () => {
    const adminUsersService = {
      getById: vi
        .fn()
        .mockResolvedValueOnce(sampleUser)
        .mockRejectedValueOnce(new HttpError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng')),
    };
    const app = createApp({ adminUsersService, requireAdmin: makeAuthGuard('admin') });

    const ok = await request(app).get(`/api/v1/admin/users/${USER_ID}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.id).toBe(USER_ID);
    expect(ok.body.data).not.toHaveProperty('password_hash');

    const missing = await request(app).get(`/api/v1/admin/users/${USER_ID}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('USER_NOT_FOUND');
  });
});
