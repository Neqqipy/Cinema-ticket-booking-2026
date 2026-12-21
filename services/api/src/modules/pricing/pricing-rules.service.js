import { isHalfOpenTimeRangeOverlap, timeStringToSeconds } from '@cinema/shared-schemas/pricing';
import { HttpError } from '../../http/errors.js';
import { toPricingRuleDto } from './pricing.dto.js';
import { buildPaginationMeta, isPgError, resolveSort } from './pricing.http.js';

/** Namespace khóa advisory theo transaction cho từng dimension `(format, seat_type, day_type)` của Issue #20. */
const PRICING_DIMENSION_LOCK_SPACE = 20;
const MAX_UPDATE_RETRIES = 3;

/** Lỗi nội bộ báo hiệu dữ liệu đọc trước khi khóa (`pre`) đã bị đổi dimension đồng thời -> cần rollback & retry. */
class StaleDimensionLockError extends Error {
  constructor() {
    super('STALE_DIMENSION_LOCK');
    this.name = 'StaleDimensionLockError';
  }
}

const PRICING_SORT_COLUMNS = Object.freeze({
  name: 'name',
  format: 'format',
  seatType: 'seat_type',
  dayType: 'day_type',
  startTime: 'start_time',
  priceVnd: 'price_vnd',
  priority: 'priority',
  createdAt: 'created_at',
});

const DEFAULT_SORT = Object.freeze({ column: 'format', direction: 'asc' });

function dimensionLockKey(format, seatType, dayType) {
  return `${format}:${seatType}:${dayType}`;
}

/**
 * Khóa advisory theo transaction cho danh sách dimension theo thứ tự khóa tăng dần,
 * đảm bảo tuần tự hóa 2 request tạo/cập nhật quy tắc giá đồng thời mà không gây deadlock.
 */
async function lockPricingDimensions(trx, keys) {
  const sortedUnique = [...new Set(keys)].sort();
  for (const key of sortedUnique) {
    await trx.raw('SELECT pg_advisory_xact_lock(?, hashtext(?))', [PRICING_DIMENSION_LOCK_SPACE, key]);
  }
}

async function assertNoActiveTimeOverlap(trx, { format, seatType, dayType, startTime, endTime, excludeId }) {
  const query = trx('pricing_rules')
    .where({
      format,
      seat_type: seatType,
      day_type: dayType,
      is_active: true,
    })
    .select('id', 'time_slot', 'start_time', 'end_time');

  if (excludeId) {
    query.whereNot({ id: excludeId });
  }

  const activeRules = await query;
  for (const rule of activeRules) {
    if (isHalfOpenTimeRangeOverlap(startTime, endTime, rule.start_time, rule.end_time)) {
      throw new HttpError(
        409,
        'PRICING_RULE_OVERLAP',
        `Khung giờ [${startTime}, ${endTime}) bị chồng lấp với quy tắc "${rule.time_slot}" ([${rule.start_time}, ${rule.end_time}))`,
      );
    }
  }
}

/**
 * Dịch vụ CRUD Quy tắc bảng giá vé (`pricing_rules`).
 *
 * Lưu ý:
 * - Hỗ trợ quản trị CRUD cho cả `seat_type = 'couple'` theo schema hiện có trên `main`,
 *   nhưng KHÔNG tự quyết định ngữ nghĩa giá ghế đôi (`FB-008` đang chờ đồng thuận nhóm).
 * - Tạm chấp nhận `end_time = '24:00:00'` khớp PostgreSQL `TIME` và seed hiện tại (`FB-006`/`FB-009`).
 *
 * @param {{ db: import('knex').Knex }} deps
 */
