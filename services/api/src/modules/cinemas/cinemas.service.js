import { HttpError } from '../../http/errors.js';
import { buildPaginationMeta, escapeLikePattern, resolveSort } from '../../http/pagination.js';
import { PG_ERROR_CODES, isPgError } from '../../http/pg-errors.js';
import { toCinemaDto } from './cinema.dto.js';

const CINEMA_SORT_COLUMNS = Object.freeze({
  name: 'name',
  city: 'city',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
});

const DEFAULT_SORT = Object.freeze({ column: 'created_at', direction: 'desc' });

/**
 * Dịch vụ nghiệp vụ CRUD Cụm rạp (`cinemas`).
 *
 * @param {{ db: import('knex').Knex }} deps
 */
export function createCinemasService({ db }) {
  return {
    async list({ page = 1, pageSize = 20, city, isActive, q, sort } = {}) {
      const { column, direction } = resolveSort(sort, CINEMA_SORT_COLUMNS, DEFAULT_SORT);

      const baseQuery = db('cinemas');
      if (city) {
        baseQuery.whereILike('city', `%${escapeLikePattern(city)}%`);
      }
      if (typeof isActive === 'boolean') {
        baseQuery.where('is_active', isActive);
      }
      if (q) {
        const pattern = `%${escapeLikePattern(q)}%`;
        baseQuery.where((qb) => {
          qb.whereILike('name', pattern).orWhereILike('address', pattern).orWhereILike('city', pattern);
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
        data: rows.map(toCinemaDto),
        meta: buildPaginationMeta(page, pageSize, Number(count)),
      };
    },

    async getById(id) {
      const row = await db('cinemas').where({ id }).first();
      if (!row) {
        throw new HttpError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp');
      }
      return toCinemaDto(row);
    },

    async create({ name, slug, address, city, isActive = true }) {
      try {
        const [created] = await db('cinemas')
          .insert({
            name,
            slug,
            address,
            city,
            is_active: isActive,
          })
          .returning('*');
        return toCinemaDto(created);
      } catch (err) {
        if (isPgError(err, PG_ERROR_CODES.UNIQUE_VIOLATION)) {
          throw new HttpError(409, 'CINEMA_SLUG_CONFLICT', 'Slug cụm rạp đã tồn tại');
        }
        throw err;
      }
    },

    async update(id, payload) {
      const updates = {};
      if (payload.name !== undefined) updates.name = payload.name;
      if (payload.slug !== undefined) updates.slug = payload.slug;
      if (payload.address !== undefined) updates.address = payload.address;
      if (payload.city !== undefined) updates.city = payload.city;
      if (payload.isActive !== undefined) updates.is_active = payload.isActive;

      if (Object.keys(updates).length === 0) {
        throw new HttpError(422, 'VALIDATION_ERROR', 'Cần cung cấp ít nhất một trường để cập nhật');
      }

      try {
        const [updated] = await db('cinemas').where({ id }).update(updates).returning('*');
        if (!updated) {
          throw new HttpError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp');
        }
        return toCinemaDto(updated);
      } catch (err) {
        if (isPgError(err, PG_ERROR_CODES.UNIQUE_VIOLATION)) {
          throw new HttpError(409, 'CINEMA_SLUG_CONFLICT', 'Slug cụm rạp đã tồn tại');
        }
        throw err;
      }
    },

    async remove(id) {
      try {
        const deleted = await db('cinemas').where({ id }).del();
        if (!deleted) {
          throw new HttpError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp');
        }
      } catch (err) {
        if (isPgError(err, PG_ERROR_CODES.FOREIGN_KEY_VIOLATION)) {
          throw new HttpError(409, 'CINEMA_IN_USE', 'Không thể xóa cụm rạp đang có phòng chiếu hoặc dữ liệu liên quan');
        }
        throw err;
      }
    },
  };
}
