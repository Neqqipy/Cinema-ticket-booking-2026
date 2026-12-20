import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createAdminUsersService } from '../src/modules/admin-users/admin-users.service.js';
import { createCinemasService } from '../src/modules/cinemas/cinemas.service.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!DB_URL)('Issue #12 — Cinemas & Admin Users Integration Tests (PostgreSQL 17)', () => {
  let db;
  let app;
  let adminUserId;

  beforeAll(async () => {
    db = createDb(DB_URL);
    await db.migrate.latest();
  });

  beforeEach(async () => {
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();

    const admin = await db('users').where({ role: 'admin' }).first();
    adminUserId = admin.id;

    app = createApp({
      cinemasService: createCinemasService({ db }),
      adminUsersService: createAdminUsersService({ db }),
      // Test double cho tầng xác thực (tích hợp JWT/RBAC thật phụ thuộc TV1 #14/#25)
      requireAdmin: (req, _res, next) => {
        req.user = { id: adminUserId, role: 'admin' };
        next();
      },
    });
  });

  afterAll(async () => {
    if (db) await db.destroy();
  });

  it('CRUD Cinemas, chặn trùng slug (409), chặn xóa rạp đang có phòng (409) và quản lý Admin Users không lộ password_hash', async () => {
    const createRes = await request(app).post('/api/v1/cinemas').send({
      name: 'CinemaVN Test Integration',
      slug: 'cinemavn-test-integration',
      address: '99 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
      city: 'TP. Hồ Chí Minh',
    });
    expect(createRes.status).toBe(201);
    const cinemaId = createRes.body.data.id;

    // HTTP 409 khi trùng slug cụm rạp
    const dupRes = await request(app).post('/api/v1/cinemas').send({
      name: 'CinemaVN Duplicate',
      slug: 'cinemavn-test-integration',
      address: '100 Nguyễn Huệ',
      city: 'TP. Hồ Chí Minh',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CINEMA_SLUG_CONFLICT');

    // HTTP 409 khi xóa cụm rạp đang có phòng chiếu liên kết
    const seededCinemaWithAuditorium = await db('auditoriums').select('cinema_id').first();
    const deleteInUseRes = await request(app).delete(`/api/v1/cinemas/${seededCinemaWithAuditorium.cinema_id}`);
    expect(deleteInUseRes.status).toBe(409);
    expect(deleteInUseRes.body.error.code).toBe('CINEMA_IN_USE');

    // Admin Users không lộ password_hash
    const usersRes = await request(app).get('/api/v1/admin/users?page=1&pageSize=10');
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.data.length).toBeGreaterThan(0);
    for (const user of usersRes.body.data) {
      expect(user).not.toHaveProperty('password_hash');
    }

    // Chặn Admin tự hạ quyền của chính mình
    const selfDemoteRes = await request(app).patch(`/api/v1/admin/users/${adminUserId}`).send({ role: 'customer' });
    expect(selfDemoteRes.status).toBe(400);
    expect(selfDemoteRes.body.error.code).toBe('SELF_ROLE_CHANGE_FORBIDDEN');

    // Xóa cụm rạp rỗng thành công 204
    const delRes = await request(app).delete(`/api/v1/cinemas/${cinemaId}`);
    expect(delRes.status).toBe(204);
  });

  it('kiểm chứng trực tiếp ràng buộc PostgreSQL SQLSTATE 23505 (uq_cinemas_slug) và 23503 (fk_auditoriums_cinema_id)', async () => {
    const existing = await db('cinemas').first();

    let uniqueErr;
    try {
      await db('cinemas').insert({
        name: 'Duplicate Raw',
        slug: existing.slug,
        address: '123 Test',
        city: 'TP. Hồ Chí Minh',
      });
    } catch (err) {
      uniqueErr = err;
    }
    expect(uniqueErr?.code).toBe('23505');
    expect(uniqueErr?.constraint).toBe('uq_cinemas_slug');

    const linked = await db('auditoriums').select('cinema_id').first();
    let fkErr;
    try {
      await db('cinemas').where({ id: linked.cinema_id }).del();
    } catch (err) {
      fkErr = err;
    }
    expect(fkErr?.code).toBe('23503');
    expect(fkErr?.constraint).toBe('fk_auditoriums_cinema_id');
  });
});