export function createPricingRulesService({ db }) {
  return {
    async list({ page = 1, pageSize = 20, format, seatType, dayType, timeSlot, isActive, sort } = {}) {
      const { column, direction } = resolveSort(sort, PRICING_SORT_COLUMNS, DEFAULT_SORT);
      const baseQuery = db('pricing_rules');

      if (format) baseQuery.where('format', format);
      if (seatType) baseQuery.where('seat_type', seatType);
      if (dayType) baseQuery.where('day_type', dayType);
      if (timeSlot) baseQuery.where('time_slot', timeSlot);
      if (typeof isActive === 'boolean') baseQuery.where('is_active', isActive);

      const [{ count }] = await baseQuery.clone().count({ count: '*' });
      const rows = await baseQuery
        .clone()
        .select('*')
        .orderBy(column, direction)
        .orderBy('start_time', 'asc')
        .orderBy('id', 'asc')
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      return {
        data: rows.map(toPricingRuleDto),
        meta: buildPaginationMeta(page, pageSize, Number(count)),
      };
    },

    async getById(id) {
      const row = await db('pricing_rules').where({ id }).first();
      if (!row) {
        throw new HttpError(404, 'PRICING_RULE_NOT_FOUND', 'Không tìm thấy quy tắc giá vé');
      }
      return toPricingRuleDto(row);
    },

    async create({
      name,
      format,
      seatType,
      dayType,
      timeSlot,
      startTime,
      endTime,
      priceVnd,
      priority = 0,
      isActive = true,
    }) {
      if (timeStringToSeconds(startTime) >= timeStringToSeconds(endTime)) {
        throw new HttpError(422, 'VALIDATION_ERROR', 'Giờ kết thúc (endTime) phải lớn hơn giờ bắt đầu (startTime)');
      }

      try {
        const created = await db.transaction(async (trx) => {
          await lockPricingDimensions(trx, [dimensionLockKey(format, seatType, dayType)]);

          if (isActive) {
            await assertNoActiveTimeOverlap(trx, {
              format,
              seatType,
              dayType,
              startTime,
              endTime,
            });
          }

          const [row] = await trx('pricing_rules')
            .insert({
              name,
              format,
              seat_type: seatType,
              day_type: dayType,
              time_slot: timeSlot,
              start_time: startTime,
              end_time: endTime,
              price_vnd: priceVnd,
              priority,
              is_active: isActive,
            })
            .returning('*');
          return row;
        });

        return toPricingRuleDto(created);
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (isPgError(err, '23505', 'uq_pricing_rules_slot')) {
          throw new HttpError(
            409,
            'PRICING_RULE_CONFLICT',
            'Đã tồn tại quy tắc giá cùng định dạng, loại ghế, loại ngày và mã khung giờ',
          );
        }
        if (isPgError(err, '23514', 'ck_pricing_rules_time_range')) {
          throw new HttpError(422, 'VALIDATION_ERROR', 'Giờ kết thúc (endTime) phải lớn hơn giờ bắt đầu (startTime)');
        }
        if (isPgError(err, '23514', 'ck_pricing_rules_price_vnd')) {
          throw new HttpError(422, 'VALIDATION_ERROR', 'Giá vé phải là số nguyên VND không âm');
        }
        throw err;
      }
    },

    async update(id, payload) {
      const updates = {};
      if (payload.name !== undefined) updates.name = payload.name;
      if (payload.format !== undefined) updates.format = payload.format;
      if (payload.seatType !== undefined) updates.seat_type = payload.seatType;
      if (payload.dayType !== undefined) updates.day_type = payload.dayType;
      if (payload.timeSlot !== undefined) updates.time_slot = payload.timeSlot;
      if (payload.startTime !== undefined) updates.start_time = payload.startTime;
      if (payload.endTime !== undefined) updates.end_time = payload.endTime;
      if (payload.priceVnd !== undefined) updates.price_vnd = payload.priceVnd;
      if (payload.priority !== undefined) updates.priority = payload.priority;
      if (payload.isActive !== undefined) updates.is_active = payload.isActive;

      for (let attempt = 1; attempt <= MAX_UPDATE_RETRIES; attempt += 1) {
        try {
          const updated = await db.transaction(async (trx) => {
            const pre = await trx('pricing_rules').where({ id }).first('id', 'format', 'seat_type', 'day_type');
            if (!pre) {
              throw new HttpError(404, 'PRICING_RULE_NOT_FOUND', 'Không tìm thấy quy tắc giá vé');
            }

            const oldKey = dimensionLockKey(pre.format, pre.seat_type, pre.day_type);
            const nextFormat = payload.format ?? pre.format;
            const nextSeatType = payload.seatType ?? pre.seat_type;
            const nextDayType = payload.dayType ?? pre.day_type;
            const newKey = dimensionLockKey(nextFormat, nextSeatType, nextDayType);

            const lockedKeys = new Set([oldKey, newKey]);
            await lockPricingDimensions(trx, [...lockedKeys]);

            const existing = await trx('pricing_rules').where({ id }).forUpdate().first();
            if (!existing) {
              throw new HttpError(404, 'PRICING_RULE_NOT_FOUND', 'Không tìm thấy quy tắc giá vé');
            }

            const existingKey = dimensionLockKey(existing.format, existing.seat_type, existing.day_type);
            const finalFormat = payload.format ?? existing.format;
            const finalSeatType = payload.seatType ?? existing.seat_type;
            const finalDayType = payload.dayType ?? existing.day_type;
            const finalKey = dimensionLockKey(finalFormat, finalSeatType, finalDayType);

            // Phát hiện stale-read: KHÔNG lấy thêm advisory lock sau FOR UPDATE; rollback và retry bằng transaction mới.
            if (!lockedKeys.has(existingKey) || !lockedKeys.has(finalKey)) {
              throw new StaleDimensionLockError();
            }

            const finalStartTime = payload.startTime ?? String(existing.start_time);
            const finalEndTime = payload.endTime ?? String(existing.end_time);
            const finalIsActive = payload.isActive !== undefined ? payload.isActive : Boolean(existing.is_active);

            if (timeStringToSeconds(finalStartTime) >= timeStringToSeconds(finalEndTime)) {
              throw new HttpError(
                422,
                'VALIDATION_ERROR',
                'Giờ kết thúc (endTime) phải lớn hơn giờ bắt đầu (startTime)',
              );
            }

            if (finalIsActive) {
              await assertNoActiveTimeOverlap(trx, {
                format: finalFormat,
                seatType: finalSeatType,
                dayType: finalDayType,
                startTime: finalStartTime,
                endTime: finalEndTime,
                excludeId: id,
              });
            }

            const [row] = await trx('pricing_rules').where({ id }).update(updates).returning('*');
            return row;
          });

          return toPricingRuleDto(updated);
        } catch (err) {
          if (err instanceof StaleDimensionLockError) {
            if (attempt === MAX_UPDATE_RETRIES) {
              throw new HttpError(
                409,
                'CONCURRENT_MODIFICATION',
                'Quy tắc giá vé vừa bị thay đổi đồng thời, vui lòng thử lại',
              );
            }
            continue;
          }
          if (err instanceof HttpError) throw err;
          if (isPgError(err, '23505', 'uq_pricing_rules_slot')) {
            throw new HttpError(
              409,
              'PRICING_RULE_CONFLICT',
              'Đã tồn tại quy tắc giá cùng định dạng, loại ghế, loại ngày và mã khung giờ',
            );
          }
          if (isPgError(err, '23514', 'ck_pricing_rules_time_range')) {
            throw new HttpError(422, 'VALIDATION_ERROR', 'Giờ kết thúc (endTime) phải lớn hơn giờ bắt đầu (startTime)');
          }
          if (isPgError(err, '23514', 'ck_pricing_rules_price_vnd')) {
            throw new HttpError(422, 'VALIDATION_ERROR', 'Giá vé phải là số nguyên VND không âm');
          }
          throw err;
        }
      }
    },

    async remove(id) {
      const deleted = await db('pricing_rules').where({ id }).del();
      if (!deleted) {
        throw new HttpError(404, 'PRICING_RULE_NOT_FOUND', 'Không tìm thấy quy tắc giá vé');
      }
    },
  };
}
