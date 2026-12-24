import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../src/http/errors.js';
import { assertOwnership, authorize, createAccessGuards, scopeToCinema } from '../src/http/rbac.js';

const CINEMA_A = '11111111-1111-4111-8111-111111111111';
const CINEMA_B = '22222222-2222-4222-8222-222222222222';
const CUSTOMER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CUSTOMER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const PRINCIPALS = {
  admin: { userId: 'u-admin', role: 'admin', cinemaId: null },
  managerA: { userId: 'u-manager-a', role: 'manager', cinemaId: CINEMA_A },
  staffA: { userId: 'u-staff-a', role: 'staff', cinemaId: CINEMA_A },
  managerNoCinema: { userId: 'u-manager-x', role: 'manager', cinemaId: null },
  staffNoCinema: { userId: 'u-staff-x', role: 'staff', cinemaId: null },
  managerEmptyCinema: { userId: 'u-manager-e', role: 'manager', cinemaId: '' },
  managerBlankCinema: { userId: 'u-manager-b', role: 'manager', cinemaId: '   ' },
  managerNumericCinema: { userId: 'u-manager-n', role: 'manager', cinemaId: 123 },
  missingRole: { userId: 'u-missing-role', cinemaId: null },
  unknownRole: { userId: 'u-unknown-role', role: 'superadmin', cinemaId: null },
  customerA: { userId: CUSTOMER_A, role: 'customer', cinemaId: null },
  customerB: { userId: CUSTOMER_B, role: 'customer', cinemaId: null },
};

/** Giả lập `authenticate`: đọc tên principal từ header `x-test-principal`. */
function fakeAuthenticate(req, _res, next) {
  const key = req.get('x-test-principal');
  req.auth = key ? PRINCIPALS[key] : undefined;
  next();
}

function buildApp(...guards) {
  const app = express();
  app.get('/probe', fakeAuthenticate, ...guards, (req, res) => {
    res.json({ scopedCinemaId: req.scopedCinemaId ?? null });
  });
  app.use(errorHandler);
  return app;
}

