import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { generateOpenApiDocument } from '../src/openapi/document.js';

/** Tầng HTTP của các API phục vụ trang tài khoản (Issue #31) với service giả, không cần CSDL. */
const accessTokens = createAccessTokenService({
  secret: 'test_only_access_secret_at_least_32_bytes_long',
  issuer: 'cinema-core-api',
  audience: 'cinema-web-client',
});
const USER_ID = '11111111-1111-4111-8111-111111111111';

async function buildApp() {
  const authService = {
    resendVerification: vi.fn(async () => {}),
    updateProfile: vi.fn(async (id, body) => ({ id, ...body })),
    verifyAccessToken: (token) => accessTokens.verify(token),
  };
  const bookingsService = {
    listMyBookings: vi.fn(async ({ page, pageSize }) => ({
      data: [],
      meta: { page, pageSize, total: 0, totalPages: 0 },
    })),
  };
  const token = await accessTokens.sign({ id: USER_ID, role: 'customer', cinema_id: null });
  return {
    app: createApp({ authService, bookingsService, accessTokens }),
    authService,
    bookingsService,
    bearer: `Bearer ${token}`,
  };
}

describe('POST /api/v1/auth/resend-verification', () => {
  it('202 với email đã chuẩn hóa, 422 khi email sai', async () => {
    const { app, authService } = await buildApp();

    const ok = await request(app).post('/api/v1/auth/resend-verification').send({ email: ' An@Example.com ' });
    const bad = await request(app).post('/api/v1/auth/resend-verification').send({ email: 'sai' });

    expect(ok.status).toBe(202);
    expect(authService.resendVerification).toHaveBeenCalledExactlyOnceWith('an@example.com');
    expect(bad.status).toBe(422);
  });

  it('429 kèm Retry-After từ lần thứ 4 với cùng một email', async () => {
    const { app, authService } = await buildApp();
    const send = () => request(app).post('/api/v1/auth/resend-verification').send({ email: 'an@example.com' });

    for (let i = 0; i < 3; i += 1) expect((await send()).status).toBe(202);
    const blocked = await send();

    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RESEND_VERIFICATION_RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBeTruthy();
    expect(authService.resendVerification).toHaveBeenCalledTimes(3);
  });
});

describe('PATCH /api/v1/auth/me', () => {
  it('cập nhật theo userId trong token, bỏ role/email do client gửi, phone rỗng thành null', async () => {
    const { app, authService, bearer } = await buildApp();

    const res = await request(app)
      .patch('/api/v1/auth/me')
      .set('authorization', bearer)
      .send({ fullName: '  Nguyễn An ', phone: '', role: 'admin', email: 'x@example.com' });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(authService.updateProfile).toHaveBeenCalledWith(USER_ID, { fullName: 'Nguyễn An', phone: null });
  });

  it('401 khi chưa đăng nhập; 422 khi dữ liệu sai hoặc không có trường hợp lệ nào', async () => {
    const { app, authService, bearer } = await buildApp();

    expect((await request(app).patch('/api/v1/auth/me').send({ fullName: 'An An' })).status).toBe(401);
    for (const body of [{}, { role: 'admin' }, { phone: '123' }, { fullName: 'A' }]) {
      const res = await request(app).patch('/api/v1/auth/me').set('authorization', bearer).send(body);
      expect(res.status).toBe(422);
    }
    expect(authService.updateProfile).not.toHaveBeenCalled();
  });
});

describe('GET /api/v1/bookings/me', () => {
  it('luôn lấy userId từ token, không nhận userId từ query', async () => {
    const { app, bookingsService, bearer } = await buildApp();

    const res = await request(app)
      .get('/api/v1/bookings/me?page=2&status=confirmed&userId=khac')
      .set('authorization', bearer);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(bookingsService.listMyBookings).toHaveBeenCalledWith({
      userId: USER_ID,
      page: 2,
      pageSize: 10,
      status: 'confirmed',
    });
  });

  it('401 khi chưa đăng nhập, 422 khi query sai', async () => {
    const { app, bearer } = await buildApp();

    expect((await request(app).get('/api/v1/bookings/me')).status).toBe(401);
    for (const query of ['page=0', 'pageSize=51', 'status=khac', 'checkedIn=1']) {
      const res = await request(app).get(`/api/v1/bookings/me?${query}`).set('authorization', bearer);
      expect(res.status).toBe(422);
    }
  });
});

it('OpenAPI mô tả đủ 3 endpoint mới', () => {
  const { paths } = generateOpenApiDocument();
  expect(paths['/api/v1/auth/resend-verification'].post.security).toEqual([]);
  expect(paths['/api/v1/auth/me'].patch.operationId).toBe('updateCurrentUser');
  expect(paths['/api/v1/bookings/me'].get.operationId).toBe('listMyBookings');
});
