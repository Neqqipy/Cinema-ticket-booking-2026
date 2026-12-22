import { HttpError } from '../../http/errors.js';
import { toGenreDto, toMovieAutocompleteDto, toMovieDto } from './catalog.dto.js';
import { buildPaginationMeta, escapeLikePattern, isPgError, resolveSort } from './catalog.http.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';

const MOVIE_SORT_COLUMNS = Object.freeze({
  title: 'movies.title',
  releaseDate: 'movies.release_date',
  durationMinutes: 'movies.duration_minutes',
  createdAt: 'movies.created_at',
});

const DEFAULT_SORT = Object.freeze({ column: 'movies.release_date', direction: 'desc' });

/** Nạp danh sách thể loại theo lô cho nhiều phim (tránh N+1 query). */
async function attachGenresToMovies(db, movieRows) {
  if (movieRows.length === 0) return [];
  const movieIds = movieRows.map((m) => m.id);
  const links = await db('movie_genres')
    .join('genres', 'genres.id', 'movie_genres.genre_id')
    .whereIn('movie_genres.movie_id', movieIds)
    .select('movie_genres.movie_id', 'genres.*')
    .orderBy('genres.name', 'asc');

  const byMovieId = new Map();
  for (const row of links) {
    if (!byMovieId.has(row.movie_id)) byMovieId.set(row.movie_id, []);
    byMovieId.get(row.movie_id).push(toGenreDto(row));
  }

  return movieRows.map((m) => toMovieDto(m, byMovieId.get(m.id) ?? []));
}

/**
 * Dịch vụ CRUD Phim (`movies`), liên kết `movie_genres`, autocomplete và tìm kiếm đa tiêu chí.
 *
 * Lưu ý thiết kế tìm kiếm (FB-010):
 * - Chỉ mục `idx_movies_title_lower` (`lower(title) varchar_pattern_ops`) tối ưu cho truy vấn tiền tố (`prefix%`).
 * - Truy vấn chuỗi con (`%substring%`) dùng `LIKE`/`ILIKE` tham số hóa có escape wildcard (`ESCAPE '\'`).
 * - Tìm kiếm tiếng Việt không dấu (`unaccent` + chiến lược chuẩn hóa/chỉ mục phù hợp) là giới hạn đã ghi nhận
 *   và sẽ được đánh giá mở rộng ở Issue #45 (không mặc định `pg_trgm` tự xử lý không dấu).
 * - Lọc suất chiếu thực tế theo `cinemaId`/`date`/`format`/`timeSlot` phụ thuộc bảng `showtimes` (TV4 Issue #17)
 *   chưa merge trên `main`; `search()` trả rõ `meta.showtimeFilterApplied: false` và `meta.timezone: 'Asia/Ho_Chi_Minh'`.
 *
 * @param {{ db: import('knex').Knex }} deps
 */
