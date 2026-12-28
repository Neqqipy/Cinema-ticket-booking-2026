import { HttpError } from '../../http/errors.js';
import { buildPaginationMeta, escapeLikePattern, resolveSort } from '../../http/pagination.js';
import { PG_ERROR_CODES, isPgError } from '../../http/pg-errors.js';
import { toUserDto } from '../auth/user.dto.js';

const USER_SAFE_COLUMNS = Object.freeze([
  'id',
  'email',
  'full_name',
  'phone',
  'role',
  'cinema_id',
  'email_verified_at',
  'created_at',
]);

const ADMIN_USER_SORT_COLUMNS = Object.freeze({
  email: 'email',
  fullName: 'full_name',
  role: 'role',
  createdAt: 'created_at',
});

const DEFAULT_SORT = Object.freeze({ column: 'created_at', direction: 'desc' });

/**
 * Dịch vụ quản lý người dùng dành cho Admin (`/api/v1/admin/users`).
 * Luôn truy vấn và trả về theo whitelist cột an toàn, tuyệt đối không lộ `password_hash`.
 *
 * @param {{ db: import('knex').Knex }} deps
 */
export function createAdminUsersService({ db }) {
  return {
    async list({ page = 1, pageSize = 20, role, cinemaId, emailVerified, q, sort } = {}) {
      const { column, direction } = resolveSort(sort, ADMIN_USER_SORT_COLUMNS, DEFAULT_SORT);

      const baseQuery = db('users').whereNull('deleted_at');
      if (role) {
        baseQuery.where('role', role);
      }
      if (cinemaId) {
        baseQuery.where('cinema_id', cinemaId);
      }
      if (typeof emailVerified === 'boolean') {
        if (emailVerified) {
          baseQuery.whereNotNull('email_verified_at');
        } else {
          baseQuery.whereNull('email_verified_at');
        }
      }
      if (q) {
        const pattern = `%${escapeLikePattern(q)}%`;
        baseQuery.where((qb) => {
          qb.whereILike('email', pattern).orWhereILike('full_name', pattern);
        });
      }

      const [{ count }] = await baseQuery.clone().count({ count: '*' });
      const dataQuery = baseQuery.clone().select(USER_SAFE_COLUMNS);
      if (column === 'role') {
        const orderDir = direction === 'desc' ? 'desc' : 'asc';
        dataQuery
          .orderByRaw(
            `CASE role WHEN 'admin' THEN 1 WHEN 'manager' THEN 2 WHEN 'staff' THEN 3 WHEN 'customer' THEN 4 ELSE 5 END ${orderDir}`,
          )
          .orderBy('created_at', 'desc');
      } else {
        dataQuery.orderBy(column, direction);
      }
      const rows = await dataQuery
        .orderBy('id', 'asc')
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      return {
        data: rows.map(toUserDto),
        meta: buildPaginationMeta(page, pageSize, Number(count)),
      };
    },

    async getById(id) {
      const row = await db('users').select(USER_SAFE_COLUMNS).where({ id }).whereNull('deleted_at').first();
      if (!row) {
        throw new HttpError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
      }
      return toUserDto(row);
    },

    /**
     * Cập nhật hồ sơ, vai trò, cụm rạp. Khi `role` hoặc `cinemaId` thật sự thay đổi thì thu hồi mọi refresh token
     * còn hiệu lực trong cùng transaction, buộc người dùng đăng nhập lại để nhận quyền mới.
     */
    async update(id, payload, { actorId } = {}) {
      return db.transaction(async (trx) => {
        // Khóa dòng người dùng trước rồi mới tới token, cùng thứ tự với `refresh()`: phiên đang làm mới phải
        // chờ hoặc đã commit xong, nên không token mới nào lọt qua lệnh thu hồi bên dưới.
        const existing = await trx('users')
          .select(USER_SAFE_COLUMNS)
          .where({ id })
          .whereNull('deleted_at')
          .forUpdate()
          .first();
        if (!existing) {
          throw new HttpError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
        }

        if (actorId && actorId === id && payload.role !== undefined && payload.role !== 'admin') {
          throw new HttpError(400, 'SELF_ROLE_CHANGE_FORBIDDEN', 'Quản trị viên không thể tự hạ quyền của chính mình');
        }

        if (payload.cinemaId) {
          const cinema = await trx('cinemas').select('id').where({ id: payload.cinemaId }).first();
          if (!cinema) {
            throw new HttpError(404, 'CINEMA_NOT_FOUND', 'Cụm rạp được gán không tồn tại');
          }
        }

        const updates = { updated_at: trx.fn.now() };
        if (payload.fullName !== undefined) updates.full_name = payload.fullName;
        if (payload.phone !== undefined) updates.phone = payload.phone;
        if (payload.role !== undefined) updates.role = payload.role;
        if (payload.cinemaId !== undefined) updates.cinema_id = payload.cinemaId;

        let updated;
        try {
          [updated] = await trx('users').where({ id }).update(updates).returning(USER_SAFE_COLUMNS);
        } catch (err) {
          if (isPgError(err, PG_ERROR_CODES.FOREIGN_KEY_VIOLATION)) {
            throw new HttpError(404, 'CINEMA_NOT_FOUND', 'Cụm rạp được gán không tồn tại');
          }
          throw err;
        }
        if (!updated) {
          throw new HttpError(404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng');
        }

        if (updated.role !== existing.role || updated.cinema_id !== existing.cinema_id) {
          await trx('refresh_tokens')
            .where({ user_id: id })
            .whereNull('revoked_at')
            .update({ revoked_at: trx.fn.now() });
        }
        return toUserDto(updated);
      });
    },
  };
}
