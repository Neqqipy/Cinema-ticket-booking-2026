import { randomBytes } from 'node:crypto';
import { DEFAULT_SEAT_HOLD_TTL_SECONDS } from '@cinema/shared-schemas/seat-holds';
import { DEFAULT_MAX_SEATS_PER_SELECTION, validateSeatSelection } from '@cinema/shared-schemas/seat-rules';
import { HttpError } from '../../http/errors.js';
import { PG_ERROR_CODES, isPgError } from '../../http/pg-errors.js';

function toIsoString(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Chuyển tập dòng SQL ghế + booking_seats + seat_holds thành danh sách DTO chuẩn và tổng hợp trạng thái.
 * Thứ tự ưu tiên trạng thái: `unavailable` (`is_active = false`) > `booked` > `held` (chưa quá hạn) > `available`.
 */
export function mapShowtimeSeatRows(rows, { holdToken } = {}) {
  const summary = {
    total: rows.length,
    available: 0,
    held: 0,
    booked: 0,
    unavailable: 0,
  };

  const seats = rows.map((row) => {
    let status = 'available';
    if (!row.is_active) {
      status = 'unavailable';
    } else if (row.booked_seat_id) {
      status = 'booked';
    } else if (row.hold_token) {
      status = 'held';
    }

    summary[status] += 1;

    const heldByMe = status === 'held' && Boolean(holdToken) && row.hold_token === holdToken;
    const holdExpiresAt = status === 'held' && row.hold_expires_at ? toIsoString(row.hold_expires_at) : null;

    return {
      id: row.id,
      rowLabel: row.row_label,
      seatNumber: Number(row.seat_number),
      seatType: row.seat_type,
      coupleGroup: row.couple_group ?? null,
      isActive: Boolean(row.is_active),
      status,
      heldByMe,
      holdExpiresAt,
    };
  });

  return { seats, summary };
}

/**
 * Dịch vụ nghiệp vụ trạng thái ghế và giữ ghế tạm thời TTL (Task #21).
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {number} [deps.ttlSeconds=420]
 * @param {number} [deps.maxSeatsPerSession=8]
 * @param {() => Date} [deps.now]
 * @param {(event: { showtimeId: string, reason: string, seatIds?: string[], expiresAt?: string }) => void} [deps.onSeatsChanged]
 */
export function createSeatHoldsService({
  db,
  ttlSeconds = DEFAULT_SEAT_HOLD_TTL_SECONDS,
  maxSeatsPerSession = DEFAULT_MAX_SEATS_PER_SELECTION,
  now = () => new Date(),
  onSeatsChanged,
}) {
  function emitSeatsChanged(event) {
    if (typeof onSeatsChanged !== 'function' || !event?.showtimeId) {
      return;
    }
    try {
      onSeatsChanged(event);
    } catch {
      // Lỗi phát sự kiện realtime không được làm ảnh hưởng giao dịch giữ/nhả ghế chính
    }
  }
  async function queryShowtimeSeatRows(conn, showtimeId, auditoriumId, currentTime) {
    return conn('seats as s')
      .leftJoin('booking_seats as bs', function joinActiveBookings() {
        this.on('bs.seat_id', '=', 's.id')
          .andOnVal('bs.showtime_id', '=', showtimeId)
          .andOnVal('bs.is_active', '=', true);
      })
      .leftJoin('seat_holds as sh', function joinActiveHolds() {
        this.on('sh.seat_id', '=', 's.id')
          .andOnVal('sh.showtime_id', '=', showtimeId)
          .andOn('sh.expires_at', '>', conn.raw('?', [currentTime]));
      })
      .where('s.auditorium_id', auditoriumId)
      .orderBy([
        { column: 's.row_label', order: 'asc' },
        { column: 's.seat_number', order: 'asc' },
      ])
      .select(
        's.id',
        's.row_label',
        's.seat_number',
        's.seat_type',
        's.couple_group',
        's.is_active',
        'bs.id as booked_seat_id',
        'sh.hold_token',
        'sh.expires_at as hold_expires_at',
      );
  }

  /**
   * Trả trạng thái ghế hiện tại của 1 suất chiếu (`available`, `held`, `booked`, `unavailable`).
   * Tự động loại trừ toàn bộ `seat_holds` đã quá hạn `expires_at <= now`.
   */
  async function getShowtimeSeats(showtimeId, { holdToken } = {}) {
    const showtime = await db('showtimes')
      .where({ id: showtimeId })
      .first('id', 'auditorium_id', 'format', 'starts_at', 'status');

    if (!showtime) {
      throw new HttpError(404, 'SHOWTIME_NOT_FOUND', 'Không tìm thấy suất chiếu');
    }

    const currentTime = now();
    const rows = await queryShowtimeSeatRows(db, showtimeId, showtime.auditorium_id, currentTime);
    const { seats, summary } = mapShowtimeSeatRows(rows, { holdToken });

    return {
      showtimeId: showtime.id,
      auditoriumId: showtime.auditorium_id,
      format: showtime.format,
      startsAt: toIsoString(showtime.starts_at),
      status: showtime.status,
      summary,
      seats,
    };
  }

  /**
   * Giữ ghế tạm thời theo TTL trong giao dịch CSDL:
   * - Khóa hàng ghế mục tiêu theo thứ tự `id ASC` (`FOR UPDATE`) chống race condition và deadlock.
   * - Dọn hold quá hạn trước khi kiểm tra xung đột.
   * - Kiểm tra quy tắc BR-01 (ghế lẻ, cặp ghế đôi, giới hạn tối đa) bằng `@cinema/shared-schemas/seat-rules`.
   * - Bắt lỗi unique `uq_seat_holds_showtime_seat` (`23505`) và trả `409 SEAT_ALREADY_HELD`.
   */
  async function createHold({ showtimeId, seatIds, holdToken, userId = null }) {
    const uniqueSeatIds = [...new Set(seatIds)];
    if (uniqueSeatIds.length > maxSeatsPerSession) {
      throw new HttpError(422, 'MAX_SEATS_EXCEEDED', `Mỗi phiên chỉ được giữ tối đa ${maxSeatsPerSession} ghế`, [
        { field: 'seatIds', message: `Số ghế vượt quá giới hạn ${maxSeatsPerSession}` },
      ]);
    }

    const token = holdToken ?? randomBytes(32).toString('hex');
    const currentTime = now();
    const expiresAt = new Date(currentTime.getTime() + ttlSeconds * 1000);

    try {
      const holdResult = await db.transaction(async (trx) => {
        const showtime = await trx('showtimes')
          .where({ id: showtimeId })
          .first('id', 'auditorium_id', 'starts_at', 'status');

        if (!showtime) {
          throw new HttpError(404, 'SHOWTIME_NOT_FOUND', 'Không tìm thấy suất chiếu');
        }

        if (showtime.status !== 'on_sale' || new Date(showtime.starts_at).getTime() <= currentTime.getTime()) {
          throw new HttpError(409, 'SHOWTIME_NOT_AVAILABLE', 'Suất chiếu không còn mở bán hoặc đã bắt đầu');
        }

        // Khóa các hàng ghế theo thứ tự id tăng dần để tuần tự hóa 2 request tranh chấp cùng ghế và tránh deadlock
        const lockedSeats = await trx('seats')
          .where({ auditorium_id: showtime.auditorium_id })
          .whereIn('id', uniqueSeatIds)
          .orderBy('id', 'asc')
          .forUpdate()
          .select('id', 'row_label', 'seat_number', 'is_active');

        // Khóa chia sẻ (FOR SHARE) dòng showtimes sau khi khóa seats (thứ tự seats -> showtimes tránh deadlock)
        // để chặn race condition khi transitionStatus (#19) đồng thời đóng/hủy suất chiếu.
        const lockedShowtime = await trx('showtimes')
          .where({ id: showtimeId })
          .forShare()
          .first('id', 'auditorium_id', 'starts_at', 'status');

        if (
          !lockedShowtime ||
          lockedShowtime.status !== 'on_sale' ||
          new Date(lockedShowtime.starts_at).getTime() <= currentTime.getTime()
        ) {
          throw new HttpError(409, 'SHOWTIME_NOT_AVAILABLE', 'Suất chiếu không còn mở bán hoặc đã bắt đầu');
        }

        // Chỉ chấp nhận holdToken do server cấp và đang còn hiệu lực trên đúng suất chiếu này
        // để chặn client tự bịa token ngẫu nhiên nhằm lách giới hạn phiên mới (limitNewSession).
        if (holdToken) {
          const sessionQuery = trx('seat_holds')
            .where({ showtime_id: showtimeId, hold_token: token })
            .andWhere('expires_at', '>', currentTime);
          if (userId) {
            sessionQuery.andWhere((qb) => qb.whereNull('user_id').orWhere('user_id', userId));
          } else {
            sessionQuery.whereNull('user_id');
          }
          const existingSession = await sessionQuery.first('id');
          if (!existingSession) {
            throw new HttpError(
              409,
              'HOLD_SESSION_NOT_FOUND',
              'Phiên giữ ghế không tồn tại hoặc đã hết hạn, vui lòng chọn lại ghế',
            );
          }
        }

        if (lockedSeats.length !== uniqueSeatIds.length) {
          const foundSet = new Set(lockedSeats.map((s) => s.id));
          const missing = uniqueSeatIds.filter((id) => !foundSet.has(id));
          throw new HttpError(
            404,
            'SEAT_NOT_FOUND',
            'Có ghế không tồn tại trong phòng chiếu của suất chiếu này',
            missing.map((id) => ({ field: 'seatIds', message: `Ghế ${id} không tồn tại trong phòng chiếu` })),
          );
        }

        const inactiveSeats = lockedSeats.filter((s) => !s.is_active);
        if (inactiveSeats.length > 0) {
          throw new HttpError(
            409,
            'SEAT_UNAVAILABLE',
            'Có ghế đang bảo trì hoặc ngừng phục vụ',
            inactiveSeats.map((s) => ({
              field: 'seatIds',
              message: `Ghế ${s.row_label}${s.seat_number} không khả dụng`,
            })),
          );
        }

        // Dọn các bản ghi seat_holds đã hết hạn cho tập ghế mục tiêu để giải phóng unique constraint
        await trx('seat_holds')
          .where({ showtime_id: showtimeId })
          .whereIn('seat_id', uniqueSeatIds)
          .where('expires_at', '<=', currentTime)
          .del();

        // Kiểm tra ghế đã bán (booking_seats.is_active = true)
        const bookedRows = await trx('booking_seats')
          .where({ showtime_id: showtimeId, is_active: true })
          .whereIn('seat_id', uniqueSeatIds)
          .select('seat_id');

        if (bookedRows.length > 0) {
          throw new HttpError(
            409,
            'SEAT_ALREADY_BOOKED',
            'Một hoặc nhiều ghế đã được đặt, vui lòng chọn ghế khác',
            bookedRows.map((row) => ({ field: 'seatIds', message: `Ghế ${row.seat_id} đã được đặt` })),
          );
        }

        // Kiểm tra ghế đang được giữ bởi phiên khác hoặc thuộc tài khoản khác
        const activeHoldsOnTargets = await trx('seat_holds')
          .where({ showtime_id: showtimeId })
          .whereIn('seat_id', uniqueSeatIds)
          .where('expires_at', '>', currentTime)
          .select('seat_id', 'hold_token', 'user_id');

        const conflictingHolds = activeHoldsOnTargets.filter(
          (row) => row.hold_token !== token || (row.user_id && row.user_id !== userId),
        );

        if (conflictingHolds.length > 0) {
          throw new HttpError(
            409,
            'SEAT_ALREADY_HELD',
            'Một hoặc nhiều ghế đang được người khác giữ, vui lòng chọn ghế khác',
            conflictingHolds.map((row) => ({
              field: 'seatIds',
              message: `Ghế ${row.seat_id} đang được giữ bởi phiên khác`,
            })),
          );
        }

        // Chặn 1 tài khoản tạo nhiều phiên song song (bỏ trống holdToken) để giữ vượt quá giới hạn ghế trên cùng suất chiếu
        if (userId) {
          if (typeof trx.raw === 'function') {
            await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))', [
              String(userId),
              String(showtimeId),
            ]);
          }
          const [{ count: otherUserHoldsCount }] = await trx('seat_holds')
            .where({ showtime_id: showtimeId, user_id: userId })
            .andWhere('expires_at', '>', currentTime)
            .andWhereNot('hold_token', token)
            .count('*');

          if (Number(otherUserHoldsCount) + uniqueSeatIds.length > maxSeatsPerSession) {
            throw new HttpError(
              422,
              'MAX_SEATS_EXCEEDED',
              `Mỗi tài khoản chỉ được giữ tối đa ${maxSeatsPerSession} ghế trên cùng một suất chiếu`,
              [{ field: 'seatIds', message: `Tổng số ghế đang giữ trên suất chiếu vượt quá ${maxSeatsPerSession}` }],
            );
          }
        }

        // Kiểm tra quy tắc BR-01 (ghế lẻ, cặp ghế đôi) trên toàn sơ đồ phòng (coi ghế chính token đang giữ là available)
        const allRows = await queryShowtimeSeatRows(trx, showtimeId, showtime.auditorium_id, currentTime);
        const seatsForValidation = allRows.map((row) => {
          let status = 'available';
          if (!row.is_active) {
            status = 'unavailable';
          } else if (row.booked_seat_id) {
            status = 'booked';
          } else if (row.hold_token && row.hold_token !== token) {
            status = 'held';
          }
          return {
            id: row.id,
            rowLabel: row.row_label,
            seatNumber: Number(row.seat_number),
            seatType: row.seat_type,
            coupleGroup: row.couple_group ?? null,
            isActive: Boolean(row.is_active),
            status,
          };
        });

        const ruleResult = validateSeatSelection(seatsForValidation, uniqueSeatIds, {
          maxSeatsPerSelection: maxSeatsPerSession,
        });
        if (!ruleResult.valid) {
          throw new HttpError(
            422,
            'SEAT_RULE_VIOLATION',
            ruleResult.violations[0].message,
            ruleResult.violations.map((v) => ({ field: 'seatIds', message: v.message })),
          );
        }

        // Nếu cùng holdToken đổi lựa chọn ghế trên suất chiếu này, nhả các ghế cũ thuộc quyền sở hữu của phiên
        if (holdToken) {
          const releaseQuery = trx('seat_holds')
            .where({ showtime_id: showtimeId, hold_token: token })
            .whereNotIn('seat_id', uniqueSeatIds);
          if (userId) {
            releaseQuery.andWhere((qb) => qb.whereNull('user_id').orWhere('user_id', userId));
          } else {
            releaseQuery.whereNull('user_id');
          }
          await releaseQuery.del();
        }

        const alreadyHeldByToken = new Set(
          activeHoldsOnTargets.filter((row) => row.hold_token === token).map((row) => row.seat_id),
        );

        if (alreadyHeldByToken.size > 0) {
          await trx('seat_holds')
            .where({ showtime_id: showtimeId, hold_token: token })
            .whereIn('seat_id', [...alreadyHeldByToken])
            .update({
              expires_at: expiresAt,
              ...(userId ? { user_id: userId } : {}),
            });
        }

        const toInsert = uniqueSeatIds
          .filter((seatId) => !alreadyHeldByToken.has(seatId))
          .map((seatId) => ({
            showtime_id: showtimeId,
            seat_id: seatId,
            hold_token: token,
            user_id: userId,
            expires_at: expiresAt,
          }));

        if (toInsert.length > 0) {
          await trx('seat_holds').insert(toInsert);
        }

        return {
          holdToken: token,
          showtimeId,
          seatIds: uniqueSeatIds,
          expiresAt: expiresAt.toISOString(),
          ttlSeconds,
        };
      });

      emitSeatsChanged({
        showtimeId,
        reason: 'hold_created',
        seatIds: holdResult.seatIds,
        expiresAt: holdResult.expiresAt,
      });

      return holdResult;
    } catch (err) {
      if (isPgError(err, PG_ERROR_CODES.UNIQUE_VIOLATION, 'uq_seat_holds_showtime_seat')) {
        throw new HttpError(
          409,
          'SEAT_ALREADY_HELD',
          'Một hoặc nhiều ghế vừa được người khác giữ, vui lòng chọn ghế khác',
        );
      }
      throw err;
    }
  }

  /**
   * Nhả ghế tạm thời theo `holdToken` (hỗ trợ lọc thêm theo `showtimeId`).
   * Phiên Guest (`userId = null`) chỉ được nhả các hold không gắn `user_id`.
   */
  async function releaseHold({ holdToken, showtimeId, userId = null }) {
    const query = db('seat_holds').where({ hold_token: holdToken });
    if (showtimeId) {
      query.andWhere({ showtime_id: showtimeId });
    }
    if (userId) {
      query.andWhere((qb) => qb.whereNull('user_id').orWhere('user_id', userId));
    } else {
      query.whereNull('user_id');
    }
    const deleted = await query.del(['showtime_id']);
    const releasedCount = Array.isArray(deleted) ? deleted.length : Number(deleted || 0);
    if (releasedCount > 0) {
      const affectedShowtimeIds = Array.isArray(deleted)
        ? [...new Set(deleted.map((row) => row?.showtime_id).filter(Boolean))]
        : showtimeId
          ? [showtimeId]
          : [];
      for (const affectedId of affectedShowtimeIds) {
        emitSeatsChanged({ showtimeId: affectedId, reason: 'hold_released' });
      }
    }
    return { releasedCount };
  }

  return {
    getShowtimeSeats,
    createHold,
    releaseHold,
  };
}
