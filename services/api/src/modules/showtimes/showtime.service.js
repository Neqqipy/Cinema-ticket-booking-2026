import { HttpError } from '../../http/errors.js';
import { toShowtimeBookingDto, toShowtimeDto } from './showtime.dto.js';
import {
  assertShowtimeBookable,
  assertValidShowtimeTransition,
  shouldReleaseSeatHoldsOnTransition,
} from './showtime.lifecycle.js';
import { DEFAULT_CLEANING_MINUTES, computeShowtimeEndsAt } from './showtime.schedule.js';

const PG_EXCLUSION_VIOLATION = '23P01';
const PG_FOREIGN_KEY_VIOLATION = '23503';
const SHOWTIME_OVERLAP_CONSTRAINT = 'ex_showtimes_auditorium_time_range';

/** Số lần thử lại tối đa khi dữ liệu phòng chiếu đọc trước bị thay đổi đồng thời trước khi khóa. */
export const MAX_CONCURRENT_RETRIES = 3;

const SHOWTIME_COLUMNS = [
  'id',
  'movie_id',
  'auditorium_id',
  'cinema_id',
  'starts_at',
  'ends_at',
  'format',
  'status',
  'created_at',
  'updated_at',
];

const AUDITORIUM_LOCK_COLUMNS = ['id', 'cinema_id', 'format', 'is_active'];

/** Bảng ánh xạ whitelist cột sắp xếp sang tên cột PostgreSQL (chống SQL Injection). */
const SORT_COLUMN_MAP = {
  startsAt: 'starts_at',
  endsAt: 'ends_at',
  createdAt: 'created_at',
  status: 'status',
};

/** Bảng ánh xạ whitelist cột sắp xếp đơn đặt chỗ sang cột PostgreSQL. */
const BOOKING_SORT_COLUMN_MAP = {
  createdAt: 'b.created_at',
  totalAmountVnd: 'b.total_amount_vnd',
  status: 'b.status',
};

const SHOWTIME_BOOKING_COLUMNS = [
  'b.id',
  'b.booking_code',
  'b.showtime_id',
  's.cinema_id',
  's.auditorium_id',
  'a.name as auditorium_name',
  's.movie_id',
  'm.title as movie_title',
  's.starts_at as showtime_starts_at',
  's.status as showtime_status',
  'b.user_id',
  'b.customer_name',
  'b.customer_email',
  'b.customer_phone',
  'b.total_amount_vnd',
  'b.status',
  'b.checked_in_at',
  'b.created_at',
  'b.updated_at',
];

const showtimeNotFound = () => new HttpError(404, 'SHOWTIME_NOT_FOUND', 'Không tìm thấy suất chiếu');
const auditoriumNotFound = () => new HttpError(404, 'AUDITORIUM_NOT_FOUND', 'Không tìm thấy phòng chiếu');
const movieNotFound = () => new HttpError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');

const showtimeConflict = () =>
  new HttpError(409, 'SHOWTIME_CONFLICT', 'Khung giờ chiếu bị trùng với một suất chiếu khác trong cùng phòng chiếu');

const concurrentModification = () =>
  new HttpError(409, 'CONCURRENT_MODIFICATION', 'Suất chiếu vừa được cập nhật đồng thời, vui lòng thử lại');

const showtimeNotEditable = () =>
  new HttpError(409, 'SHOWTIME_NOT_EDITABLE', 'Chỉ có thể chỉnh sửa lịch chiếu khi suất chiếu đang ở trạng thái nháp');

const showtimeNotDeletable = () =>
  new HttpError(409, 'SHOWTIME_NOT_DELETABLE', 'Chỉ có thể xóa suất chiếu khi đang ở trạng thái nháp');

const showtimeInUse = () =>
  new HttpError(409, 'SHOWTIME_IN_USE', 'Không thể xóa suất chiếu đã phát sinh dữ liệu liên quan');

