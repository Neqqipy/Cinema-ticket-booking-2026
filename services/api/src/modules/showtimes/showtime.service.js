import { HttpError } from '../../http/errors.js';
import { toShowtimeDto } from './showtime.dto.js';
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

function applyListFilters(queryBuilder, filters, effectiveCinemaId) {
  if (effectiveCinemaId) queryBuilder.where('cinema_id', effectiveCinemaId);
  if (filters.movieId) queryBuilder.where('movie_id', filters.movieId);
  if (filters.auditoriumId) queryBuilder.where('auditorium_id', filters.auditoriumId);
  if (filters.status) queryBuilder.where('status', filters.status);
  if (filters.format) queryBuilder.where('format', filters.format);
  if (filters.from) queryBuilder.where('starts_at', '>=', new Date(filters.from));
  if (filters.to) queryBuilder.where('starts_at', '<=', new Date(filters.to));
  return queryBuilder;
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
 */
export function createShowtimeService({ db, cleaningMinutes = DEFAULT_CLEANING_MINUTES }) {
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
    async list(filters, { scopedCinemaId } = {}) {
      const { page, pageSize, sortBy, sortDir } = filters;
      const scope = resolveEffectiveCinemaId(filters.cinemaId, scopedCinemaId);

      if (scope.empty) {
        return {
          data: [],
          meta: { page, pageSize, total: 0, totalPages: 0 },
        };
      }

      const sortColumn = SORT_COLUMN_MAP[sortBy] ?? 'starts_at';
      const offset = (page - 1) * pageSize;

      const countRow = await applyListFilters(db('showtimes'), filters, scope.cinemaId).count({ total: '*' }).first();
      const total = Number(countRow?.total ?? 0);
      const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);

      if (total === 0) {
        return {
          data: [],
          meta: { page, pageSize, total: 0, totalPages: 0 },
        };
      }

      const rows = await applyListFilters(db('showtimes'), filters, scope.cinemaId)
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

    /** Lấy chi tiết một suất chiếu theo ID (có cô lập theo `scopedCinemaId` nếu có). */
    async getById(id, { scopedCinemaId } = {}) {
      const query = db('showtimes').where({ id });
      if (scopedCinemaId) {
        query.andWhere({ cinema_id: scopedCinemaId });
      }
      const row = await query.first(SHOWTIME_COLUMNS);
      if (!row) throw showtimeNotFound();
      return toShowtimeDto(row);
    },

    /** Tạo suất chiếu mới ở trạng thái `draft`, tự tính `ends_at` và chặn trùng giờ phòng chiếu. */
    async create({ movieId, auditoriumId, cinemaId, startsAt, format }, { scopedCinemaId } = {}) {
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

          const startDate = new Date(startsAt);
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
  };
}
