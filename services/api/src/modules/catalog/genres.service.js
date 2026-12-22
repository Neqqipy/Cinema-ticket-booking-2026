import { HttpError } from '../../http/errors.js';
import { toGenreDto } from './catalog.dto.js';
import { buildPaginationMeta, escapeLikePattern, isPgError, resolveSort } from './catalog.http.js';

const GENRE_SORT_COLUMNS = Object.freeze({
  name: 'name',
  createdAt: 'created_at',
});

const DEFAULT_SORT = Object.freeze({ column: 'name', direction: 'asc' });

/**
 * Dịch vụ CRUD Thể loại phim (`genres`).
 *
 * @param {{ db: import('knex').Knex }} deps
 */
export function createGenresService({ db }) {
  return {
    async list({ page = 1, pageSize = 20, q, sort } = {}) {
      const { column, direction } = resolveSort(sort, GENRE_SORT_COLUMNS, DEFAULT_SORT);
      const baseQuery = db('genres');
      if (q) {
        const pattern = `%${escapeLikePattern(q)}%`;
        baseQuery.where((qb) => {
          qb.whereRaw("name ILIKE ? ESCAPE '\\'", [pattern]).orWhereRaw("slug ILIKE ? ESCAPE '\\'", [pattern]);
        });
      }

      const [{ count }] = await baseQuery.clone().count({ count: '*' });
      const rows = await baseQuery
        .clone()
        .select('*')
        .orderBy(column, direction)
        .orderBy('id', 'asc')
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      return {
        data: rows.map(toGenreDto),
        meta: buildPaginationMeta(page, pageSize, Number(count)),
      };
    },

    async getById(id) {
      const row = await db('genres').where({ id }).first();
      if (!row) {
        throw new HttpError(404, 'GENRE_NOT_FOUND', 'Không tìm thấy thể loại phim');
      }
      return toGenreDto(row);
    },

    async create({ name, slug }) {
      try {
        const [created] = await db('genres').insert({ name, slug }).returning('*');
        return toGenreDto(created);
      } catch (err) {
        if (isPgError(err, '23505')) {
          throw new HttpError(409, 'GENRE_CONFLICT', 'Tên hoặc slug thể loại phim đã tồn tại');
        }
        throw err;
      }
    },

    async update(id, payload) {
      const updates = {};
      if (payload.name !== undefined) updates.name = payload.name;
      if (payload.slug !== undefined) updates.slug = payload.slug;

      try {
        const [updated] = await db('genres').where({ id }).update(updates).returning('*');
        if (!updated) {
          throw new HttpError(404, 'GENRE_NOT_FOUND', 'Không tìm thấy thể loại phim');
        }
        return toGenreDto(updated);
      } catch (err) {
        if (isPgError(err, '23505')) {
          throw new HttpError(409, 'GENRE_CONFLICT', 'Tên hoặc slug thể loại phim đã tồn tại');
        }
        throw err;
      }
    },

    async remove(id) {
      try {
        const deleted = await db('genres').where({ id }).del();
        if (!deleted) {
          throw new HttpError(404, 'GENRE_NOT_FOUND', 'Không tìm thấy thể loại phim');
        }
      } catch (err) {
        if (isPgError(err, '23503')) {
          throw new HttpError(409, 'GENRE_IN_USE', 'Không thể xóa thể loại đang được gán cho phim');
        }
        throw err;
      }
    },
  };
}
