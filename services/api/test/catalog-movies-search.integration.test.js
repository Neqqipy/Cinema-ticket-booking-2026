import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovieAutocompleteResponseSchema, MovieListResponseSchema } from '@cinema/shared-schemas/catalog';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { HttpError } from '../src/http/errors.js';
import { createGenresService } from '../src/modules/catalog/genres.service.js';
import { createMoviesService } from '../src/modules/catalog/movies.service.js';

/**
 * Kiểm thử tích hợp Genres, Movies, Autocomplete & Search trên PostgreSQL 17 thật
 * (CI hoặc máy local cấp `TEST_CORE_DATABASE_URL` trỏ tới DB test chuyên dụng).
 *
 * Lưu ý phạm vi:
 * - Bảng `showtimes` (TV4 Issue #17) chưa merge trên `main`; `search()` trả `showtimeFilterApplied: false`.
 * - JWT/RBAC thật (TV1 #14/#25) chưa có trên `main`; test dùng DI guard giả lập cho kiểm thử route.
 */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;

function testAdminGuard(req, _res, next) {
  const auth = req.headers.authorization;
  if (!auth) return next(new HttpError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập'));
  if (auth !== 'Bearer admin-test-token') {
    return next(new HttpError(403, 'FORBIDDEN', 'Chỉ Admin mới có quyền thực hiện'));
  }
  return next();
}

describe.skipIf(!DB_URL)('Genres, Movies & Search API integration (PostgreSQL 17)', () => {
  let db;
  let app;

  beforeAll(() => {
    db = createDb(DB_URL, { pool: { max: 4 } });
    vi.stubEnv('BCRYPT_ROUNDS', '4');
    app = createApp({
      genresService: createGenresService({ db }),
      moviesService: createMoviesService({ db }),
      requireAdmin: testAdminGuard,
    });
  });

  beforeEach(async () => {
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('vòng đời CRUD Genres & Movies, bảo toàn trường default và movie_genres khi PATCH 1 trường, chặn xóa genre đang dùng (409)', async () => {
    // 1. Tạo thể loại mới
    const createdGenre = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', 'Bearer admin-test-token')
      .send({ name: 'Tài liệu khoa học', slug: 'tai-lieu-khoa-hoc' });
    expect(createdGenre.status).toBe(201);
    const genreId = createdGenre.body.data.id;

    // Trùng slug/name thể loại -> 409 GENRE_CONFLICT
    const dupGenre = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', 'Bearer admin-test-token')
      .send({ name: 'Tài liệu khoa học', slug: 'tai-lieu-khac' });
    expect(dupGenre.status).toBe(409);
    expect(dupGenre.body.error.code).toBe('GENRE_CONFLICT');

    // 2. Tạo phim gắn thể loại vừa tạo với các trường khác giá trị default
    const createdMovie = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        title: 'Hành Trình Vũ Trụ 2026',
        slug: 'hanh-trinh-vu-tru-2026',
        description: 'Mô tả gốc không được ghi đè',
        director: 'Nguyễn Đạo Diễn',
        durationMinutes: 142,
        releaseDate: '2026-12-20',
        ageRating: 'T16',
        language: 'Tiếng Anh - Phụ đề Việt',
        status: 'now_showing',
        genreIds: [genreId],
      });
    expect(createdMovie.status).toBe(201);
    const movieId = createdMovie.body.data.id;
    expect(createdMovie.body.data.genres).toHaveLength(1);
    expect(createdMovie.body.data.genres[0].id).toBe(genreId);

    // 3. PATCH {} -> 422
    const emptyPatch = await request(app)
      .patch(`/api/v1/movies/${movieId}`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({});
    expect(emptyPatch.status).toBe(422);

    // 4. PATCH chỉ đổi `title` -> KHÔNG ghi đè description/ageRating/language/status và KHÔNG xóa movie_genres
    const patchTitle = await request(app)
      .patch(`/api/v1/movies/${movieId}`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({ title: 'Hành Trình Vũ Trụ 2026 (Bản Đặc Biệt)' });
    expect(patchTitle.status).toBe(200);
    expect(patchTitle.body.data).toMatchObject({
      title: 'Hành Trình Vũ Trụ 2026 (Bản Đặc Biệt)',
      description: 'Mô tả gốc không được ghi đè',
      ageRating: 'T16',
      language: 'Tiếng Anh - Phụ đề Việt',
      status: 'now_showing',
    });
    expect(patchTitle.body.data.genres).toHaveLength(1);
    expect(patchTitle.body.data.genres[0].id).toBe(genreId);

    // 5. Xóa genre đang được gắn cho phim -> 409 GENRE_IN_USE (không văng 500)
    const deleteUsedGenre = await request(app)
      .delete(`/api/v1/genres/${genreId}`)
      .set('Authorization', 'Bearer admin-test-token');
    expect(deleteUsedGenre.status).toBe(409);
    expect(deleteUsedGenre.body.error.code).toBe('GENRE_IN_USE');

    // 6. PATCH truyền `genreIds: []` -> xóa sạch toàn bộ quan hệ `movie_genres` nhưng giữ nguyên metadata phim
    const clearGenres = await request(app)
      .patch(`/api/v1/movies/${movieId}`)
      .set('Authorization', 'Bearer admin-test-token')
      .send({ genreIds: [] });
    expect(clearGenres.status).toBe(200);
    expect(clearGenres.body.data.genres).toEqual([]);
    expect(clearGenres.body.data.description).toBe('Mô tả gốc không được ghi đè');
    const [{ count: linksAfterClear }] = await db('movie_genres').where({ movie_id: movieId }).count('*');
    expect(Number(linksAfterClear)).toBe(0);

    // 7. Xóa phim -> 204, sau đó xóa genre (đã hết liên kết) -> 204
    const deleteMovie = await request(app)
      .delete(`/api/v1/movies/${movieId}`)
      .set('Authorization', 'Bearer admin-test-token');
    expect(deleteMovie.status).toBe(204);

    const deleteFreeGenre = await request(app)
      .delete(`/api/v1/genres/${genreId}`)
      .set('Authorization', 'Bearer admin-test-token');
    expect(deleteFreeGenre.status).toBe(204);
  });

  it('xử lý an toàn cạnh tranh đồng thời PATCH movie × DELETE movie và POST/PATCH movie × DELETE genre (không 500, không dữ liệu mồ côi)', async () => {
    // 1. PATCH movie song song với DELETE movie
    const createdMovie = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        title: 'Phim Cạnh Tranh 1',
        slug: 'phim-canh-tranh-1',
        durationMinutes: 110,
      });
    expect(createdMovie.status).toBe(201);
    const movieId = createdMovie.body.data.id;

    const [patchRes, deleteMovieRes] = await Promise.all([
      request(app)
        .patch(`/api/v1/movies/${movieId}`)
        .set('Authorization', 'Bearer admin-test-token')
        .send({ title: 'Phim Đã Đổi Tên' }),
      request(app).delete(`/api/v1/movies/${movieId}`).set('Authorization', 'Bearer admin-test-token'),
    ]);

    expect(deleteMovieRes.status).toBe(204);
    expect([200, 404]).toContain(patchRes.status);
    expect(patchRes.status).not.toBe(500);
    const remainingMovie = await db('movies').where({ id: movieId }).first();
    expect(remainingMovie).toBeUndefined();

    // 2. POST movie (gán genreId) song song với DELETE genre
    const createdGenre = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', 'Bearer admin-test-token')
      .send({ name: 'Thể Loại Cạnh Tranh', slug: 'the-loai-canh-tranh' });
    expect(createdGenre.status).toBe(201);
    const genreId = createdGenre.body.data.id;

    const [postMovieRes, deleteGenreRes] = await Promise.all([
      request(app)
        .post('/api/v1/movies')
        .set('Authorization', 'Bearer admin-test-token')
        .send({
          title: 'Phim Cạnh Tranh Genre',
          slug: 'phim-canh-tranh-genre',
          durationMinutes: 95,
          genreIds: [genreId],
        }),
      request(app).delete(`/api/v1/genres/${genreId}`).set('Authorization', 'Bearer admin-test-token'),
    ]);

    expect([201, 404]).toContain(postMovieRes.status);
    expect([204, 409]).toContain(deleteGenreRes.status);
    expect(postMovieRes.status).not.toBe(500);
    expect(deleteGenreRes.status).not.toBe(500);

    // Xác minh toàn vẹn cuối cùng: nếu POST thành công thì DELETE phải bị 409 và genre còn tồn tại; nếu DELETE 204 thì POST phải 404 và không có movie_genres mồ côi
    if (postMovieRes.status === 201) {
      expect(deleteGenreRes.status).toBe(409);
      const genreExists = await db('genres').where({ id: genreId }).first();
      expect(genreExists).toBeTruthy();
    } else {
      expect(deleteGenreRes.status).toBe(204);
      const [{ count: orphanLinks }] = await db('movie_genres').where({ genre_id: genreId }).count('*');
      expect(Number(orphanLinks)).toBe(0);
    }
  });

  it('autocomplete & search an toàn với SQL injection, escape wildcard và trả metadata timezone Asia/Ho_Chi_Minh', async () => {
    const sampleMovie = await db('movies').orderBy('id').first();
    expect(sampleMovie).toBeTruthy();

    // 1. Prefix autocomplete trả khớp phim thật
    const prefix = sampleMovie.title.slice(0, 4);
    const acRes = await request(app).get(`/api/v1/movies/autocomplete?q=${encodeURIComponent(prefix)}&limit=5`);
    expect(acRes.status).toBe(200);
    expect(MovieAutocompleteResponseSchema.safeParse(acRes.body).success).toBe(true);
    expect(acRes.body.data.some((m) => m.id === sampleMovie.id)).toBe(true);

    // 2. SQL injection `' OR 1=1 --` không lỗi SQL và không trả dữ liệu ngoài điều kiện
    const sqliAc = await request(app).get(`/api/v1/movies/autocomplete?q=${encodeURIComponent("' OR 1=1 --")}`);
    expect(sqliAc.status).toBe(200);
    expect(sqliAc.body.data).toEqual([]);

    const sqliSearch = await request(app).get(`/api/v1/movies/search?q=${encodeURIComponent("' OR 1=1 --")}`);
    expect(sqliSearch.status).toBe(200);
    expect(sqliSearch.body.data).toEqual([]);

    // 3. Ký tự wildcard `%` bị escape đúng, không match toàn bộ bảng
    const wildcardAc = await request(app).get(`/api/v1/movies/autocomplete?q=${encodeURIComponent('%')}`);
    expect(wildcardAc.status).toBe(200);
    expect(wildcardAc.body.data).toEqual([]);

    // 4. Search đa tiêu chí trả metadata timezone và showtimeFilterApplied: false
    const searchRes = await request(app).get(
      `/api/v1/movies/search?status=${sampleMovie.status}&date=2026-12-22&format=2D&page=1&pageSize=10&sort=-releaseDate`,
    );
    expect(searchRes.status).toBe(200);
    expect(MovieListResponseSchema.safeParse(searchRes.body).success).toBe(true);
    expect(searchRes.body.meta.timezone).toBe('Asia/Ho_Chi_Minh');
    expect(searchRes.body.meta.showtimeFilterApplied).toBe(false);
  });

  it('xác minh trực tiếp SQLSTATE và tên ràng buộc PostgreSQL của genres, movies và movie_genres (FB-007)', async () => {
    const existingGenre = await db('genres').orderBy('id').first();
    const existingMovie = await db('movies').orderBy('id').first();
    expect(existingGenre).toBeTruthy();
    expect(existingMovie).toBeTruthy();

    // 1. 23505 uq_genres_name
    await expect(
      db('genres').insert({
        name: existingGenre.name,
        slug: 'slug-hoan-toan-moi',
      }),
    ).rejects.toMatchObject({
      code: '23505',
      constraint: 'uq_genres_name',
    });

    // 2. 23505 uq_genres_slug
    await expect(
      db('genres').insert({
        name: 'Tên Thể Loại Hoàn Toàn Mới',
        slug: existingGenre.slug,
      }),
    ).rejects.toMatchObject({
      code: '23505',
      constraint: 'uq_genres_slug',
    });

    // 3. 23505 uq_movies_slug
    await expect(
      db('movies').insert({
        title: 'Phim Trùng Slug',
        slug: existingMovie.slug,
        duration_minutes: 100,
      }),
    ).rejects.toMatchObject({
      code: '23505',
      constraint: 'uq_movies_slug',
    });

    // 4. 23503 fk_movie_genres_genre_id (ON DELETE RESTRICT)
    const linkedGenre = await db('movie_genres').first('genre_id');
    expect(linkedGenre).toBeTruthy();
    await expect(db('genres').where({ id: linkedGenre.genre_id }).del()).rejects.toMatchObject({
      code: '23503',
      constraint: 'fk_movie_genres_genre_id',
    });

    // 5. 23514 ck_movies_duration
    await expect(
      db('movies').insert({
        title: 'Phim Thời Lượng Âm',
        slug: 'phim-thoi-luong-am',
        duration_minutes: 0,
      }),
    ).rejects.toMatchObject({
      code: '23514',
      constraint: 'ck_movies_duration',
    });
  });

  it('giữ nguyên ngày releaseDate YYYY-MM-DD, ưu tiên prefix trong autocomplete và đặt release_date NULL ở cuối khi sắp xếp giảm dần', async () => {
    const suffix = Date.now().toString().slice(-5);
    const token = `Zeta${suffix}`;

    const mPrefix = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        title: `${token} Đầu Tiên`,
        slug: `zeta-prefix-${suffix}`,
        durationMinutes: 110,
        releaseDate: '2026-12-20',
        status: 'now_showing',
      });
    expect(mPrefix.status).toBe(201);
    expect(mPrefix.body.data.releaseDate).toBe('2026-12-20');

    const mSub = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        title: `Siêu Phẩm ${token} Giữa Chuỗi`,
        slug: `zeta-sub-${suffix}`,
        durationMinutes: 115,
        releaseDate: '2026-12-25',
        status: 'now_showing',
      });
    expect(mSub.status).toBe(201);

    const mNullDate = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer admin-test-token')
      .send({
        title: `Phim Chưa Có Ngày ${token}`,
        slug: `zeta-null-${suffix}`,
        durationMinutes: 95,
        releaseDate: null,
        status: 'coming_soon',
      });
    expect(mNullDate.status).toBe(201);
    expect(mNullDate.body.data.releaseDate).toBeNull();

    // Prefix phải đứng trước substring dù phim substring có ngày phát hành mới hơn
    const ac = await request(app).get(`/api/v1/movies/autocomplete?q=${encodeURIComponent(token)}&limit=5`);
    expect(ac.status).toBe(200);
    const acSlugs = ac.body.data.map((m) => m.slug);
    expect(acSlugs[0]).toBe(`zeta-prefix-${suffix}`);
    expect(acSlugs).toContain(`zeta-sub-${suffix}`);

    // Sắp xếp -releaseDate phải đẩy phim releaseDate = null xuống cuối (NULLS LAST)
    const listDesc = await request(app).get(`/api/v1/movies?q=${encodeURIComponent(token)}&sort=-releaseDate`);
    expect(listDesc.status).toBe(200);
    const orderedSlugs = listDesc.body.data.map((m) => m.slug);
    expect(orderedSlugs[orderedSlugs.length - 1]).toBe(`zeta-null-${suffix}`);
    expect(orderedSlugs.indexOf(`zeta-sub-${suffix}`)).toBeLessThan(orderedSlugs.indexOf(`zeta-prefix-${suffix}`));
  });
});