const auditoriumInactive = () => new HttpError(422, 'AUDITORIUM_INACTIVE', 'Phòng chiếu hiện không hoạt động');

const cinemaAuditoriumMismatch = () =>
  new HttpError(422, 'CINEMA_AUDITORIUM_MISMATCH', 'Phòng chiếu không thuộc cụm rạp đã chọn');

const movieEnded = () => new HttpError(422, 'MOVIE_ENDED', 'Không thể xếp lịch cho phim đã ngừng chiếu');

const formatMismatch = () =>
  new HttpError(422, 'SHOWTIME_FORMAT_MISMATCH', 'Định dạng suất chiếu không khớp với định dạng phòng chiếu');

const showtimeStartInPast = () =>
  new HttpError(422, 'SHOWTIME_START_IN_PAST', 'Thời gian bắt đầu suất chiếu phải lớn hơn thời điểm hiện tại');

function isShowtimeOverlapError(err) {
  return err?.code === PG_EXCLUSION_VIOLATION && err?.constraint === SHOWTIME_OVERLAP_CONSTRAINT;
}

function compareIdAsc(first, second) {
  if (first < second) return -1;
  if (first > second) return 1;
  return 0;
}

function uniqueSortedIds(ids) {
  return [...new Set(ids.filter(Boolean))].sort(compareIdAsc);
}

function resolveEffectiveCinemaId(requestedCinemaId, scopedCinemaId) {
  if (!scopedCinemaId) {
    return { empty: false, cinemaId: requestedCinemaId };
  }
  if (requestedCinemaId && requestedCinemaId !== scopedCinemaId) {
    return { empty: true, cinemaId: scopedCinemaId };
  }
  return { empty: false, cinemaId: scopedCinemaId };
}

function applyListFilters(
  queryBuilder,
  filters,
  effectiveCinemaId,
  { excludeDraft = false, draftCinemaId, minStartsAt = null } = {},
) {
  if (effectiveCinemaId) queryBuilder.where('cinema_id', effectiveCinemaId);
  if (filters.movieId) queryBuilder.where('movie_id', filters.movieId);
  if (filters.auditoriumId) queryBuilder.where('auditorium_id', filters.auditoriumId);
  if (filters.status) queryBuilder.where('status', filters.status);
  if (excludeDraft) {
    if (draftCinemaId) {
      queryBuilder.where((qb) => qb.whereNot('status', 'draft').orWhere('cinema_id', draftCinemaId));
    } else {
      queryBuilder.whereNot('status', 'draft');
    }
  }
  if (filters.format) queryBuilder.where('format', filters.format);
  const fromDate = filters.from ? new Date(filters.from) : null;
  const effectiveFrom =
    minStartsAt && (!fromDate || fromDate.getTime() < minStartsAt.getTime()) ? minStartsAt : fromDate;
  if (effectiveFrom) queryBuilder.where('starts_at', '>=', effectiveFrom);
  if (filters.to) queryBuilder.where('starts_at', '<=', new Date(filters.to));
  return queryBuilder;
}

