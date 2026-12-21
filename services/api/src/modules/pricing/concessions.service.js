import { HttpError } from '../../http/errors.js';
import { toConcessionDto } from './pricing.dto.js';
import { buildPaginationMeta, escapeLikePattern, isPgError, resolveSort } from './pricing.http.js';

const CONCESSION_SORT_COLUMNS = Object.freeze({
  code: 'code',
  name: 'name',
  priceVnd: 'price_vnd',
  createdAt: 'created_at',
});

const DEFAULT_SORT = Object.freeze({ column: 'name', direction: 'asc' });

/**
 * Dịch vụ CRUD Combo bắp nước (`concessions`).
 * Tôn trọng ràng buộc `fk_booking_concessions_concession_id (ON DELETE RESTRICT)` để bảo toàn lịch sử đơn đặt vé.
 *
 * @param {{ db: import('knex').Knex }} deps
 */
export function createConcessionsService({ db }) {
  return {
    async list({ page = 1, pageSize = 20, q, isAvailable, sort } = {}) {
      const { column, direction } = resolveSort(sort, CONCESSION_SORT_COLUMNS, DEFAULT_SORT);
      const baseQuery = db('concessions');

      if (typeof isAvailable === 'boolean') {
        baseQuery.where('is_available', isAvailable);
      }
      if (q) {
        const pattern = `%${escapeLikePattern(q)}%`;
        baseQuery.where((qb) => {
          qb.whereRaw("name ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("code ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("description ILIKE ? ESCAPE '\\'", [pattern]);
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
        data: rows.map(toConcessionDto),
        meta: buildPaginationMeta(page, pageSize, Number(count)),
      };
    },

    async getById(id) {
      const row = await db('concessions').where({ id }).first();
      if (!row) {
        throw new HttpError(404, 'CONCESSION_NOT_FOUND', 'Không tìm thấy sản phẩm / combo bắp nước');
      }
      return toConcessionDto(row);
    },

    async create({ code, name, description = '', priceVnd, imageUrl = null, isAvailable = true }) {
      try {
        const [created] = await db('concessions')
          .insert({
            code,
            name,
            description,
            price_vnd: priceVnd,
            image_url: imageUrl,
            is_available: isAvailable,
          })
          .returning('*');
        return toConcessionDto(created);
      } catch (err) {
        if (isPgError(err, '23505', 'uq_concessions_code')) {
          throw new HttpError(409, 'CONCESSION_CODE_CONFLICT', 'Mã combo bắp nước đã tồn tại');
        }
        throw err;
      }
    },

    async update(id, payload) {
      const updates = {};
      if (payload.code !== undefined) updates.code = payload.code;
      if (payload.name !== undefined) updates.name = payload.name;
      if (payload.description !== undefined) updates.description = payload.description;
      if (payload.priceVnd !== undefined) updates.price_vnd = payload.priceVnd;
      if (payload.imageUrl !== undefined) updates.image_url = payload.imageUrl;
      if (payload.isAvailable !== undefined) updates.is_available = payload.isAvailable;

      try {
        const [updated] = await db('concessions').where({ id }).update(updates).returning('*');
        if (!updated) {
          throw new HttpError(404, 'CONCESSION_NOT_FOUND', 'Không tìm thấy sản phẩm / combo bắp nước');
        }
        return toConcessionDto(updated);
      } catch (err) {
        if (isPgError(err, '23505', 'uq_concessions_code')) {
          throw new HttpError(409, 'CONCESSION_CODE_CONFLICT', 'Mã combo bắp nước đã tồn tại');
        }
        throw err;
      }
    },

    async remove(id) {
      try {
        const deleted = await db('concessions').where({ id }).del();
        if (!deleted) {
          throw new HttpError(404, 'CONCESSION_NOT_FOUND', 'Không tìm thấy sản phẩm / combo bắp nước');
        }
      } catch (err) {
        if (isPgError(err, '23503', 'fk_booking_concessions_concession_id')) {
          throw new HttpError(
            409,
            'CONCESSION_IN_USE',
            'Không thể xóa combo bắp nước đã có lịch sử đơn đặt vé liên kết',
          );
        }
        throw err;
      }
    },
  };
}