describe('authorize(...roles)', () => {
  it('chưa xác thực -> 401 AUTH_REQUIRED kèm WWW-Authenticate', async () => {
    const res = await request(buildApp(authorize('admin'))).get('/probe');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  it('Customer gọi API Admin -> 403 FORBIDDEN', async () => {
    const res = await request(buildApp(authorize('admin')))
      .get('/probe')
      .set('x-test-principal', 'customerA');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('cho qua mọi vai trò nằm trong danh sách, chặn vai trò còn lại', async () => {
    const app = buildApp(authorize('admin', 'manager'));
    await request(app).get('/probe').set('x-test-principal', 'admin').expect(200);
    await request(app).get('/probe').set('x-test-principal', 'managerA').expect(200);
    await request(app).get('/probe').set('x-test-principal', 'staffA').expect(403);
    await request(app).get('/probe').set('x-test-principal', 'customerA').expect(403);
  });

  it('đã xác thực nhưng thiếu vai trò hoặc vai trò không hợp lệ -> 403 FORBIDDEN', async () => {
    const app = buildApp(authorize('admin'));
    for (const key of ['missingRole', 'unknownRole']) {
      const res = await request(app).get('/probe').set('x-test-principal', key);
      expect(res.status, key).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('báo lỗi ngay khi khai báo thiếu vai trò hoặc gõ sai tên vai trò', () => {
    expect(() => authorize()).toThrow(/ít nhất 1 vai trò/);
    expect(() => authorize('admin', 'superadmin')).toThrow(/superadmin/);
  });
});

describe('scopeToCinema()', () => {
  const app = buildApp(scopeToCinema());

  it('Admin không bị giới hạn cụm rạp', async () => {
    const res = await request(app).get('/probe').set('x-test-principal', 'admin').expect(200);
    expect(res.body.scopedCinemaId).toBeNull();
  });

  it('Manager và Staff bị ép lọc theo cụm rạp trong JWT', async () => {
    const manager = await request(app).get('/probe').set('x-test-principal', 'managerA').expect(200);
    expect(manager.body.scopedCinemaId).toBe(CINEMA_A);
    const staff = await request(app).get('/probe').set('x-test-principal', 'staffA').expect(200);
    expect(staff.body.scopedCinemaId).toBe(CINEMA_A);
  });

  it('Manager chưa được phân công cụm rạp -> 403 CINEMA_SCOPE_REQUIRED (fail-closed)', async () => {
    const res = await request(app).get('/probe').set('x-test-principal', 'managerNoCinema');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CINEMA_SCOPE_REQUIRED');
  });

  it('Staff chưa được phân công cụm rạp (cinemaId null) -> 403 CINEMA_SCOPE_REQUIRED', async () => {
    const res = await request(app).get('/probe').set('x-test-principal', 'staffNoCinema');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CINEMA_SCOPE_REQUIRED');
  });

  it('cinemaId rỗng, toàn khoảng trắng hoặc không phải chuỗi -> 403 CINEMA_SCOPE_REQUIRED', async () => {
    for (const key of ['managerEmptyCinema', 'managerBlankCinema', 'managerNumericCinema']) {
      const res = await request(app).get('/probe').set('x-test-principal', key);
      expect(res.status, key).toBe(403);
      expect(res.body.error.code).toBe('CINEMA_SCOPE_REQUIRED');
    }
  });

  it('Customer hoặc vai trò không hợp lệ -> 403, chưa xác thực -> 401', async () => {
    await request(app).get('/probe').set('x-test-principal', 'customerA').expect(403);
    await request(app).get('/probe').set('x-test-principal', 'unknownRole').expect(403);
    await request(app).get('/probe').expect(401);
  });
});

describe('assertOwnership() chống IDOR', () => {
  const tickets = new Map([
    ['t-1', { id: 't-1', userId: CUSTOMER_A, bookingCode: 'CVN-AAA111' }],
    ['t-2', { id: 't-2', userId: CUSTOMER_B, bookingCode: 'CVN-BBB222' }],
  ]);
  const app = express();
  app.get('/tickets/:id', fakeAuthenticate, authorize('customer'), (req, res) => {
    const ticket = assertOwnership(tickets.get(req.params.id), req.auth);
    res.json({ data: ticket });
  });
  app.use(errorHandler);

  it('Customer A xem vé của chính mình -> 200', async () => {
    const res = await request(app).get('/tickets/t-1').set('x-test-principal', 'customerA').expect(200);
    expect(res.body.data.bookingCode).toBe('CVN-AAA111');
  });

  it('Customer A xem vé Customer B -> 404 giống hệt vé không tồn tại', async () => {
    const foreign = await request(app).get('/tickets/t-2').set('x-test-principal', 'customerA');
    const missing = await request(app).get('/tickets/t-404').set('x-test-principal', 'customerA');
    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(foreign.body.error.code).toBe(missing.body.error.code);
    expect(foreign.body.error.message).toBe(missing.body.error.message);
    expect(JSON.stringify(foreign.body)).not.toContain('CVN-BBB222');
  });

  it('hỗ trợ tên trường chủ sở hữu và lỗi 404 riêng của module', () => {
    const booking = { id: 'b-1', user_id: CUSTOMER_A };
    expect(assertOwnership(booking, PRINCIPALS.customerA, { ownerKey: 'user_id' })).toBe(booking);

    const notFound = () => Object.assign(new Error('Không tìm thấy đơn đặt vé'), { status: 404 });
    expect(() => assertOwnership(booking, PRINCIPALS.customerB, { ownerKey: 'user_id', notFound })).toThrow(
      'Không tìm thấy đơn đặt vé',
    );
  });

  it('đơn của khách vãng lai (không có chủ sở hữu) không lọt cho tài khoản nào', () => {
    expect(() => assertOwnership({ id: 'g-1', userId: null }, PRINCIPALS.customerA)).toThrow();
    expect(() => assertOwnership({ id: 'g-1', userId: CUSTOMER_A }, null)).toThrow();
  });

  it('tài nguyên không tồn tại (undefined) -> 404', () => {
    let error;
    try {
      assertOwnership(undefined, PRINCIPALS.customerA);
    } catch (err) {
      error = err;
    }
    expect(error).toBeDefined();
    expect(error.status).toBe(404);
    expect(error.code).toBe('NOT_FOUND');
  });
});

describe('createAccessGuards()', () => {
  const accessTokens = {
    async verify(token) {
      const principal = PRINCIPALS[token.split('.')[0]];
      if (!principal) throw Object.assign(new Error('invalid'), { status: 401 });
      return principal;
    },
  };
  const bearer = (key) => `Bearer ${key}.payload.signature`;

  function buildGuardedApp(guard) {
    const app = express();
    app.get('/probe', ...guard, (req, res) => res.json({ scopedCinemaId: req.scopedCinemaId ?? null }));
    app.use(errorHandler);
    return app;
  }

  it('requireAdmin: thiếu token 401, Manager 403, Admin 200', async () => {
    const app = buildGuardedApp(createAccessGuards(accessTokens).requireAdmin);
    await request(app).get('/probe').expect(401);
    await request(app).get('/probe').set('Authorization', bearer('managerA')).expect(403);
    await request(app).get('/probe').set('Authorization', bearer('admin')).expect(200);
  });

  it('showtimeWriteGuard: Admin toàn chuỗi, Manager gắn cụm rạp, Staff và Customer 403', async () => {
    const app = buildGuardedApp(createAccessGuards(accessTokens).showtimeWriteGuard);
    const admin = await request(app).get('/probe').set('Authorization', bearer('admin')).expect(200);
    expect(admin.body.scopedCinemaId).toBeNull();
    const manager = await request(app).get('/probe').set('Authorization', bearer('managerA')).expect(200);
    expect(manager.body.scopedCinemaId).toBe(CINEMA_A);
    expect(manager.body.scopedCinemaId).not.toBe(CINEMA_B);
    await request(app).get('/probe').set('Authorization', bearer('staffA')).expect(403);
    await request(app).get('/probe').set('Authorization', bearer('customerA')).expect(403);
  });

  it('staffCheckInGuard: Admin toàn chuỗi, Staff/Manager gắn cụm rạp, Customer 403', async () => {
    const app = buildGuardedApp(createAccessGuards(accessTokens).staffCheckInGuard);
    const admin = await request(app).get('/probe').set('Authorization', bearer('admin')).expect(200);
    expect(admin.body.scopedCinemaId).toBeNull();
    const staff = await request(app).get('/probe').set('Authorization', bearer('staffA')).expect(200);
    expect(staff.body.scopedCinemaId).toBe(CINEMA_A);
    const manager = await request(app).get('/probe').set('Authorization', bearer('managerA')).expect(200);
    expect(manager.body.scopedCinemaId).toBe(CINEMA_A);
    await request(app).get('/probe').set('Authorization', bearer('staffNoCinema')).expect(403);
    await request(app).get('/probe').set('Authorization', bearer('customerA')).expect(403);
  });
});