export function createMoviesService({ db }) {
  return {
    async list({ page = 1, pageSize = 20, status, genreId, genreSlug, ageRating, q, sort } = {}) {
      const { column, direction } = resolveSort(sort, MOVIE_SORT_COLUMNS, DEFAULT_SORT);
      const baseQuery = db('movies');

      if (status) baseQuery.where('movies.status', status);
      if (ageRating) baseQuery.where('movies.age_rating', ageRating);
      if (q) {
        const pattern = `%${escapeLikePattern(q)}%`;
        baseQuery.where((qb) => {
          qb.whereRaw("movies.title ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("movies.director ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("movies.cast_members ILIKE ? ESCAPE '\\'", [pattern]);
        });
      }
      if (genreId) {
        baseQuery.whereExists(function filterByGenreId() {
          this.select(1)
            .from('movie_genres')
            .whereRaw('movie_genres.movie_id = movies.id')
            .andWhere('movie_genres.genre_id', genreId);
        });
      }
      if (genreSlug) {
        baseQuery.whereExists(function filterByGenreSlug() {
          this.select(1)
            .from('movie_genres')
            .join('genres', 'genres.id', 'movie_genres.genre_id')
            .whereRaw('movie_genres.movie_id = movies.id')
            .andWhere('genres.slug', genreSlug);
        });
      }

      const [{ count }] = await baseQuery.clone().count({ count: '*' });
      const rowsQuery = baseQuery.clone().select('movies.*');
      if (column === 'movies.release_date') {
        rowsQuery.orderBy(column, direction, 'last');
      } else {
        rowsQuery.orderBy(column, direction);
      }
      const rows = await rowsQuery
        .orderBy('movies.id', 'asc')
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      const data = await attachGenresToMovies(db, rows);
      return {
        data,
        meta: buildPaginationMeta(page, pageSize, Number(count)),
      };
    },

    async autocomplete({ q, limit = 8 }) {
      const normalized = escapeLikePattern(q.toLowerCase());
      const prefixPattern = `${normalized}%`;
      const substringPattern = `%${normalized}%`;

      // Bước 1: khớp tiền tố tận dụng trực tiếp B-tree index `idx_movies_title_lower`
      const prefixRows = await db('movies')
        .select('id', 'title', 'slug', 'poster_url', 'age_rating', 'status', 'duration_minutes')
        .whereRaw("lower(title) LIKE ? ESCAPE '\\'", [prefixPattern])
        .orderBy('release_date', 'desc', 'last')
        .orderBy('title', 'asc')
        .limit(limit);

      let rows = prefixRows;
      // Bước 2: chỉ truy vấn khớp chuỗi con khi kết quả tiền tố chưa đủ `limit`
      if (prefixRows.length < limit) {
        const matchedIds = prefixRows.map((r) => r.id);
        const subQuery = db('movies')
          .select('id', 'title', 'slug', 'poster_url', 'age_rating', 'status', 'duration_minutes')
          .whereRaw("lower(title) LIKE ? ESCAPE '\\'", [substringPattern])
          .orderBy('release_date', 'desc', 'last')
          .orderBy('title', 'asc')
          .limit(limit - prefixRows.length);

        if (matchedIds.length > 0) {
          subQuery.whereNotIn('id', matchedIds);
        }

        const subRows = await subQuery;
        rows = [...prefixRows, ...subRows];
      }

      return {
        data: rows.map(toMovieAutocompleteDto),
      };
    },

    async search({ q, genreId, status, page = 1, pageSize = 20, sort } = {}) {
      const { column, direction } = resolveSort(sort, MOVIE_SORT_COLUMNS, DEFAULT_SORT);
      const baseQuery = db('movies');

      if (status) baseQuery.where('movies.status', status);
      if (q) {
        const pattern = `%${escapeLikePattern(q)}%`;
        baseQuery.where((qb) => {
          qb.whereRaw("movies.title ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("movies.director ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("movies.cast_members ILIKE ? ESCAPE '\\'", [pattern]);
        });
      }
      if (genreId) {
        baseQuery.whereExists(function filterGenre() {
          this.select(1)
            .from('movie_genres')
            .whereRaw('movie_genres.movie_id = movies.id')
            .andWhere('movie_genres.genre_id', genreId);
        });
      }

      const [{ count }] = await baseQuery.clone().count({ count: '*' });
      const rowsQuery = baseQuery.clone().select('movies.*');
      if (column === 'movies.release_date') {
        rowsQuery.orderBy(column, direction, 'last');
      } else {
        rowsQuery.orderBy(column, direction);
      }
      const rows = await rowsQuery
        .orderBy('movies.id', 'asc')
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      const data = await attachGenresToMovies(db, rows);
      return {
        data,
        meta: {
          ...buildPaginationMeta(page, pageSize, Number(count)),
          timezone: VIETNAM_TIMEZONE,
          showtimeFilterApplied: false,
        },
      };
    },

    async getByIdOrSlug(idOrSlug) {
      const isUuid = UUID_REGEX.test(idOrSlug);
      const row = await db('movies')
        .where(isUuid ? { id: idOrSlug } : { slug: idOrSlug })
        .first();
      if (!row) {
        throw new HttpError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      }
      const [dto] = await attachGenresToMovies(db, [row]);
      return dto;
    },

    async create(payload) {
      const uniqueGenreIds = [...new Set(payload.genreIds ?? [])].sort();

      try {
        const created = await db.transaction(async (trx) => {
          if (uniqueGenreIds.length > 0) {
            // Khóa FOR KEY SHARE theo thứ tự id ASC để đồng bộ an toàn với DELETE /genres/:id
            const foundGenres = await trx('genres')
              .whereIn('id', uniqueGenreIds)
              .orderBy('id', 'asc')
              .forKeyShare()
              .select('id');
            if (foundGenres.length !== uniqueGenreIds.length) {
              throw new HttpError(404, 'GENRE_NOT_FOUND', 'Một hoặc nhiều thể loại phim không tồn tại');
            }
          }

          const [movie] = await trx('movies')
            .insert({
              title: payload.title,
              slug: payload.slug,
              description: payload.description ?? '',
              director: payload.director ?? null,
              cast_members: payload.castMembers ?? null,
              duration_minutes: payload.durationMinutes,
              release_date: payload.releaseDate ?? null,
              age_rating: payload.ageRating ?? 'P',
              language: payload.language ?? 'Tiếng Việt',
              poster_url: payload.posterUrl ?? null,
              banner_url: payload.bannerUrl ?? null,
              trailer_url: payload.trailerUrl ?? null,
              status: payload.status ?? 'coming_soon',
            })
            .returning('*');

          if (uniqueGenreIds.length > 0) {
            await trx('movie_genres').insert(
              uniqueGenreIds.map((genreId) => ({
                movie_id: movie.id,
                genre_id: genreId,
              })),
            );
          }

          return movie;
        });

        const [dto] = await attachGenresToMovies(db, [created]);
        return dto;
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (isPgError(err, '23505') && err.constraint === 'uq_movies_slug') {
          throw new HttpError(409, 'MOVIE_SLUG_CONFLICT', 'Slug phim đã tồn tại');
        }
        if (isPgError(err, '23503') && err.constraint === 'fk_movie_genres_genre_id') {
          throw new HttpError(404, 'GENRE_NOT_FOUND', 'Một hoặc nhiều thể loại phim không tồn tại');
        }
        throw err;
      }
    },

    async update(id, payload) {
      const uniqueGenreIds = payload.genreIds !== undefined ? [...new Set(payload.genreIds)].sort() : undefined;

      const updates = {};
      if (payload.title !== undefined) updates.title = payload.title;
      if (payload.slug !== undefined) updates.slug = payload.slug;
      if (payload.description !== undefined) updates.description = payload.description;
      if (payload.director !== undefined) updates.director = payload.director;
      if (payload.castMembers !== undefined) updates.cast_members = payload.castMembers;
      if (payload.durationMinutes !== undefined) updates.duration_minutes = payload.durationMinutes;
      if (payload.releaseDate !== undefined) updates.release_date = payload.releaseDate;
      if (payload.ageRating !== undefined) updates.age_rating = payload.ageRating;
      if (payload.language !== undefined) updates.language = payload.language;
      if (payload.posterUrl !== undefined) updates.poster_url = payload.posterUrl;
      if (payload.bannerUrl !== undefined) updates.banner_url = payload.bannerUrl;
      if (payload.trailerUrl !== undefined) updates.trailer_url = payload.trailerUrl;
      if (payload.status !== undefined) updates.status = payload.status;

      try {
        const updated = await db.transaction(async (trx) => {
          const existing = await trx('movies').where({ id }).forUpdate().first();
          if (!existing) {
            throw new HttpError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
          }

          if (uniqueGenreIds && uniqueGenreIds.length > 0) {
            const foundGenres = await trx('genres')
              .whereIn('id', uniqueGenreIds)
              .orderBy('id', 'asc')
              .forKeyShare()
              .select('id');
            if (foundGenres.length !== uniqueGenreIds.length) {
              throw new HttpError(404, 'GENRE_NOT_FOUND', 'Một hoặc nhiều thể loại phim không tồn tại');
            }
          }

          let movie = existing;
          if (Object.keys(updates).length > 0) {
            [movie] = await trx('movies').where({ id }).update(updates).returning('*');
          }
          if (uniqueGenreIds !== undefined) {
            await trx('movie_genres').where({ movie_id: id }).del();
            if (uniqueGenreIds.length > 0) {
              await trx('movie_genres').insert(
                uniqueGenreIds.map((genreId) => ({
                  movie_id: id,
                  genre_id: genreId,
                })),
              );
            }
          }
          return movie;
        });

        const [dto] = await attachGenresToMovies(db, [updated]);
        return dto;
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (isPgError(err, '23505') && err.constraint === 'uq_movies_slug') {
          throw new HttpError(409, 'MOVIE_SLUG_CONFLICT', 'Slug phim đã tồn tại');
        }
        if (isPgError(err, '23503') && err.constraint === 'fk_movie_genres_genre_id') {
          throw new HttpError(404, 'GENRE_NOT_FOUND', 'Một hoặc nhiều thể loại phim không tồn tại');
        }
        if (isPgError(err, '23503') && err.constraint === 'fk_movie_genres_movie_id') {
          throw new HttpError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
        }
        throw err;
      }
    },

    async remove(id) {
      try {
        const deleted = await db('movies').where({ id }).del();
        if (!deleted) {
          throw new HttpError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
        }
      } catch (err) {
        if (isPgError(err, '23503')) {
          throw new HttpError(409, 'MOVIE_IN_USE', 'Không thể xóa phim đang có suất chiếu liên kết');
        }
        throw err;
      }
    },
  };
}
