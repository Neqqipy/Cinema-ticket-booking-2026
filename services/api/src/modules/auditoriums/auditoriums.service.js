import { HttpError } from '../../http/errors.js';
import { toAuditoriumDto, toSeatDto } from './auditorium.dto.js';
import { buildPaginationMeta, isPgError, resolveAuditoriumSort } from './auditorium.http.js';
import { buildSeatMatrix, generateSeatLayout, rowLabelToIndex, validateSeatLayout } from './seat-layout.js';

function seatPositionKey(rowLabel, seatNumber) {
  return `${rowLabel}:${seatNumber}`;
}

/**
 * Dịch vụ nghiệp vụ CRUD Phòng chiếu (`auditoriums`) và cấu hình Sơ đồ ghế (`seats`).
 * Không xử lý ngữ nghĩa giá ghế `couple` (tách biệt với `FB-008` / Issue #20).
 *
 * Bảo toàn danh tính ghế và tương thích TV3 (`seat_holds`, `booking_seats`):
 * - Không xóa toàn bộ ghế rồi tạo lại khi thay đổi sơ đồ ghế.
 * - Ghế giữ nguyên vị trí giữ nguyên UUID.
 * - Không xóa ghế có lịch sử trong `booking_seats` (kể cả `is_active = false`); đánh dấu `is_active = false` nếu bỏ khỏi layout.
 * - Không thay đổi hoặc xóa ghế đang có `seat_holds` còn hiệu lực (`expires_at > NOW()`) hoặc `booking_seats` đang hiệu lực (`is_active = true`).
 *
 * @param {{ db: import('knex').Knex }} deps
 */
