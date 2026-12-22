import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { NGUYEN_VAN_CU_SLUG } from '../src/db/seeds/02_cinemas_auditoriums_seats.js';
import { createAccessGuards } from '../src/http/rbac.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { createCinemasService } from '../src/modules/cinemas/cinemas.service.js';
import { createShowtimeService } from '../src/modules/showtimes/showtime.service.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!DB_URL)('RBAC authorize & scopeToCinema (PostgreSQL 17)', () => {
  let db;
  let app;
  let fixtures;
  const tokens = {};

  const auth = (key) => ({ Authorization: `Bearer ${tokens[key]}` });

  async function createShowtimeAs(key, auditoriumId, startsAt) {
    return request(app)
      .post('/api/v1/showtimes')
      .set(auth(key))
      .send({ movieId: fixtures.movie.id, auditoriumId, startsAt });
  }

  beforeAll(async () => {
    db = createDb(DB_URL);
    vi.stubEnv('BCRYPT_ROUNDS', '4');

    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();

    const nvcCinema = await db('cinemas').where({ slug: NGUYEN_VAN_CU_SLUG }).first('id');
    const otherCinema = await db('cinemas').where({ slug: 'cinemavn-thao-dien' }).first('id');
    const nvcAud = await db('auditoriums').where({ cinema_id: nvcCinema.id, format: '2D' }).first('id');
    const otherAud = await db('auditoriums').where({ cinema_id: otherCinema.id, format: '2D' }).first('id');
    const movie = await db('movies').where({ slug: 'dat-rung-phuong-nam' }).first('id');
    fixtures = { nvcCinema, otherCinema, nvcAud, otherAud, movie };

    const accessTokens = createAccessTokenService({
      secret: 'rbac-integration-test-secret-0123456789abcdef',
      issuer: 'cinema-api-test',
      audience: 'cinema-web-test',
    });
    const users = await db('users').select('id', 'email', 'role', 'cinema_id');
    const byEmail = new Map(users.map((user) => [user.email, user]));
    tokens.admin = await accessTokens.sign(byEmail.get('admin@cinemavn.demo'));
    tokens.manager = await accessTokens.sign(byEmail.get('manager.nvc@cinemavn.demo'));
    tokens.staff = await accessTokens.sign(byEmail.get('staff.nvc@cinemavn.demo'));
    tokens.customer = await accessTokens.sign(byEmail.get('customer01@cinemavn.demo'));
    // Manager chưa được phân công cụm rạp (token ký trực tiếp, không cần hàng trong CSDL)
    tokens.managerNoCinema = await accessTokens.sign({
      id: '99999999-9999-4999-8999-999999999999',
      role: 'manager',
      cinema_id: null,
    });

    expect(byEmail.get('manager.nvc@cinemavn.demo').cinema_id).toBe(nvcCinema.id);

    const { requireAdmin, showtimeWriteGuard } = createAccessGuards(accessTokens);
    app = createApp({
      cinemasService: createCinemasService({ db }),
      requireAdmin,
      showtimeService: createShowtimeService({ db, cleaningMinutes: 15 }),
      showtimeWriteGuard,
    });
  });

  beforeEach(async () => {
    await db('showtimes').where('starts_at', '>=', new Date('2027-01-01T00:00:00Z')).del();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('Customer, Staff và Manager gọi API Admin -> 403; thiếu token -> 401; Admin -> 201', async () => {
    const payload = {
      name: 'CinemaVN Kiểm Thử RBAC',
      slug: 'cinemavn-kiem-thu-rbac',
      address: '1 Đường Kiểm Thử',
      city: 'Hồ Chí Minh',
    };

    await request(app).post('/api/v1/cinemas').send(payload).expect(401);
    for (const key of ['customer', 'staff', 'manager']) {
      const res = await request(app).post('/api/v1/cinemas').set(auth(key)).send(payload);
      expect(res.status, key).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
    expect(await db('cinemas').where({ slug: payload.slug }).first()).toBeUndefined();

    const created = await request(app).post('/api/v1/cinemas').set(auth('admin')).send(payload);
    expect(created.status).toBe(201);
    await db('cinemas').where({ slug: payload.slug }).del();
  });

  it('Customer và Staff không được ghi suất chiếu (403), Manager chưa phân công cụm rạp bị chặn 403', async () => {
    for (const key of ['customer', 'staff']) {
      const res = await createShowtimeAs(key, fixtures.nvcAud.id, '2027-02-01T02:00:00Z');
      expect(res.status, key).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }

    const noScope = await createShowtimeAs('managerNoCinema', fixtures.nvcAud.id, '2027-02-01T02:00:00Z');
    expect(noScope.status).toBe(403);
    expect(noScope.body.error.code).toBe('CINEMA_SCOPE_REQUIRED');
  });

  it('Manager rạp A thao tác trong cụm rạp mình thành công, tạo suất ở phòng chiếu rạp B -> 404', async () => {
    const own = await createShowtimeAs('manager', fixtures.nvcAud.id, '2027-02-02T02:00:00Z');
    expect(own.status).toBe(201);
    expect(own.body.data.cinemaId).toBe(fixtures.nvcCinema.id);

    await request(app)
      .patch(`/api/v1/showtimes/${own.body.data.id}`)
      .set(auth('manager'))
      .send({ startsAt: '2027-02-02T05:00:00Z' })
      .expect(200);
    await request(app).get(`/api/v1/showtimes/${own.body.data.id}/bookings`).set(auth('manager')).expect(200);

    const foreign = await createShowtimeAs('manager', fixtures.otherAud.id, '2027-02-02T02:00:00Z');
    expect(foreign.status).toBe(404);
    expect(
      await db('showtimes')
        .where({ auditorium_id: fixtures.otherAud.id, starts_at: new Date('2027-02-02T02:00:00Z') })
        .first(),
    ).toBeUndefined();
  });

  it('Manager rạp A sửa, xóa, đổi trạng thái hay xem đặt chỗ suất chiếu rạp B -> 404 và dữ liệu không đổi', async () => {
    const created = await createShowtimeAs('admin', fixtures.otherAud.id, '2027-02-03T02:00:00Z');
    expect(created.status).toBe(201);
    const foreignId = created.body.data.id;

    const attempts = [
      request(app)
        .patch(`/api/v1/showtimes/${foreignId}`)
        .set(auth('manager'))
        .send({ startsAt: '2027-02-03T06:00:00Z' }),
      request(app).patch(`/api/v1/showtimes/${foreignId}/status`).set(auth('manager')).send({ status: 'on_sale' }),
      request(app).delete(`/api/v1/showtimes/${foreignId}`).set(auth('manager')),
      request(app).get(`/api/v1/showtimes/${foreignId}/bookings`).set(auth('manager')),
    ];
    for (const res of await Promise.all(attempts)) {
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SHOWTIME_NOT_FOUND');
    }

    const row = await db('showtimes').where({ id: foreignId }).first('status', 'starts_at');
    expect(row.status).toBe('draft');
    expect(row.starts_at.toISOString()).toBe('2027-02-03T02:00:00.000Z');

    // Admin không bị giới hạn cụm rạp
    await request(app)
      .patch(`/api/v1/showtimes/${foreignId}`)
      .set(auth('admin'))
      .send({ startsAt: '2027-02-03T06:00:00Z' })
      .expect(200);
    await request(app).delete(`/api/v1/showtimes/${foreignId}`).set(auth('admin')).expect(204);
  });

  it('GET /api/v1/showtimes/bookings của Manager bị ép về cụm rạp mình kể cả khi truyền cinemaId rạp khác', async () => {
    const res = await request(app)
      .get('/api/v1/showtimes/bookings')
      .query({ cinemaId: fixtures.otherCinema.id })
      .set(auth('manager'));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);

    await request(app).get('/api/v1/showtimes/bookings').set(auth('customer')).expect(403);
  });
});
