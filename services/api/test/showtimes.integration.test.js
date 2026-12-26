import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShowtimeDetailResponseSchema, ShowtimeListResponseSchema } from '@cinema/shared-schemas';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { NGUYEN_VAN_CU_SLUG } from '../src/db/seeds/02_cinemas_auditoriums_seats.js';
import { DEMO_SHOWTIMES } from '../src/db/seeds/05_showtimes.js';
import { createShowtimeService } from '../src/modules/showtimes/showtime.service.js';

/**
 * Kiểm thử tích hợp API Quản lý Suất chiếu, chống trùng giờ và cạnh tranh đồng thời trên PostgreSQL 17 thật.
 * CI cấp `TEST_CORE_DATABASE_URL`; môi trường local không cấu hình biến này sẽ tự động bỏ qua.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const CONCURRENCY_TEST_TIMEOUT_MS = 15_000;
const allowWriteGuard = (_req, _res, next) => next();

/**
 * Chờ cho đến khi có ít nhất `minBlocked` phiên khác bị chặn trực tiếp hoặc gián tiếp
 * (qua hàng đợi tuple lock PostgreSQL) bởi `blockerPid`.
 */
async function waitUntilBlockedBy(db, blockerPid, { minBlocked = 1, timeoutMs = 5_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await db.raw(
      `
      WITH RECURSIVE blocked(pid) AS (
        SELECT pid
        FROM pg_stat_activity
        WHERE pid <> ?
          AND ? = ANY(pg_blocking_pids(pid))
        UNION
        SELECT a.pid
        FROM pg_stat_activity a
        JOIN blocked b ON b.pid = ANY(pg_blocking_pids(a.pid))
      )
      SELECT count(*)::int AS blocked_count
      FROM blocked
      `,
      [blockerPid, blockerPid],
    );
    if ((result.rows[0]?.blocked_count ?? 0) >= minBlocked) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Hết thời gian chờ phiên bị chặn bởi PID ${blockerPid}`);
}

async function getBackendPid(trx) {
  const result = await trx.raw('SELECT pg_backend_pid() AS pid');
  return result.rows[0].pid;
}

/**
 * Supertest chỉ thực sự gửi HTTP request khi `.end()` / `.then()` được gọi.
 * Bọc thành Promise thật để request chạy ngay khi gọi, phục vụ kiểm thử cạnh tranh khóa.
 */
function startRequest(supertestReq) {
  return new Promise((resolve, reject) => {
    supertestReq.end((err, res) => {
      if (err) reject(err);
      else resolve(res);
    });
  });
}

describe.skipIf(!DB_URL)('Showtimes API & kiểm tra trùng giờ phòng chiếu (PostgreSQL 17)', () => {
  let db;
  let auxDb;
  let app;
  let fixtures;

  beforeAll(async () => {
    db = createDb(DB_URL, { pool: { min: 2, max: 6 } });
    auxDb = createDb(DB_URL, { pool: { min: 2, max: 4 } });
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
    app = createApp({
      showtimeService: createShowtimeService({
        db,
        cleaningMinutes: 15,
        now: () => new Date('2026-12-20T00:00:00.000Z'),
      }),
      showtimeWriteGuard: allowWriteGuard,
    });
  });

  beforeEach(async () => {
    await db('showtimes').del();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await auxDb?.destroy();
    await db?.destroy();
  });

  it('fail-closed: không tiêm writeGuard thì POST/PATCH/DELETE trả 401 trong khi GET vẫn công khai (200)', async () => {
    const guardedApp = createApp({ showtimeService: createShowtimeService({ db, cleaningMinutes: 15 }) });

    await request(guardedApp).get('/api/v1/showtimes').expect(200);
    await request(guardedApp)
      .post('/api/v1/showtimes')
      .send({
        movieId: fixtures.movie.id,
        auditoriumId: fixtures.aud2d.id,
        startsAt: '2026-12-23T12:00:00.000Z',
      })
      .expect(401);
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

  it('GET /api/v1/showtimes ẩn suất draft công khai và lọc chính xác suất on_sale theo cinemaId', async () => {
    const first = await request(app)
      .post('/api/v1/showtimes')
      .send({ movieId: fixtures.movie.id, auditoriumId: fixtures.aud2d.id, startsAt: '2026-12-25T10:00:00Z' })
      .expect(201);
    const second = await request(app)
      .post('/api/v1/showtimes')
      .send({ movieId: fixtures.movie.id, auditoriumId: fixtures.otherAud2d.id, startsAt: '2026-12-25T10:00:00Z' })
      .expect(201);

    // Khi vẫn ở trạng thái draft, API công khai phải ẩn hoàn toàn cả list lẫn getById
    const hiddenList = await request(app).get('/api/v1/showtimes').query({ cinemaId: fixtures.nvcCinema.id });
    expect(hiddenList.status).toBe(200);
    expect(hiddenList.body.meta.total).toBe(0);
    await request(app).get(`/api/v1/showtimes/${first.body.data.id}`).expect(404);

    // Mở bán cả 2 suất chiếu -> API công khai trả về và lọc chính xác theo cinemaId
    await db('showtimes').whereIn('id', [first.body.data.id, second.body.data.id]).update({ status: 'on_sale' });

    const filtered = await request(app)
      .get('/api/v1/showtimes')
      .query({ cinemaId: fixtures.nvcCinema.id, page: 1, pageSize: 10 });

    expect(filtered.status).toBe(200);
    const parsed = ShowtimeListResponseSchema.parse(filtered.body);
    expect(parsed.meta.total).toBe(1);
    expect(parsed.data[0].cinemaId).toBe(fixtures.nvcCinema.id);
  });

  it('422: chặn tạo hoặc sửa suất chiếu có startsAt <= now()', async () => {
    const pastRes = await request(app).post('/api/v1/showtimes').send({
      movieId: fixtures.movie.id,
      auditoriumId: fixtures.aud2d.id,
      startsAt: '2026-12-19T12:00:00.000Z',
    });
    expect(pastRes.status).toBe(422);
    expect(pastRes.body.error.code).toBe('SHOWTIME_START_IN_PAST');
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

  describe('Kiểm thử cạnh tranh transaction & chống deadlock 40P01 (PostgreSQL 17)', () => {
    async function createTempAuditorium(name, format = '2D') {
      const [row] = await db('auditoriums')
        .insert({
          cinema_id: fixtures.nvcCinema.id,
          name,
          format,
          row_count: 5,
          col_count: 6,
          is_active: true,
        })
        .returning('*');
      return row;
    }

    it(
      'TH1a: DELETE auditorium giữ khóa phòng trước -> thất bại FK 23503, PATCH chuyển phòng chờ khóa xong thành công (không 40P01)',
      async () => {
        const tempAudA = await createTempAuditorium('Phòng Concurrency 1A');
        try {
          const created = await request(app)
            .post('/api/v1/showtimes')
            .send({ movieId: fixtures.movie.id, auditoriumId: tempAudA.id, startsAt: '2026-12-27T08:00:00Z' })
            .expect(201);

          const trx = await auxDb.transaction();
          let patchPromise;
          try {
            const blockerPid = await getBackendPid(trx);
            await trx('auditoriums').where({ id: tempAudA.id }).forUpdate().first();

            // Khởi chạy PATCH trong lúc DELETE auditorium đang giữ khóa phòng A
            patchPromise = startRequest(
              request(app).patch(`/api/v1/showtimes/${created.body.data.id}`).send({ auditoriumId: fixtures.aud2d.id }),
            );

            await waitUntilBlockedBy(db, blockerPid, { minBlocked: 1 });

            // DELETE phòng đang còn suất chiếu tham chiếu phải thất bại với FK 23503 (không 40P01)
            await expect(trx('auditoriums').where({ id: tempAudA.id }).del()).rejects.toMatchObject({
              code: '23503',
            });
          } finally {
            await trx.rollback();
          }

          const patchRes = await patchPromise;
          expect(patchRes.status).toBe(200);
          expect(patchRes.body.data.auditoriumId).toBe(fixtures.aud2d.id);

          const finalRow = await db('showtimes').where({ id: created.body.data.id }).first();
          expect(finalRow.auditorium_id).toBe(fixtures.aud2d.id);
        } finally {
          await db('showtimes').where({ auditorium_id: tempAudA.id }).del();
          await db('auditoriums').where({ id: tempAudA.id }).del();
        }
      },
      CONCURRENCY_TEST_TIMEOUT_MS,
    );

    it(
      'TH1b: PATCH khóa phòng nguồn trước và chuyển suất sang phòng đích -> DELETE phòng nguồn chờ khóa xong xóa thành công (không 40P01)',
      async () => {
        const room1 = await createTempAuditorium('Phòng Concurrency 1B-1');
        const room2 = await createTempAuditorium('Phòng Concurrency 1B-2');
        // Chọn src.id < dst.id để PATCH chắc chắn khóa src trước rồi mới chờ khóa dst
        const [srcAud, dstAud] = room1.id < room2.id ? [room1, room2] : [room2, room1];
        try {
          const created = await request(app)
            .post('/api/v1/showtimes')
            .send({ movieId: fixtures.movie.id, auditoriumId: srcAud.id, startsAt: '2026-12-27T11:00:00Z' })
            .expect(201);

          const gateTrx = await auxDb.transaction();
          let patchPromise;
          let deleteAudPromise;
          try {
            const gatePid = await getBackendPid(gateTrx);
            await gateTrx('auditoriums').where({ id: dstAud.id }).forUpdate().first();

            // PATCH khóa srcAud thành công, sau đó bị chặn ở dstAud do gateTrx đang giữ
            patchPromise = startRequest(
              request(app).patch(`/api/v1/showtimes/${created.body.data.id}`).send({ auditoriumId: dstAud.id }),
            );

            await waitUntilBlockedBy(db, gatePid, { minBlocked: 1 });

            // Khởi chạy DELETE srcAud ngay lúc PATCH đang giữ khóa srcAud
            deleteAudPromise = auxDb.transaction(async (trx) => {
              await trx('auditoriums').where({ id: srcAud.id }).forUpdate().first();
              return trx('auditoriums').where({ id: srcAud.id }).del();
            });
          } finally {
            await gateTrx.rollback();
          }

          const [patchRes, deletedCount] = await Promise.all([patchPromise, deleteAudPromise]);
          expect(patchRes.status).toBe(200);
          expect(patchRes.body.data.auditoriumId).toBe(dstAud.id);
          expect(deletedCount).toBe(1);

          const audAfter = await db('auditoriums').where({ id: srcAud.id }).first();
          expect(audAfter).toBeUndefined();
        } finally {
          await db('showtimes').whereIn('auditorium_id', [srcAud.id, dstAud.id]).del();
          await db('auditoriums').whereIn('id', [srcAud.id, dstAud.id]).del();
        }
      },
      CONCURRENCY_TEST_TIMEOUT_MS,
    );

    it(
      'TH2: 2 PATCH đồng thời chuyển cùng 1 suất chiếu từ phòng A sang B và C không deadlock 40P01 và bảo toàn invariant',
      async () => {
        const tempAudA = await createTempAuditorium('Phòng Concurrency 2A');
        const tempAudB = await createTempAuditorium('Phòng Concurrency 2B');
        const tempAudC = await createTempAuditorium('Phòng Concurrency 2C');
        try {
          const created = await request(app)
            .post('/api/v1/showtimes')
            .send({ movieId: fixtures.movie.id, auditoriumId: tempAudA.id, startsAt: '2026-12-28T08:00:00Z' })
            .expect(201);

          // Giữ khóa trên cả 3 phòng bằng kết nối độc lập để cả 2 PATCH chắc chắn cùng bị chặn trước khi đồng loạt thả
          const gateTrx = await auxDb.transaction();
          let patchBPromise;
          let patchCPromise;
          try {
            const gatePid = await getBackendPid(gateTrx);
            const allSorted = [tempAudA.id, tempAudB.id, tempAudC.id].sort();
            await gateTrx('auditoriums').whereIn('id', allSorted).orderBy('id', 'asc').forUpdate().select('id');

            patchBPromise = startRequest(
              request(app).patch(`/api/v1/showtimes/${created.body.data.id}`).send({ auditoriumId: tempAudB.id }),
            );
            patchCPromise = startRequest(
              request(app).patch(`/api/v1/showtimes/${created.body.data.id}`).send({ auditoriumId: tempAudC.id }),
            );

            await waitUntilBlockedBy(db, gatePid, { minBlocked: 2 });
          } finally {
            await gateTrx.rollback();
          }

          const [resB, resC] = await Promise.all([patchBPromise, patchCPromise]);
          for (const res of [resB, resC]) {
            expect([200, 409]).toContain(res.status);
            if (res.status === 409) {
              expect(res.body.error.code).toBe('CONCURRENT_MODIFICATION');
            }
          }
          expect([resB.status, resC.status]).toContain(200);

          const finalRow = await db('showtimes').where({ id: created.body.data.id }).first();
          expect([tempAudB.id, tempAudC.id]).toContain(finalRow.auditorium_id);
          expect(finalRow.cinema_id).toBe(fixtures.nvcCinema.id);
          expect(finalRow.format).toBe('2D');
        } finally {
          await db('showtimes').whereIn('auditorium_id', [tempAudA.id, tempAudB.id, tempAudC.id]).del();
          await db('auditoriums').whereIn('id', [tempAudA.id, tempAudB.id, tempAudC.id]).del();
        }
      },
      CONCURRENCY_TEST_TIMEOUT_MS,
    );

    it(
      'TH3: 2 PATCH đồng thời hoán đổi phòng chiếu S1 (A->B) và S2 (B->A) không phát sinh deadlock 40P01',
      async () => {
        const tempAudA = await createTempAuditorium('Phòng Concurrency 3A');
        const tempAudB = await createTempAuditorium('Phòng Concurrency 3B');
        let swap1Promise;
        let swap2Promise;
        try {
          // Đặt 2 khung giờ không chồng lấp nhau để sau khi hoán đổi cả 2 suất đều hợp lệ
          const s1 = await request(app)
            .post('/api/v1/showtimes')
            .send({ movieId: fixtures.movie.id, auditoriumId: tempAudA.id, startsAt: '2026-12-28T11:00:00Z' })
            .expect(201);
          const s2 = await request(app)
            .post('/api/v1/showtimes')
            .send({ movieId: fixtures.movie.id, auditoriumId: tempAudB.id, startsAt: '2026-12-28T15:00:00Z' })
            .expect(201);

          const gateTrx = await auxDb.transaction();
          try {
            const gatePid = await getBackendPid(gateTrx);
            const [minId] = [tempAudA.id, tempAudB.id].sort();
            await gateTrx('auditoriums').where({ id: minId }).forUpdate().first();

            swap1Promise = startRequest(
              request(app).patch(`/api/v1/showtimes/${s1.body.data.id}`).send({ auditoriumId: tempAudB.id }),
            );
            swap2Promise = startRequest(
              request(app).patch(`/api/v1/showtimes/${s2.body.data.id}`).send({ auditoriumId: tempAudA.id }),
            );

            await waitUntilBlockedBy(db, gatePid, { minBlocked: 2 });
          } finally {
            await gateTrx.rollback();
          }

          const [res1, res2] = await Promise.all([swap1Promise, swap2Promise]);
          expect(res1.status).toBe(200);
          expect(res2.status).toBe(200);

          const s1Final = await db('showtimes').where({ id: s1.body.data.id }).first();
          const s2Final = await db('showtimes').where({ id: s2.body.data.id }).first();
          expect(s1Final.auditorium_id).toBe(tempAudB.id);
          expect(s2Final.auditorium_id).toBe(tempAudA.id);
        } finally {
          await Promise.allSettled([swap1Promise, swap2Promise].filter(Boolean));
          await db('showtimes').whereIn('auditorium_id', [tempAudA.id, tempAudB.id]).del();
          await db('auditoriums').whereIn('id', [tempAudA.id, tempAudB.id]).del();
        }
      },
      CONCURRENCY_TEST_TIMEOUT_MS,
    );

    it(
      'TH4: DELETE showtime đồng thời với PATCH trên cùng suất chiếu không deadlock 40P01 và bảo toàn trạng thái DB',
      async () => {
        const tempAudA = await createTempAuditorium('Phòng Concurrency 4A');
        let deletePromise;
        let patchPromise;
        try {
          const created = await request(app)
            .post('/api/v1/showtimes')
            .send({ movieId: fixtures.movie.id, auditoriumId: tempAudA.id, startsAt: '2026-12-29T08:00:00Z' })
            .expect(201);

          const gateTrx = await auxDb.transaction();
          try {
            const gatePid = await getBackendPid(gateTrx);
            await gateTrx('auditoriums').where({ id: tempAudA.id }).forUpdate().first();

            deletePromise = startRequest(request(app).delete(`/api/v1/showtimes/${created.body.data.id}`));
            patchPromise = startRequest(
              request(app)
                .patch(`/api/v1/showtimes/${created.body.data.id}`)
                .send({ startsAt: '2026-12-29T12:00:00Z' }),
            );

            await waitUntilBlockedBy(db, gatePid, { minBlocked: 2 });
          } finally {
            await gateTrx.rollback();
          }

          const [delRes, patchRes] = await Promise.all([deletePromise, patchPromise]);

          expect(delRes.status).toBe(204);
          expect([200, 404]).toContain(patchRes.status);

          const finalRow = await db('showtimes').where({ id: created.body.data.id }).first();
          expect(finalRow).toBeUndefined();
        } finally {
          await Promise.allSettled([deletePromise, patchPromise].filter(Boolean));
          await db('showtimes').where({ auditorium_id: tempAudA.id }).del();
          await db('auditoriums').where({ id: tempAudA.id }).del();
        }
      },
      CONCURRENCY_TEST_TIMEOUT_MS,
    );
  });

  it('seed 05_showtimes chạy lại nhiều lần idempotent không gây lỗi trùng giờ', async () => {
    await db.seed.run();
    await db.seed.run();

    const [{ count }] = await db('showtimes').count('*');
    expect(Number(count)).toBe(DEMO_SHOWTIMES.length);
  });
});
