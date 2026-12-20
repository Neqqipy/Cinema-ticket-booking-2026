import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShowtimeDetailResponseSchema, ShowtimeListResponseSchema } from '@cinema/shared-schemas';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { NGUYEN_VAN_CU_SLUG } from '../src/db/seeds/02_cinemas_auditoriums_seats.js';
import { DEMO_SHOWTIMES } from '../src/db/seeds/05_showtimes.js';
import { createShowtimeService } from '../src/modules/showtimes/showtime.service.js';

/**
 * Kiểm thử tích hợp API Quản lý Suất chiếu và ràng buộc chống trùng giờ trên PostgreSQL 17 thật.
 * CI cấp `TEST_CORE_DATABASE_URL`; môi trường local không cấu hình biến này sẽ tự động bỏ qua.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!DB_URL)('Showtimes API & kiểm tra trùng giờ phòng chiếu (PostgreSQL 17)', () => {
  let db;
  let app;
  let fixtures;

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { max: 4 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');

    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();

    const nvcCinema = await db('cinemas').where({ slug: NGUYEN_VAN_CU_SLUG }).first('id');
    const otherCinema = await db('cinemas').where({ slug: 'cinemavn-thao-dien' }).first('id');
    const aud2d = await db('auditoriums').where({ cinema_id: nvcCinema.id, format: '2D' }).first();
    const aud3d = await db('auditoriums').where({ cinema_id: nvcCinema.id, format: '3D' }).first();
    const otherAud2d = await db('auditoriums').where({ cinema_id: otherCinema.id, format: '2D' }).first();
    const movie = await db('movies').where({ slug: 'dat-rung-phuong-nam' }).first(); // 110 phút
    const movieLong = await db('movies').where({ slug: 'lat-mat-chuyen-tau-dem' }).first(); // 128 phút
    const endedMovie = await db('movies').where({ status: 'ended' }).first();

    fixtures = { nvcCinema, otherCinema, aud2d, aud3d, otherAud2d, movie, movieLong, endedMovie };
    app = createApp({ showtimeService: createShowtimeService({ db, cleaningMinutes: 15 }) });
  });

  beforeEach(async () => {
    await db('showtimes').del();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('201: tạo suất chiếu hợp lệ, tự tính endsAt (110 phút + 15 phút dọn phòng) và lưu chuẩn UTC', async () => {
    const res = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.movie.id,
      auditoriumId: fixtures.aud2d.id,
      startsAt: '2026-12-23T19:00:00+07:00',
    });

    expect(res.status).toBe(201);
    const parsed = ShowtimeDetailResponseSchema.parse(res.body);
    expect(parsed.data).toMatchObject({
      movieId: fixtures.movie.id,
      auditoriumId: fixtures.aud2d.id,
      cinemaId: fixtures.nvcCinema.id,
      startsAt: '2026-12-23T12:00:00.000Z',
      endsAt: '2026-12-23T14:05:00.000Z',
      format: '2D',
      status: 'draft',
    });
  });

  it('409: chặn tạo suất trùng khung giờ hoặc lấn vào thời gian dọn phòng trong cùng phòng chiếu', async () => {
    // Suất 1: 12:00Z -> 14:05Z (110p phim + 15p dọn phòng)
    await request(app)
      .post('/api/v1/showtimes')
      .send({
        movieId: fixtures.movie.id,
        auditoriumId: fixtures.aud2d.id,
        startsAt: '2026-12-23T12:00:00.000Z',
      })
      .expect(201);

    // Chồng lấp giữa giờ chiếu (13:00Z)
    const midOverlap = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.movieLong.id,
      auditoriumId: fixtures.aud2d.id,
      startsAt: '2026-12-23T13:00:00.000Z',
    });
    expect(midOverlap.status).toBe(409);
    expect(midOverlap.body.error.code).toBe('SHOWTIME_CONFLICT');

    // Lấn vào 15 phút dọn phòng (phim kết thúc 13:50Z, dọn phòng tới 14:05Z; đặt lúc 13:55Z phải bị chặn)
    const bufferOverlap = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.movie.id,
      auditoriumId: fixtures.aud2d.id,
      startsAt: '2026-12-23T13:55:00.000Z',
    });
    expect(bufferOverlap.status).toBe(409);
    expect(bufferOverlap.body.error.code).toBe('SHOWTIME_CONFLICT');

    // Bắt đầu đúng mốc 14:05Z (sau khi dọn phòng xong) phải hợp lệ (201)
    const backToBack = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.movie.id,
      auditoriumId: fixtures.aud2d.id,
      startsAt: '2026-12-23T14:05:00.000Z',
    });
    expect(backToBack.status).toBe(201);

    // Cùng khung giờ 12:00Z nhưng khác phòng chiếu phải hợp lệ (201)
    const differentRoom = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.movie.id,
      auditoriumId: fixtures.aud3d.id,
      startsAt: '2026-12-23T12:00:00.000Z',
    });
    expect(differentRoom.status).toBe(201);
  });

  it('xử lý an toàn 2 request tạo trùng khung giờ chạy song song: chỉ 1 request 201, request còn lại 409', async () => {
    const payload = {
      movieId: fixtures.movie.id,
      auditoriumId: fixtures.aud2d.id,
      startsAt: '2026-12-24T12:00:00.000Z',
    };

    const [resA, resB] = await Promise.all([
      request(app).post('/api/v1/showtimes').send(payload),
      request(app).post('/api/v1/showtimes').send(payload),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const [{ count }] = await db('showtimes').count('*');
    expect(Number(count)).toBe(1);
  });

  it('cho phép xếp lịch mới đè lên khung giờ của suất đã hủy (status = cancelled)', async () => {
    const created = await request(app)
      .post('/api/v1/showtimes')
      .send({
        movieId: fixtures.movie.id,
        auditoriumId: fixtures.aud2d.id,
        startsAt: '2026-12-24T08:00:00.000Z',
      })
      .expect(201);

    await db('showtimes').where({ id: created.body.data.id }).update({ status: 'cancelled' });

    const replacement = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.movieLong.id,
      auditoriumId: fixtures.aud2d.id,
      startsAt: '2026-12-24T08:00:00.000Z',
    });
    expect(replacement.status).toBe(201);
  });

  it('422: chặn tạo suất cho phim đã ngừng chiếu, sai định dạng phòng hoặc lệch cụm rạp', async () => {
    const endedRes = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.endedMovie.id,
      auditoriumId: fixtures.aud2d.id,
      startsAt: '2026-12-24T10:00:00.000Z',
    });
    expect(endedRes.status).toBe(422);
    expect(endedRes.body.error.code).toBe('MOVIE_ENDED');

    const formatRes = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.movie.id,
      auditoriumId: fixtures.aud2d.id,
      format: 'IMAX',
      startsAt: '2026-12-24T10:00:00.000Z',
    });
    expect(formatRes.status).toBe(422);
    expect(formatRes.body.error.code).toBe('SHOWTIME_FORMAT_MISMATCH');

    const cinemaRes = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.movie.id,
      auditoriumId: fixtures.aud2d.id,
      cinemaId: fixtures.otherCinema.id,
      startsAt: '2026-12-24T10:00:00.000Z',
    });
    expect(cinemaRes.status).toBe(422);
    expect(cinemaRes.body.error.code).toBe('CINEMA_AUDITORIUM_MISMATCH');
  });

  it('GET /api/v1/showtimes lọc chính xác theo cinemaId, phân trang và sắp xếp', async () => {
    await request(app)
      .post('/api/v1/showtimes')
      .send({ movieId: fixtures.movie.id, auditoriumId: fixtures.aud2d.id, startsAt: '2026-12-25T10:00:00Z' })
      .expect(201);
    await request(app)
      .post('/api/v1/showtimes')
      .send({ movieId: fixtures.movie.id, auditoriumId: fixtures.otherAud2d.id, startsAt: '2026-12-25T10:00:00Z' })
      .expect(201);

    const filtered = await request(app)
      .get('/api/v1/showtimes')
      .query({ cinemaId: fixtures.nvcCinema.id, page: 1, pageSize: 10 });

    expect(filtered.status).toBe(200);
    const parsed = ShowtimeListResponseSchema.parse(filtered.body);
    expect(parsed.meta.total).toBe(1);
    expect(parsed.data[0].cinemaId).toBe(fixtures.nvcCinema.id);
  });

  it('PATCH và DELETE chỉ cho phép khi suất ở trạng thái draft và vẫn kiểm tra trùng giờ khi sửa', async () => {
    const first = await request(app)
      .post('/api/v1/showtimes')
      .send({ movieId: fixtures.movie.id, auditoriumId: fixtures.aud2d.id, startsAt: '2026-12-26T08:00:00Z' })
      .expect(201);
    const second = await request(app)
      .post('/api/v1/showtimes')
      .send({ movieId: fixtures.movie.id, auditoriumId: fixtures.aud2d.id, startsAt: '2026-12-26T12:00:00Z' })
      .expect(201);

    // Sửa suất 2 đè sang giờ suất 1 -> 409
    await request(app)
      .patch(`/api/v1/showtimes/${second.body.data.id}`)
      .send({ startsAt: '2026-12-26T09:00:00Z' })
      .expect(409);

    // Sửa suất 2 sang giờ trống -> 200 và tự tính lại endsAt
    const updated = await request(app)
      .patch(`/api/v1/showtimes/${second.body.data.id}`)
      .send({ movieId: fixtures.movieLong.id, startsAt: '2026-12-26T15:00:00Z' })
      .expect(200);
    // 15:00Z + 128p + 15p = 17:23Z
    expect(updated.body.data.endsAt).toBe('2026-12-26T17:23:00.000Z');

    // Chuyển suất 1 sang on_sale -> chặn sửa và xóa (409)
    await db('showtimes').where({ id: first.body.data.id }).update({ status: 'on_sale' });
    await request(app)
      .patch(`/api/v1/showtimes/${first.body.data.id}`)
      .send({ startsAt: '2026-12-26T19:00:00Z' })
      .expect(409);
    await request(app).delete(`/api/v1/showtimes/${first.body.data.id}`).expect(409);

    // Xóa suất 2 đang draft -> 204
    await request(app).delete(`/api/v1/showtimes/${second.body.data.id}`).expect(204);
    await request(app).get(`/api/v1/showtimes/${second.body.data.id}`).expect(404);
  });

  it('seed 05_showtimes chạy lại nhiều lần idempotent không gây lỗi trùng giờ', async () => {
    await db.seed.run();
    await db.seed.run();

    const [{ count }] = await db('showtimes').count('*');
    expect(Number(count)).toBe(DEMO_SHOWTIMES.length);
  });
});