export function createAuditoriumsService({ db }) {
  return {
    async list({ page = 1, pageSize = 20, cinemaId, format, isActive, sort } = {}) {
      const { column, direction } = resolveAuditoriumSort(sort);

      const baseQuery = db('auditoriums');
      if (cinemaId) baseQuery.where('cinema_id', cinemaId);
      if (format) baseQuery.where('format', format);
      if (typeof isActive === 'boolean') baseQuery.where('is_active', isActive);

      const [{ count }] = await baseQuery.clone().count({ count: '*' });
      const rows = await baseQuery
        .clone()
        .select('*')
        .orderBy(column, direction)
        .orderBy('id', 'asc')
        .limit(pageSize)
        .offset((page - 1) * pageSize);

      return {
        data: rows.map(toAuditoriumDto),
        meta: buildPaginationMeta(page, pageSize, Number(count)),
      };
    },

    async getById(id) {
      const row = await db('auditoriums').where({ id }).first();
      if (!row) {
        throw new HttpError(404, 'AUDITORIUM_NOT_FOUND', 'Không tìm thấy phòng chiếu');
      }
      const seatRows = await db('seats').where({ auditorium_id: id });
      const { summary } = buildSeatMatrix(seatRows.map(toSeatDto));
      return {
        data: toAuditoriumDto(row),
        seatSummary: summary,
      };
    },

    async create({
      cinemaId,
      name,
      format,
      rowCount,
      colCount,
      isActive = true,
      generateSeats = true,
      vipRows,
      coupleRows,
    }) {
      const cinema = await db('cinemas').select('id').where({ id: cinemaId }).first();
      if (!cinema) {
        throw new HttpError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp');
      }

      const generated = generateSeats ? generateSeatLayout({ rowCount, colCount, vipRows, coupleRows }) : [];
      if (generated.length > 0) {
        validateSeatLayout(generated, { rowCount, colCount });
      }

      try {
        return await db.transaction(async (trx) => {
          const [created] = await trx('auditoriums')
            .insert({
              cinema_id: cinemaId,
              name,
              format,
              row_count: rowCount,
              col_count: colCount,
              is_active: isActive,
            })
            .returning('*');

          let insertedSeats = [];
          if (generated.length > 0) {
            insertedSeats = await trx('seats')
              .insert(
                generated.map((s) => ({
                  auditorium_id: created.id,
                  row_label: s.rowLabel,
                  seat_number: s.seatNumber,
                  seat_type: s.seatType,
                  couple_group: s.coupleGroup,
                  is_active: s.isActive,
                })),
              )
              .returning('*');
          }

          const { summary } = buildSeatMatrix(insertedSeats.map(toSeatDto));
          return { data: toAuditoriumDto(created), seatSummary: summary };
        });
      } catch (err) {
        if (isPgError(err, '23505')) {
          throw new HttpError(409, 'AUDITORIUM_NAME_CONFLICT', 'Tên phòng chiếu đã tồn tại trong cụm rạp này');
        }
        if (isPgError(err, '23503')) {
          throw new HttpError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp');
        }
        throw err;
      }
    },

    async update(id, payload) {
      const updates = {};
      if (payload.name !== undefined) updates.name = payload.name;
      if (payload.format !== undefined) updates.format = payload.format;
      if (payload.rowCount !== undefined) updates.row_count = payload.rowCount;
      if (payload.colCount !== undefined) updates.col_count = payload.colCount;
      if (payload.isActive !== undefined) updates.is_active = payload.isActive;

      try {
        return await db.transaction(async (trx) => {
          const existing = await trx('auditoriums').where({ id }).forUpdate().first();
          if (!existing) {
            throw new HttpError(404, 'AUDITORIUM_NOT_FOUND', 'Không tìm thấy phòng chiếu');
          }

          const nextRowCount = payload.rowCount ?? Number(existing.row_count);
          const nextColCount = payload.colCount ?? Number(existing.col_count);

          if (nextRowCount !== Number(existing.row_count) || nextColCount !== Number(existing.col_count)) {
            const seats = await trx('seats').where({ auditorium_id: id }).forUpdate();
            const outOfBounds = seats.filter((s) => {
              const rowIdx = rowLabelToIndex(s.row_label);
              return rowIdx < 0 || rowIdx >= nextRowCount || Number(s.seat_number) > nextColCount;
            });

            if (outOfBounds.length > 0) {
              throw new HttpError(
                409,
                'AUDITORIUM_DIMENSION_CONFLICT',
                'Không thể thu nhỏ kích thước phòng chiếu khi vẫn còn ghế nằm ngoài phạm vi hàng/cột mới; vui lòng cấu hình lại sơ đồ ghế trước',
              );
            }
          }

          const [updated] = await trx('auditoriums').where({ id }).update(updates).returning('*');
          return toAuditoriumDto(updated);
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (isPgError(err, '23505')) {
          throw new HttpError(409, 'AUDITORIUM_NAME_CONFLICT', 'Tên phòng chiếu đã tồn tại trong cụm rạp này');
        }
        throw err;
      }
    },

    async remove(id) {
      try {
        await db.transaction(async (trx) => {
          const existing = await trx('auditoriums').where({ id }).forUpdate().first();
          if (!existing) {
            throw new HttpError(404, 'AUDITORIUM_NOT_FOUND', 'Không tìm thấy phòng chiếu');
          }

          const seats = await trx('seats').where({ auditorium_id: id }).forUpdate().select('id');
          const seatIds = seats.map((s) => s.id);
          if (seatIds.length > 0) {
            const activeHold = await trx('seat_holds')
              .whereIn('seat_id', seatIds)
              .where('expires_at', '>', trx.fn.now())
              .first('id');
            if (activeHold) {
              throw new HttpError(
                409,
                'AUDITORIUM_IN_USE',
                'Không thể xóa phòng chiếu vì đang có ghế được giữ chỗ còn hiệu lực',
              );
            }
          }

          await trx('auditoriums').where({ id }).del();
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (isPgError(err, '23503')) {
          throw new HttpError(409, 'AUDITORIUM_IN_USE', 'Không thể xóa phòng chiếu đang có dữ liệu liên kết');
        }
        throw err;
      }
    },

    async getSeatMatrix(auditoriumId) {
      const auditorium = await db('auditoriums').where({ id: auditoriumId }).first();
      if (!auditorium) {
        throw new HttpError(404, 'AUDITORIUM_NOT_FOUND', 'Không tìm thấy phòng chiếu');
      }
      const seatRows = await db('seats').where({ auditorium_id: auditoriumId });
      const { summary, matrix, seats } = buildSeatMatrix(seatRows.map(toSeatDto));
      return {
        auditorium: toAuditoriumDto(auditorium),
        summary,
        matrix,
        seats,
      };
    },

    async replaceSeatLayout(auditoriumId, { autoGenerate, seats, vipRows, coupleRows } = {}) {
      const hasSeats = Array.isArray(seats) && seats.length > 0;
      const isAutoGenerate = autoGenerate === true;
      const hasZoneConfig = vipRows !== undefined || coupleRows !== undefined;

      if (!hasSeats && !isAutoGenerate) {
        throw new HttpError(
          422,
          'VALIDATION_ERROR',
          'Phải cung cấp danh sách seats cụ thể hoặc đặt autoGenerate: true để tự sinh sơ đồ ghế',
        );
      }
      if (hasSeats && (isAutoGenerate || hasZoneConfig)) {
        throw new HttpError(
          422,
          'VALIDATION_ERROR',
          'Không thể truyền đồng thời seats với autoGenerate, vipRows hoặc coupleRows',
        );
      }

      try {
        return await db.transaction(async (trx) => {
          const auditorium = await trx('auditoriums').where({ id: auditoriumId }).forUpdate().first();
          if (!auditorium) {
            throw new HttpError(404, 'AUDITORIUM_NOT_FOUND', 'Không tìm thấy phòng chiếu');
          }

          const rowCount = Number(auditorium.row_count);
          const colCount = Number(auditorium.col_count);

          const targetSeats = hasSeats
            ? seats
            : generateSeatLayout({
                rowCount,
                colCount,
                vipRows,
                coupleRows,
              });

          validateSeatLayout(targetSeats, { rowCount, colCount });

          const existingSeats = await trx('seats').where({ auditorium_id: auditoriumId }).forUpdate();
          const existingIds = existingSeats.map((s) => s.id);

          const activeHoldSet = new Set();
          const bookedSet = new Set();
          const activeBookedSet = new Set();

          if (existingIds.length > 0) {
            const [activeHolds, bookedRows, activeBookedRows] = await Promise.all([
              trx('seat_holds')
                .whereIn('seat_id', existingIds)
                .where('expires_at', '>', trx.fn.now())
                .select('seat_id'),
              trx('booking_seats').whereIn('seat_id', existingIds).distinct('seat_id'),
              trx('booking_seats').whereIn('seat_id', existingIds).where('is_active', true).distinct('seat_id'),
            ]);
            for (const row of activeHolds) activeHoldSet.add(row.seat_id);
            for (const row of bookedRows) bookedSet.add(row.seat_id);
            for (const row of activeBookedRows) activeBookedSet.add(row.seat_id);
          }

          const targetByPos = new Map(targetSeats.map((s) => [seatPositionKey(s.rowLabel, s.seatNumber), s]));
          const existingByPos = new Map(existingSeats.map((s) => [seatPositionKey(s.row_label, s.seat_number), s]));

          const toUpdate = [];
          const toDeactivate = [];
          const toDelete = [];
          const retainedBookedCoupleGroups = new Set();

          for (const existing of existingSeats) {
            const key = seatPositionKey(existing.row_label, existing.seat_number);
            const target = targetByPos.get(key);

            if (target) {
              const nextType = target.seatType;
              const nextGroup = nextType === 'couple' ? target.coupleGroup : null;
              const nextActive = target.isActive ?? true;
              const changed =
                existing.seat_type !== nextType ||
                (existing.couple_group ?? null) !== nextGroup ||
                Boolean(existing.is_active) !== Boolean(nextActive);

              if (changed) {
                if (activeHoldSet.has(existing.id)) {
                  throw new HttpError(
                    409,
                    'SEAT_HELD',
                    `Không thể thay đổi ghế ${existing.row_label}${existing.seat_number} vì đang có giữ chỗ còn hiệu lực`,
                  );
                }
                if (activeBookedSet.has(existing.id)) {
                  throw new HttpError(
                    409,
                    'SEAT_HAS_ACTIVE_BOOKING',
                    `Không thể thay đổi ghế ${existing.row_label}${existing.seat_number} vì đang thuộc đơn đặt vé còn hiệu lực`,
                  );
                }
                toUpdate.push({
                  id: existing.id,
                  seat_type: nextType,
                  couple_group: nextGroup,
                  is_active: nextActive,
                });
              }
            } else {
              if (activeHoldSet.has(existing.id)) {
                throw new HttpError(
                  409,
                  'SEAT_HELD',
                  `Không thể xóa ghế ${existing.row_label}${existing.seat_number} vì đang có giữ chỗ còn hiệu lực`,
                );
              }
              if (activeBookedSet.has(existing.id)) {
                throw new HttpError(
                  409,
                  'SEAT_HAS_ACTIVE_BOOKING',
                  `Không thể xóa ghế ${existing.row_label}${existing.seat_number} vì đang thuộc đơn đặt vé còn hiệu lực`,
                );
              }
              if (bookedSet.has(existing.id)) {
                toDeactivate.push(existing);
                if (existing.seat_type === 'couple' && existing.couple_group) {
                  retainedBookedCoupleGroups.add(existing.couple_group);
                }
              } else {
                toDelete.push(existing);
              }
            }
          }

          // Nếu 1 ghế đôi bị bỏ khỏi layout nhưng có lịch sử booking (phải giữ lại ở trạng thái inactive),
          // giữ nguyên ghế đôi còn lại trong cùng cặp ở trạng thái inactive để bảo toàn bất biến cặp 2 ghế.
          const finalToDelete = [];
          for (const candidate of toDelete) {
            if (candidate.couple_group && retainedBookedCoupleGroups.has(candidate.couple_group)) {
              toDeactivate.push(candidate);
            } else {
              finalToDelete.push(candidate);
            }
          }

          const toInsert = targetSeats.filter((s) => !existingByPos.has(seatPositionKey(s.rowLabel, s.seatNumber)));

          // Kiểm chứng tính toàn vẹn couple_group trên toàn bộ trạng thái ghế sau cùng (gồm cả ghế lịch sử giữ lại)
          const deleteIdSet = new Set(finalToDelete.map((s) => s.id));
          const updateMap = new Map(toUpdate.map((u) => [u.id, u]));
          const deactivateIdSet = new Set(toDeactivate.map((s) => s.id));

          const finalSimulated = [
            ...existingSeats
              .filter((s) => !deleteIdSet.has(s.id))
              .map((s) => {
                const upd = updateMap.get(s.id);
                if (upd) {
                  return {
                    rowLabel: s.row_label,
                    seatNumber: Number(s.seat_number),
                    seatType: upd.seat_type,
                    coupleGroup: upd.couple_group,
                    isActive: upd.is_active,
                  };
                }
                return {
                  rowLabel: s.row_label,
                  seatNumber: Number(s.seat_number),
                  seatType: s.seat_type,
                  coupleGroup: s.couple_group,
                  isActive: deactivateIdSet.has(s.id) ? false : Boolean(s.is_active),
                };
              }),
            ...toInsert.map((s) => ({
              rowLabel: s.rowLabel,
              seatNumber: s.seatNumber,
              seatType: s.seatType,
              coupleGroup: s.seatType === 'couple' ? s.coupleGroup : null,
              isActive: s.isActive ?? true,
            })),
          ];

          try {
            validateSeatLayout(finalSimulated, { rowCount, colCount });
          } catch (err) {
            if (err instanceof HttpError && err.code === 'INVALID_COUPLE_GROUP' && toDeactivate.length > 0) {
              throw new HttpError(
                409,
                'SEAT_HAS_BOOKING_HISTORY',
                'Không thể tách rời cặp ghế đôi có lịch sử đặt vé khỏi ghế đi cặp của nó trong sơ đồ mới',
              );
            }
            throw err;
          }

          if (finalToDelete.length > 0) {
            await trx('seats')
              .whereIn(
                'id',
                finalToDelete.map((s) => s.id),
              )
              .del();
          }

          const activeIdsToDeactivate = toDeactivate.filter((s) => s.is_active).map((s) => s.id);
          if (activeIdsToDeactivate.length > 0) {
            await trx('seats').whereIn('id', activeIdsToDeactivate).update({ is_active: false });
          }

          for (const upd of toUpdate) {
            await trx('seats').where({ id: upd.id }).update({
              seat_type: upd.seat_type,
              couple_group: upd.couple_group,
              is_active: upd.is_active,
            });
          }

          if (toInsert.length > 0) {
            await trx('seats').insert(
              toInsert.map((s) => ({
                auditorium_id: auditoriumId,
                row_label: s.rowLabel,
                seat_number: s.seatNumber,
                seat_type: s.seatType,
                couple_group: s.seatType === 'couple' ? s.coupleGroup : null,
                is_active: s.isActive ?? true,
              })),
            );
          }

          const finalRows = await trx('seats').where({ auditorium_id: auditoriumId });
          const { summary, matrix, seats: seatDtos } = buildSeatMatrix(finalRows.map(toSeatDto));
          return {
            auditorium: toAuditoriumDto(auditorium),
            summary,
            matrix,
            seats: seatDtos,
          };
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (isPgError(err, '23505')) {
          throw new HttpError(409, 'SEAT_DUPLICATE', 'Danh sách ghế bị trùng vị trí hàng/cột');
        }
        if (isPgError(err, '23503')) {
          throw new HttpError(409, 'SEAT_HAS_BOOKING_HISTORY', 'Không thể xóa ghế đã có lịch sử đặt vé');
        }
        if (isPgError(err, '23514')) {
          throw new HttpError(422, 'VALIDATION_ERROR', 'Cấu hình ghế vi phạm ràng buộc dữ liệu');
        }
        throw err;
      }
    },

    async updateSeat(auditoriumId, seatId, payload) {
      return db.transaction(async (trx) => {
        const auditorium = await trx('auditoriums').where({ id: auditoriumId }).forUpdate().first();
        if (!auditorium) {
          throw new HttpError(404, 'AUDITORIUM_NOT_FOUND', 'Không tìm thấy phòng chiếu');
        }

        const allSeats = await trx('seats').where({ auditorium_id: auditoriumId }).forUpdate();
        const existing = allSeats.find((s) => s.id === seatId);
        if (!existing) {
          throw new HttpError(404, 'SEAT_NOT_FOUND', 'Không tìm thấy ghế trong phòng chiếu này');
        }

        const activeHold = await trx('seat_holds')
          .where({ seat_id: seatId })
          .where('expires_at', '>', trx.fn.now())
          .first('id');
        if (activeHold) {
          throw new HttpError(409, 'SEAT_HELD', 'Không thể thay đổi ghế đang có giữ chỗ còn hiệu lực');
        }

        const nextType = payload.seatType ?? existing.seat_type;
        const nextGroup =
          payload.coupleGroup !== undefined
            ? payload.coupleGroup
            : nextType === 'couple'
              ? existing.couple_group
              : null;
        const nextActive = payload.isActive !== undefined ? payload.isActive : Boolean(existing.is_active);

        if (nextType === 'couple' && !nextGroup) {
          throw new HttpError(422, 'INVALID_COUPLE_GROUP', 'Ghế đôi (couple) bắt buộc phải có mã coupleGroup');
        }
        if (nextType !== 'couple' && nextGroup) {
          throw new HttpError(422, 'INVALID_COUPLE_GROUP', 'Chỉ ghế loại couple mới được phép có coupleGroup');
        }

        const mutatesBookingContract =
          nextType !== existing.seat_type ||
          (nextGroup ?? null) !== (existing.couple_group ?? null) ||
          (existing.is_active && nextActive === false);

        if (mutatesBookingContract) {
          const activeBooking = await trx('booking_seats').where({ seat_id: seatId, is_active: true }).first('id');
          if (activeBooking) {
            throw new HttpError(
              409,
              'SEAT_HAS_ACTIVE_BOOKING',
              'Không thể thay đổi ghế đang thuộc đơn đặt vé còn hiệu lực',
            );
          }
        }

        // Kiểm chứng nguyên tử toàn bộ ma trận ghế sau khi thay đổi để bảo đảm couple_group luôn có đúng 2 ghế liền kề
        const simulatedSeats = allSeats.map((s) =>
          s.id === seatId
            ? {
                rowLabel: s.row_label,
                seatNumber: Number(s.seat_number),
                seatType: nextType,
                coupleGroup: nextType === 'couple' ? nextGroup : null,
                isActive: nextActive,
              }
            : {
                rowLabel: s.row_label,
                seatNumber: Number(s.seat_number),
                seatType: s.seat_type,
                coupleGroup: s.couple_group,
                isActive: Boolean(s.is_active),
              },
        );

        validateSeatLayout(simulatedSeats, {
          rowCount: Number(auditorium.row_count),
          colCount: Number(auditorium.col_count),
        });

        const updates = {
          seat_type: nextType,
          couple_group: nextType === 'couple' ? nextGroup : null,
          is_active: nextActive,
        };

        const [updated] = await trx('seats')
          .where({ id: seatId, auditorium_id: auditoriumId })
          .update(updates)
          .returning('*');
        return toSeatDto(updated);
      });
    },
  };
}