function escapeLikePattern(value) {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function createBookingBaseQuery(db, filters, effectiveCinemaId) {
  const query = db('bookings as b')
    .join('showtimes as s', 's.id', 'b.showtime_id')
    .join('movies as m', 'm.id', 's.movie_id')
    .join('auditoriums as a', 'a.id', 's.auditorium_id');

  if (effectiveCinemaId) query.where('s.cinema_id', effectiveCinemaId);
  if (filters.showtimeId) query.where('b.showtime_id', filters.showtimeId);
  if (filters.movieId) query.where('s.movie_id', filters.movieId);
  if (filters.status) query.where('b.status', filters.status);
  if (filters.bookingCode) {
    const escapedPrefix = `${escapeLikePattern(filters.bookingCode.trim().toUpperCase())}%`;
    query.whereRaw("b.booking_code ILIKE ? ESCAPE '\\'", [escapedPrefix]);
  }
  if (filters.from) query.where('b.created_at', '>=', new Date(filters.from));
  if (filters.to) query.where('b.created_at', '<=', new Date(filters.to));

  return query;
}

function validateAuditoriumRow(auditorium, { cinemaId, scopedCinemaId }) {
  if (!auditorium) throw auditoriumNotFound();
  if (scopedCinemaId && auditorium.cinema_id !== scopedCinemaId) throw auditoriumNotFound();
  if (!auditorium.is_active) throw auditoriumInactive();
  if (cinemaId && cinemaId !== auditorium.cinema_id) throw cinemaAuditoriumMismatch();
  return auditorium;
}

/**
 * Khóa danh sách phòng chiếu theo thứ tự `id ASC FOR UPDATE` để tránh deadlock
 * với thao tác xóa/sửa phòng chiếu ở module `auditoriums`.
 */
async function lockAuditoriumsInOrder(trx, auditoriumIds) {
  const sortedIds = uniqueSortedIds(auditoriumIds);
  if (sortedIds.length === 0) return new Map();

  const rows = await trx('auditoriums')
    .whereIn('id', sortedIds)
    .orderBy('id', 'asc')
    .forUpdate()
    .select(AUDITORIUM_LOCK_COLUMNS);

  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * Nghiệp vụ Quản lý Suất chiếu và kiểm tra trùng giờ phòng chiếu.
 *
 * Quy ước thứ tự khóa xuyên suốt: `auditoriums (id ASC) -> showtimes (id ASC)`.
 * Không bao giờ khóa thêm phòng chiếu sau khi đã giữ khóa bản ghi suất chiếu.
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {number} [deps.cleaningMinutes] Thời gian dọn phòng cộng vào `ends_at` (phút)
 * @param {() => Date} [deps.now] Nguồn thời gian hiện tại phục vụ kiểm tra `startsAt > now()`
 */
export function createShowtimeService({ db, cleaningMinutes = DEFAULT_CLEANING_MINUTES, now = () => new Date() }) {
  function assertFutureStart(startDate) {
    if (startDate.getTime() <= now().getTime()) {
      throw showtimeStartInPast();
    }
  }
  async function loadValidatedMovie(trx, movieId) {
    const movie = await trx('movies').where({ id: movieId }).first('id', 'duration_minutes', 'status');
    if (!movie) throw movieNotFound();
    if (movie.status === 'ended') throw movieEnded();
    return movie;
  }

  async function assertNoScheduleOverlap(trx, { auditoriumId, startsAt, endsAt, excludeShowtimeId }) {
    const query = trx('showtimes')
      .where({ auditorium_id: auditoriumId })
      .whereNot({ status: 'cancelled' })
      .andWhere('starts_at', '<', endsAt)
      .andWhere('ends_at', '>', startsAt);

    if (excludeShowtimeId) {
      query.whereNot({ id: excludeShowtimeId });
    }

    const conflicting = await query.first('id');
    if (conflicting) {
      throw showtimeConflict();
    }
  }

  async function preReadShowtimeAuditorium(trx, id, scopedCinemaId) {
    const query = trx('showtimes').where({ id });
    if (scopedCinemaId) {
      query.andWhere({ cinema_id: scopedCinemaId });
    }
    return query.first('id', 'auditorium_id');
  }

  async function lockShowtimeRow(trx, id, scopedCinemaId, columns) {
    const query = trx('showtimes').where({ id }).orderBy('id', 'asc').forUpdate();
    if (scopedCinemaId) {
      query.andWhere({ cinema_id: scopedCinemaId });
    }
    return query.first(columns);
  }

  return {
    /** Lấy danh sách suất chiếu có phân trang, lọc theo cụm rạp/phim/phòng/thời gian và sắp xếp whitelist. */
    async list(filters, { scopedCinemaId, includeDraft = false, draftCinemaId } = {}) {
      const { page, pageSize, sortBy, sortDir } = filters;
      const scope = resolveEffectiveCinemaId(filters.cinemaId, scopedCinemaId);

      const isUnauthorizedDraftFilter =
        !includeDraft &&
        filters.status === 'draft' &&
        (!draftCinemaId || (scope.cinemaId && scope.cinemaId !== draftCinemaId));

      if (scope.empty || isUnauthorizedDraftFilter) {
        return {
          data: [],
          meta: { page, pageSize, total: 0, totalPages: 0 },
        };
      }

      const sortColumn = SORT_COLUMN_MAP[sortBy] ?? 'starts_at';
      const offset = (page - 1) * pageSize;
      const isPublicOnSaleQuery = !includeDraft && !draftCinemaId && !scopedCinemaId && filters.status === 'on_sale';
      const filterOptions = {
        excludeDraft: !includeDraft,
        draftCinemaId,
        minStartsAt: isPublicOnSaleQuery ? now() : null,
      };

      const countRow = await applyListFilters(db('showtimes'), filters, scope.cinemaId, filterOptions)
        .count({ total: '*' })
        .first();
      const total = Number(countRow?.total ?? 0);
      const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);

      if (total === 0) {
        return {
          data: [],
          meta: { page, pageSize, total: 0, totalPages: 0 },
        };
      }

      const rows = await applyListFilters(db('showtimes'), filters, scope.cinemaId, filterOptions)
        .select(SHOWTIME_COLUMNS)
        .orderBy(sortColumn, sortDir)
        .orderBy('id', 'asc')
        .limit(pageSize)
        .offset(offset);

      return {
        data: rows.map(toShowtimeDto),
        meta: { page, pageSize, total, totalPages },
      };
    },

    /** Lấy chi tiết một suất chiếu theo ID (cô lập `scopedCinemaId`, ẩn `draft` ngoài phạm vi). */
    async getById(id, { scopedCinemaId, includeDraft = false, draftCinemaId } = {}) {
      const query = db('showtimes').where({ id });
      if (scopedCinemaId) {
        query.andWhere({ cinema_id: scopedCinemaId });
      }
      if (!includeDraft) {
        if (draftCinemaId) {
          query.where((qb) => qb.whereNot('status', 'draft').orWhere('cinema_id', draftCinemaId));
        } else {
          query.whereNot({ status: 'draft' });
        }
      }
      const row = await query.first(SHOWTIME_COLUMNS);
      if (!row) throw showtimeNotFound();
      return toShowtimeDto(row);
    },

    /** Tạo suất chiếu mới ở trạng thái `draft`, tự tính `ends_at` và chặn trùng giờ phòng chiếu. */
    async create({ movieId, auditoriumId, cinemaId, startsAt, format }, { scopedCinemaId } = {}) {
      const startDate = new Date(startsAt);
      assertFutureStart(startDate);

      try {
        const created = await db.transaction(async (trx) => {
          const lockedAuditoriums = await lockAuditoriumsInOrder(trx, [auditoriumId]);
          const auditorium = validateAuditoriumRow(lockedAuditoriums.get(auditoriumId), {
            cinemaId,
            scopedCinemaId,
          });
          const movie = await loadValidatedMovie(trx, movieId);

          const resolvedFormat = format ?? auditorium.format;
          if (resolvedFormat !== auditorium.format) {
            throw formatMismatch();
          }

          const endDate = computeShowtimeEndsAt(startDate, movie.duration_minutes, cleaningMinutes);

          await assertNoScheduleOverlap(trx, {
            auditoriumId: auditorium.id,
            startsAt: startDate,
            endsAt: endDate,
          });

          const [row] = await trx('showtimes')
            .insert({
              movie_id: movie.id,
              auditorium_id: auditorium.id,
              cinema_id: auditorium.cinema_id,
              starts_at: startDate,
              ends_at: endDate,
              format: resolvedFormat,
              status: 'draft',
            })
            .returning(SHOWTIME_COLUMNS);

          return row;
        });

        return toShowtimeDto(created);
      } catch (err) {
        if (isShowtimeOverlapError(err)) throw showtimeConflict();
        throw err;
      }
    },

    /**
     * Cập nhật lịch chiếu cho suất đang ở trạng thái `draft`.
     * Tuân thủ thứ tự khóa `auditoriums (id ASC) -> showtimes (id ASC)` và thử lại tối đa 3 lần
     * nếu `auditorium_id` thay đổi đồng thời giữa bước đọc trước và bước khóa.
     */
    async update(id, patch, { scopedCinemaId } = {}) {
      try {
        for (let attempt = 1; attempt <= MAX_CONCURRENT_RETRIES; attempt += 1) {
          const outcome = await db.transaction(async (trx) => {
            const preRead = await preReadShowtimeAuditorium(trx, id, scopedCinemaId);
            if (!preRead) throw showtimeNotFound();

            const auditoriumIdsToLock = uniqueSortedIds([preRead.auditorium_id, patch.auditoriumId]);
            const lockedAuditoriums = await lockAuditoriumsInOrder(trx, auditoriumIdsToLock);

            const existing = await lockShowtimeRow(trx, id, scopedCinemaId, SHOWTIME_COLUMNS);
            if (!existing) throw showtimeNotFound();

            // Dữ liệu đọc trước đã cũ (một transaction khác vừa chuyển phòng chiếu): kết thúc giao dịch để thử lại.
            if (!lockedAuditoriums.has(existing.auditorium_id)) {
              return { retry: true };
            }

            if (existing.status !== 'draft') throw showtimeNotEditable();

            const targetAuditoriumId = patch.auditoriumId ?? existing.auditorium_id;
            const targetMovieId = patch.movieId ?? existing.movie_id;
            const targetStartsAt = patch.startsAt ?? existing.starts_at;

            const auditorium = validateAuditoriumRow(lockedAuditoriums.get(targetAuditoriumId), {
              cinemaId: patch.cinemaId,
              scopedCinemaId,
            });
            const movie = await loadValidatedMovie(trx, targetMovieId);

            const resolvedFormat = patch.format ?? (patch.auditoriumId ? auditorium.format : existing.format);
            if (resolvedFormat !== auditorium.format) {
              throw formatMismatch();
            }

            const startDate = new Date(targetStartsAt);
            assertFutureStart(startDate);
            const endDate = computeShowtimeEndsAt(startDate, movie.duration_minutes, cleaningMinutes);

            await assertNoScheduleOverlap(trx, {
              auditoriumId: auditorium.id,
              startsAt: startDate,
              endsAt: endDate,
              excludeShowtimeId: existing.id,
            });

            const [row] = await trx('showtimes')
              .where({ id: existing.id })
              .update({
                movie_id: movie.id,
                auditorium_id: auditorium.id,
                cinema_id: auditorium.cinema_id,
                starts_at: startDate,
                ends_at: endDate,
                format: resolvedFormat,
              })
              .returning(SHOWTIME_COLUMNS);

            return { retry: false, row };
          });

          if (!outcome.retry) {
            return toShowtimeDto(outcome.row);
          }
        }

        throw concurrentModification();
      } catch (err) {
        if (isShowtimeOverlapError(err)) throw showtimeConflict();
        throw err;
      }
    },

    /**
     * Xóa suất chiếu đang ở trạng thái `draft`.
     * Tuân thủ thứ tự khóa `auditoriums (id ASC) -> showtimes (id ASC)` và thử lại tối đa 3 lần khi stale-read.
     */
    async remove(id, { scopedCinemaId } = {}) {
      try {
        for (let attempt = 1; attempt <= MAX_CONCURRENT_RETRIES; attempt += 1) {
          const outcome = await db.transaction(async (trx) => {
            const preRead = await preReadShowtimeAuditorium(trx, id, scopedCinemaId);
            if (!preRead) throw showtimeNotFound();

            const lockedAuditoriums = await lockAuditoriumsInOrder(trx, [preRead.auditorium_id]);
            const existing = await lockShowtimeRow(trx, id, scopedCinemaId, ['id', 'auditorium_id', 'status']);
            if (!existing) throw showtimeNotFound();

            if (!lockedAuditoriums.has(existing.auditorium_id)) {
              return { retry: true };
            }

            if (existing.status !== 'draft') throw showtimeNotDeletable();

            await trx('showtimes').where({ id: existing.id }).del();
            return { retry: false };
          });

          if (!outcome.retry) {
            return;
          }
        }

        throw concurrentModification();
      } catch (err) {
        if (err?.code === PG_FOREIGN_KEY_VIOLATION) throw showtimeInUse();
        throw err;
      }
    },

    /**
     * Chuyển trạng thái suất chiếu theo máy trạng thái hợp lệ (`draft -> on_sale -> started -> completed / cancelled`).
     * Khi mở bán (`on_sale`) kiểm tra lại phòng chiếu đang hoạt động và phim chưa ngừng chiếu.
     * Khi chuyển sang `started` hoặc `cancelled`, dọn toàn bộ `seat_holds` đang giữ tạm trong cùng giao dịch.
     */
    async transitionStatus(id, { status: targetStatus }, { scopedCinemaId } = {}) {
      for (let attempt = 1; attempt <= MAX_CONCURRENT_RETRIES; attempt += 1) {
        const outcome = await db.transaction(async (trx) => {
          const preRead = await preReadShowtimeAuditorium(trx, id, scopedCinemaId);
          if (!preRead) throw showtimeNotFound();

          const lockedAuditoriums = await lockAuditoriumsInOrder(trx, [preRead.auditorium_id]);
          const existing = await lockShowtimeRow(trx, id, scopedCinemaId, SHOWTIME_COLUMNS);
          if (!existing) throw showtimeNotFound();

          if (!lockedAuditoriums.has(existing.auditorium_id)) {
            return { retry: true };
          }

          assertValidShowtimeTransition(existing.status, targetStatus);

          if (targetStatus === 'on_sale') {
            validateAuditoriumRow(lockedAuditoriums.get(existing.auditorium_id), { scopedCinemaId });
            await loadValidatedMovie(trx, existing.movie_id);
          }

          const [row] = await trx('showtimes')
            .where({ id: existing.id })
            .update({ status: targetStatus })
            .returning(SHOWTIME_COLUMNS);

          if (shouldReleaseSeatHoldsOnTransition(targetStatus)) {
            await trx('seat_holds').where({ showtime_id: existing.id }).del();
          }

          return { retry: false, row };
        });

        if (!outcome.retry) {
          return toShowtimeDto(outcome.row);
        }
      }

      throw concurrentModification();
    },

    /**
     * Kiểm tra suất chiếu tồn tại và đang ở trạng thái mở bán (`on_sale`) trước khi giữ ghế hoặc tạo đơn đặt vé.
     * Hỗ trợ nhận `trx` để các module đặt vé (TV3) gọi trực tiếp trong giao dịch CSDL.
     */
    async assertBookable(showtimeId, { trx } = {}) {
      const executor = trx ?? db;
      const row = await executor('showtimes').where({ id: showtimeId }).first(SHOWTIME_COLUMNS);
      if (!row) throw showtimeNotFound();
      assertShowtimeBookable(row);
      return toShowtimeDto(row);
    },

    /**
     * Lấy danh sách đơn đặt chỗ theo cụm rạp và bộ lọc (phân trang, sắp xếp whitelist, không N+1).
     * Cô lập dữ liệu cứng theo `scopedCinemaId` của Manager.
     */
    async listBookings(filters, { scopedCinemaId } = {}) {
      const { page, pageSize, sortBy, sortDir } = filters;
      const scope = resolveEffectiveCinemaId(filters.cinemaId, scopedCinemaId);

      if (scope.empty) {
        return {
          data: [],
          meta: { page, pageSize, total: 0, totalPages: 0 },
          summary: { confirmedCount: 0, totalAmountVnd: 0, totalSeats: 0 },
        };
      }

      const sortColumn = Object.hasOwn(BOOKING_SORT_COLUMN_MAP, sortBy)
        ? BOOKING_SORT_COLUMN_MAP[sortBy]
        : 'b.created_at';
      const offset = (page - 1) * pageSize;

      const countRow = await createBookingBaseQuery(db, filters, scope.cinemaId).count({ total: 'b.id' }).first();
      const total = Number(countRow?.total ?? 0);
      const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);

      if (total === 0) {
        return {
          data: [],
          meta: { page, pageSize, total: 0, totalPages: 0 },
          summary: { confirmedCount: 0, totalAmountVnd: 0, totalSeats: 0 },
        };
      }

      const [summaryRow, seatSummaryRow] = await Promise.all([
        createBookingBaseQuery(db, filters, scope.cinemaId)
          .andWhere('b.status', 'confirmed')
          .select(
            db.raw('COUNT(b.id) AS confirmed_count'),
            db.raw('COALESCE(SUM(b.total_amount_vnd), 0) AS total_amount_vnd'),
          )
          .first(),
        db('booking_seats as bs')
          .whereIn(
            'bs.booking_id',
            createBookingBaseQuery(db, filters, scope.cinemaId).andWhere('b.status', 'confirmed').select('b.id'),
          )
          .count({ total_seats: 'bs.seat_id' })
          .first(),
      ]);

      const summary = {
        confirmedCount: Number(summaryRow?.confirmed_count ?? 0),
        totalAmountVnd: Number(summaryRow?.total_amount_vnd ?? 0),
        totalSeats: Number(seatSummaryRow?.total_seats ?? 0),
      };

      const rows = await createBookingBaseQuery(db, filters, scope.cinemaId)
        .select(SHOWTIME_BOOKING_COLUMNS)
        .orderBy(sortColumn, sortDir)
        .orderBy('b.id', 'asc')
        .limit(pageSize)
        .offset(offset);

      if (rows.length === 0) {
        return {
          data: [],
          meta: { page, pageSize, total, totalPages },
          summary,
        };
      }

      const bookingIds = rows.map((row) => row.id);
      const seatRows = await db('booking_seats as bs')
        .join('seats as st', 'st.id', 'bs.seat_id')
        .whereIn('bs.booking_id', bookingIds)
        .orderBy('st.row_label', 'asc')
        .orderBy('st.seat_number', 'asc')
        .select('bs.booking_id', 'st.row_label', 'st.seat_number');

      const seatsByBookingId = new Map();
      for (const seatRow of seatRows) {
        const list = seatsByBookingId.get(seatRow.booking_id) ?? [];
        list.push(`${seatRow.row_label}${seatRow.seat_number}`);
        seatsByBookingId.set(seatRow.booking_id, list);
      }

      return {
        data: rows.map((row) => toShowtimeBookingDto(row, seatsByBookingId.get(row.id) ?? [])),
        meta: { page, pageSize, total, totalPages },
        summary,
      };
    },

    /**
     * Lấy danh sách đơn đặt chỗ thuộc một suất chiếu cụ thể.
     * Trả `404` nếu suất chiếu không tồn tại hoặc nằm ngoài `scopedCinemaId` của Manager.
     */
    async listBookingsByShowtime(showtimeId, filters, { scopedCinemaId } = {}) {
      const showtimeQuery = db('showtimes').where({ id: showtimeId });
      if (scopedCinemaId) {
        showtimeQuery.andWhere({ cinema_id: scopedCinemaId });
      }
      const showtime = await showtimeQuery.first('id', 'cinema_id');
      if (!showtime) throw showtimeNotFound();

      return this.listBookings(
        {
          ...filters,
          showtimeId: showtime.id,
          cinemaId: showtime.cinema_id,
        },
        { scopedCinemaId },
      );
    },
  };
}
