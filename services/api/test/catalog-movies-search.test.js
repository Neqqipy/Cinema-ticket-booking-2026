import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import {
  CATALOG_SLUG_REGEX,
  GenreListResponseSchema,
  MovieAutocompleteResponseSchema,
  MovieListResponseSchema,
  UpdateGenreBodySchema,
  UpdateMovieBodySchema,
} from '@cinema/shared-schemas/catalog';
import { createApp } from '../src/app.js';
import { authenticate } from '../src/http/authenticate.js';
import { HttpError } from '../src/http/errors.js';
import { formatDateOnly } from '../src/modules/catalog/catalog.dto.js';
import { createAdminGuard } from '../src/modules/catalog/catalog.http.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';
import { escapeLikePattern } from '../src/modules/catalog/catalog.http.js';

const GENRE_ID = '44444444-4444-4444-8444-444444444401';
const MOVIE_ID = '55555555-5555-4555-8555-555555555501';

const SAMPLE_GENRE = {
  id: GENRE_ID,
  name: 'Hành động',
  slug: 'hanh-dong',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const SAMPLE_MOVIE = {
  id: MOVIE_ID,
  title: 'Lật Mặt 8: Vòng Tay Nắng',
  slug: 'lat-mat-8-vong-tay-nang',
  description: 'Bộ phim gia đình cảm động',
  director: 'Lý Hải',
  castMembers: 'Đoàn Thế Vinh, Hồng Thu',
  durationMinutes: 135,
  releaseDate: '2026-12-18',
  ageRating: 'T13',
  language: 'Tiếng Việt',
  posterUrl: '/images/posters/lat-mat-8.jpg',
  bannerUrl: null,
  trailerUrl: null,
  status: 'now_showing',
  genres: [SAMPLE_GENRE],
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

function makeAdminGuard() {
  return (req, _res, next) => {
    const auth = req.headers.authorization;
    if (!auth) return next(new HttpError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập'));
    if (auth !== 'Bearer admin-token') {
      return next(new HttpError(403, 'FORBIDDEN', 'Chỉ Admin mới có quyền thực hiện'));
    }
    return next();
  };
}

describe('Catalog Zod schemas & helpers (unit)', () => {
  it('CATALOG_SLUG_REGEX chấp nhận slug hợp lệ và từ chối slug sai định dạng', () => {
    expect(CATALOG_SLUG_REGEX.test('avatar')).toBe(true);
    expect(CATALOG_SLUG_REGEX.test('avatar-2')).toBe(true);
    expect(CATALOG_SLUG_REGEX.test('lat-mat-8-vong-tay-nang')).toBe(true);
    expect(CATALOG_SLUG_REGEX.test('-avatar')).toBe(false);
    expect(CATALOG_SLUG_REGEX.test('avatar-')).toBe(false);
    expect(CATALOG_SLUG_REGEX.test('avatar--2')).toBe(false);
    expect(CATALOG_SLUG_REGEX.test('avatar*')).toBe(false);
  });

  it('UpdateMovieBodySchema từ chối {} và không tự chèn default cho description/ageRating/language/status/genreIds', () => {
    expect(UpdateMovieBodySchema.safeParse({}).success).toBe(false);

    const parsed = UpdateMovieBodySchema.parse({ title: 'Tên phim mới' });
    expect(parsed).toEqual({ title: 'Tên phim mới' });
    expect('description' in parsed).toBe(false);
    expect('ageRating' in parsed).toBe(false);
    expect('language' in parsed).toBe(false);
    expect('status' in parsed).toBe(false);
    expect('genreIds' in parsed).toBe(false);
  });

  it('UpdateGenreBodySchema từ chối {} và chấp nhận cập nhật 1 trường', () => {
    expect(UpdateGenreBodySchema.safeParse({}).success).toBe(false);
    expect(UpdateGenreBodySchema.parse({ name: 'Phiêu lưu' })).toEqual({ name: 'Phiêu lưu' });
  });

  it('escapeLikePattern escape an toàn ký tự wildcard %, _ và \\', () => {
    expect(escapeLikePattern('100%_test\\path')).toBe('100\\%\\_test\\\\path');
  });
});

describe('Genres & Movies Catalog API (Supertest)', () => {
  function buildMocks() {
    const genresService = {
      list: vi.fn().mockResolvedValue({
        data: [SAMPLE_GENRE],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }),
      getById: vi.fn().mockResolvedValue(SAMPLE_GENRE),
      create: vi.fn().mockResolvedValue(SAMPLE_GENRE),
      update: vi.fn().mockResolvedValue({ ...SAMPLE_GENRE, name: 'Hành động mới' }),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    const moviesService = {
      list: vi.fn().mockResolvedValue({
        data: [SAMPLE_MOVIE],
        meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }),
      autocomplete: vi.fn().mockResolvedValue({
        data: [
          {
            id: MOVIE_ID,
            title: SAMPLE_MOVIE.title,
            slug: SAMPLE_MOVIE.slug,
            posterUrl: SAMPLE_MOVIE.posterUrl,
            ageRating: SAMPLE_MOVIE.ageRating,
            status: SAMPLE_MOVIE.status,
            durationMinutes: SAMPLE_MOVIE.durationMinutes,
          },
        ],
      }),
      search: vi.fn().mockResolvedValue({
        data: [SAMPLE_MOVIE],
        meta: {
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1,
          timezone: 'Asia/Ho_Chi_Minh',
          showtimeFilterApplied: false,
        },
      }),
      getByIdOrSlug: vi.fn().mockResolvedValue(SAMPLE_MOVIE),
      create: vi.fn().mockResolvedValue(SAMPLE_MOVIE),
      update: vi.fn().mockResolvedValue({ ...SAMPLE_MOVIE, title: 'Tên phim mới' }),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    return { genresService, moviesService };
  }

  it('fail-closed trả 401 khi không inject requireAdmin và không có req.auth/req.user trên route ghi', async () => {
    const { genresService, moviesService } = buildMocks();
    const app = createApp({ genresService, moviesService });

    const postGenre = await request(app).post('/api/v1/genres').send({ name: 'Tâm lý', slug: 'tam-ly' });
    expect(postGenre.status).toBe(401);
    expect(postGenre.body.error.code).toBe('UNAUTHORIZED');
    expect(genresService.create).not.toHaveBeenCalled();

    const postMovie = await request(app).post('/api/v1/movies').send({
      title: 'Phim Test',
      slug: 'phim-test',
      durationMinutes: 100,
    });
    expect(postMovie.status).toBe(401);
    expect(moviesService.create).not.toHaveBeenCalled();
  });

  it('Genres CRUD kiểm tra 200/201/204, 401/403, 409 GENRE_CONFLICT / GENRE_IN_USE và 422', async () => {
    const { genresService, moviesService } = buildMocks();
    const app = createApp({ genresService, moviesService, requireAdmin: makeAdminGuard() });

    const listRes = await request(app).get('/api/v1/genres?page=1&pageSize=20&sort=name');
    expect(listRes.status).toBe(200);
    expect(GenreListResponseSchema.safeParse(listRes.body).success).toBe(true);

    const badSize = await request(app).get('/api/v1/genres?pageSize=200');
    expect(badSize.status).toBe(422);

    const badSort = await request(app).get("/api/v1/genres?sort=name';DROP TABLE genres;--");
    expect(badSort.status).toBe(422);

    const unauth = await request(app).post('/api/v1/genres').send({ name: 'Hành động', slug: 'hanh-dong' });
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', 'Bearer customer-token')
      .send({ name: 'Hành động', slug: 'hanh-dong' });
    expect(forbidden.status).toBe(403);

    genresService.create.mockRejectedValueOnce(new HttpError(409, 'GENRE_CONFLICT', 'Trùng tên hoặc slug'));
    const conflict = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', 'Bearer admin-token')
      .send({ name: 'Hành động', slug: 'hanh-dong' });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('GENRE_CONFLICT');

    const created = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', 'Bearer admin-token')
      .send({ name: 'Hành động', slug: 'hanh-dong' });
    expect(created.status).toBe(201);

    const emptyPatch = await request(app)
      .patch(`/api/v1/genres/${GENRE_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({});
    expect(emptyPatch.status).toBe(422);

    genresService.remove.mockRejectedValueOnce(
      new HttpError(409, 'GENRE_IN_USE', 'Không thể xóa thể loại đang được gán cho phim'),
    );
    const inUse = await request(app).delete(`/api/v1/genres/${GENRE_ID}`).set('Authorization', 'Bearer admin-token');
    expect(inUse.status).toBe(409);
    expect(inUse.body.error.code).toBe('GENRE_IN_USE');

    const deleted = await request(app).delete(`/api/v1/genres/${GENRE_ID}`).set('Authorization', 'Bearer admin-token');
    expect(deleted.status).toBe(204);
  });

  it('Movies PATCH từ chối {} (422) và chỉ gửi { title } không truyền kèm default hay genreIds', async () => {
    const { genresService, moviesService } = buildMocks();
    const app = createApp({ genresService, moviesService, requireAdmin: makeAdminGuard() });

    const empty = await request(app)
      .patch(`/api/v1/movies/${MOVIE_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({});
    expect(empty.status).toBe(422);
    expect(moviesService.update).not.toHaveBeenCalled();

    const patchTitle = await request(app)
      .patch(`/api/v1/movies/${MOVIE_ID}`)
      .set('Authorization', 'Bearer admin-token')
      .send({ title: 'Tên phim mới' });
    expect(patchTitle.status).toBe(200);
    expect(moviesService.update).toHaveBeenCalledWith(MOVIE_ID, { title: 'Tên phim mới' });
  });

  it('Movies CRUD kiểm tra 401/403/404/409/422 và 201/204', async () => {
    const { genresService, moviesService } = buildMocks();
    const app = createApp({ genresService, moviesService, requireAdmin: makeAdminGuard() });

    const createPayload = {
      title: 'Lật Mặt 8: Vòng Tay Nắng',
      slug: 'lat-mat-8-vong-tay-nang',
      durationMinutes: 135,
      genreIds: [GENRE_ID],
    };

    const unauth = await request(app).post('/api/v1/movies').send(createPayload);
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer staff-token')
      .send(createPayload);
    expect(forbidden.status).toBe(403);

    moviesService.create.mockRejectedValueOnce(new HttpError(409, 'MOVIE_SLUG_CONFLICT', 'Slug phim đã tồn tại'));
    const dupSlug = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer admin-token')
      .send(createPayload);
    expect(dupSlug.status).toBe(409);
    expect(dupSlug.body.error.code).toBe('MOVIE_SLUG_CONFLICT');

    const created = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer admin-token')
      .send(createPayload);
    expect(created.status).toBe(201);

    const bySlug = await request(app).get('/api/v1/movies/lat-mat-8-vong-tay-nang');
    expect(bySlug.status).toBe(200);
    expect(moviesService.getByIdOrSlug).toHaveBeenCalledWith('lat-mat-8-vong-tay-nang');

    const del = await request(app).delete(`/api/v1/movies/${MOVIE_ID}`).set('Authorization', 'Bearer admin-token');
    expect(del.status).toBe(204);
  });

  it('GET /api/v1/movies/autocomplete khớp schema và chuyển an toàn chuỗi SQL injection', async () => {
    const { genresService, moviesService } = buildMocks();
    const app = createApp({ genresService, moviesService, requireAdmin: makeAdminGuard() });

    const ok = await request(app).get('/api/v1/movies/autocomplete?q=L%E1%BA%ADt&limit=5');
    expect(ok.status).toBe(200);
    expect(MovieAutocompleteResponseSchema.safeParse(ok.body).success).toBe(true);
    expect(moviesService.autocomplete).toHaveBeenCalledWith({ q: 'Lật', limit: 5 });

    moviesService.autocomplete.mockResolvedValueOnce({ data: [] });
    const sqli = await request(app).get(`/api/v1/movies/autocomplete?q=${encodeURIComponent("' OR 1=1 --")}`);
    expect(sqli.status).toBe(200);
    expect(sqli.body.data).toEqual([]);
    expect(moviesService.autocomplete).toHaveBeenLastCalledWith({ q: "' OR 1=1 --", limit: 8 });

    const emptyQ = await request(app).get('/api/v1/movies/autocomplete');
    expect(emptyQ.status).toBe(422);
  });

  it('GET /api/v1/movies/search trả timezone Asia/Ho_Chi_Minh, showtimeFilterApplied: false và chặn pageSize > 100 / sort lạ', async () => {
    const { genresService, moviesService } = buildMocks();
    const app = createApp({ genresService, moviesService, requireAdmin: makeAdminGuard() });

    const ok = await request(app).get(
      `/api/v1/movies/search?q=L%E1%BA%ADt&genreId=${GENRE_ID}&status=now_showing&format=IMAX&date=2026-12-22&timeSlot=evening&page=1&pageSize=20&sort=-releaseDate`,
    );
    expect(ok.status).toBe(200);
    expect(MovieListResponseSchema.safeParse(ok.body).success).toBe(true);
    expect(ok.body.meta.timezone).toBe('Asia/Ho_Chi_Minh');
    expect(ok.body.meta.showtimeFilterApplied).toBe(false);

    const badSize = await request(app).get('/api/v1/movies/search?pageSize=101');
    expect(badSize.status).toBe(422);

    const badSort = await request(app).get('/api/v1/movies/search?sort=invalid_col');
    expect(badSort.status).toBe(422);

    const badDate = await request(app).get('/api/v1/movies/search?date=22-12-2026');
    expect(badDate.status).toBe(422);

    const impossibleDate = await request(app).get('/api/v1/movies/search?date=2026-02-31');
    expect(impossibleDate.status).toBe(422);
  });

  it('từ chối ngày lịch không tồn tại (2026-02-31), URL độc hại (javascript:/data:/rỗng) và genreIds > 20 với 422; formatDateOnly không lệch ngày UTC', async () => {
    const { genresService, moviesService } = buildMocks();
    const app = createApp({ genresService, moviesService, requireAdmin: makeAdminGuard() });

    const basePayload = {
      title: 'Phim Kiểm Thử',
      slug: 'phim-kiem-thu',
      durationMinutes: 120,
    };

    const badReleaseDate = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer admin-token')
      .send({ ...basePayload, releaseDate: '2026-02-31' });
    expect(badReleaseDate.status).toBe(422);

    for (const badUrl of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', '//evil.com/a.jpg', '']) {
      const resPoster = await request(app)
        .post('/api/v1/movies')
        .set('Authorization', 'Bearer admin-token')
        .send({ ...basePayload, posterUrl: badUrl });
      expect(resPoster.status).toBe(422);
    }

    const tooManyGenres = Array.from(
      { length: 21 },
      (_, i) => `44444444-4444-4444-8444-${String(i + 1).padStart(12, '0')}`,
    );
    const resGenres = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', 'Bearer admin-token')
      .send({ ...basePayload, genreIds: tooManyGenres });
    expect(resGenres.status).toBe(422);

    expect(formatDateOnly(new Date(2026, 11, 20))).toBe('2026-12-20');
    expect(formatDateOnly('2026-12-20')).toBe('2026-12-20');
    expect(formatDateOnly(null)).toBeNull();
  });

  it('xác thực JWT thật qua authenticate(accessTokens) + createAdminGuard() trên genres & movies (401/403/201/200/204)', async () => {
    const accessTokens = createAccessTokenService({
      secret: 'test-jwt-secret-key-for-catalog-pr75-min-32-bytes',
      issuer: 'cinema-api-test',
      audience: 'cinema-web-test',
    });
    const { genresService, moviesService } = buildMocks();
    const app = createApp({
      genresService,
      moviesService,
      requireAdmin: [authenticate(accessTokens), createAdminGuard()],
    });

    const staffToken = await accessTokens.sign({
      id: '99999999-9999-4999-8999-999999999901',
      role: 'staff',
      cinema_id: null,
    });
    const adminToken = await accessTokens.sign({
      id: '99999999-9999-4999-8999-999999999902',
      role: 'admin',
      cinema_id: null,
    });

    const pubGenres = await request(app).get('/api/v1/genres');
    expect(pubGenres.status).toBe(200);

    const noToken = await request(app).post('/api/v1/genres').send({ name: 'Hài', slug: 'hai' });
    expect(noToken.status).toBe(401);
    expect(noToken.body.error.code).toBe('AUTH_REQUIRED');
    expect(noToken.headers['www-authenticate']).toContain('Bearer');

    const forbidden = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ name: 'Hài', slug: 'hai' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const okCreateGenre = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Hài', slug: 'hai' });
    expect(okCreateGenre.status).toBe(201);

    const okPatchMovie = await request(app)
      .patch(`/api/v1/movies/${MOVIE_ID}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Tên Mới JWT' });
    expect(okPatchMovie.status).toBe(200);

    const okDeleteMovie = await request(app)
      .delete(`/api/v1/movies/${MOVIE_ID}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(okDeleteMovie.status).toBe(204);
  });
});
