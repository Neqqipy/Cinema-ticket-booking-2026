import { HttpError } from '../../http/errors.js';
import { toShowtimeDto } from './showtime.dto.js';
import { DEFAULT_CLEANING_MINUTES, computeShowtimeEndsAt } from './showtime.schedule.js';

const PG_EXCLUSION_VIOLATION = '23P01';
const PG_FOREIGN_KEY_VIOLATION = '23503';
const SHOWTIME_OVERLAP_CONSTRAINT = 'ex_showtimes_auditorium_time_range';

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

/**
 * Nghiệp vụ Quản lý Suất chiếu và kiểm tra trùng giờ phòng chiếu.
 * Hỗ trợ `scopedCinemaId` để sẵn sàng ghép middleware `scopeToCinema` (#25).
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {number} [deps.cleaningMinutes] Thời gian dọn phòng cộng vào `ends_at` (phút)
 */
export function createShowtimeService({ db, cleaningMinutes = DEFAULT_CLEANING_MINUTES }) {
  async function loadValidatedAuditorium(trx, { auditoriumId, cinemaId, scopedCinemaId }) {
    // Khóa dòng phòng chiếu trong giao dịch để tuần tự hóa thao tác xếp lịch cùng phòng.
    const auditorium = await trx('auditoriums')
      .where({ id: auditoriumId })
      .forUpdate()
      .first('id', 'cinema_id', 'format', 'is_active');

    if (!auditorium) throw auditoriumNotFound();
    if (scopedCinemaId && auditorium.cinema_id !== scopedCinemaId) throw auditoriumNotFound();
    if (!auditorium.is_active) throw auditoriumInactive();
    if (cinemaId && cinemaId !== auditorium.cinema_id) throw cinemaAuditoriumMismatch();

    return auditorium;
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
          const auditorium = await loadValidatedAuditorium(trx, { auditoriumId, cinemaId, scopedCinemaId });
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

    /** Cập nhật lịch chiếu cho suất đang ở trạng thái `draft`, tự tính lại `ends_at` và kiểm tra trùng giờ. */
    async update(id, patch, { scopedCinemaId } = {}) {
      try {
        const updated = await db.transaction(async (trx) => {
          const existingQuery = trx('showtimes').where({ id }).forUpdate();
          if (scopedCinemaId) {
            existingQuery.andWhere({ cinema_id: scopedCinemaId });
          }

          const existing = await existingQuery.first(SHOWTIME_COLUMNS);
          if (!existing) throw showtimeNotFound();
          if (existing.status !== 'draft') throw showtimeNotEditable();

          const targetAuditoriumId = patch.auditoriumId ?? existing.auditorium_id;
          const targetMovieId = patch.movieId ?? existing.movie_id;
          const targetStartsAt = patch.startsAt ?? existing.starts_at;

          const auditorium = await loadValidatedAuditorium(trx, {
            auditoriumId: targetAuditoriumId,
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

          return row;
        });

        return toShowtimeDto(updated);
      } catch (err) {
        if (isShowtimeOverlapError(err)) throw showtimeConflict();
        throw err;
      }
    },

    /** Xóa suất chiếu đang ở trạng thái `draft`. */
    async remove(id, { scopedCinemaId } = {}) {
      try {
        await db.transaction(async (trx) => {
          const existingQuery = trx('showtimes').where({ id }).forUpdate();
          if (scopedCinemaId) {
            existingQuery.andWhere({ cinema_id: scopedCinemaId });
          }

          const existing = await existingQuery.first('id', 'status');
          if (!existing) throw showtimeNotFound();
          if (existing.status !== 'draft') throw showtimeNotDeletable();

          await trx('showtimes').where({ id: existing.id }).del();
        });
      } catch (err) {
        if (err?.code === PG_FOREIGN_KEY_VIOLATION) throw showtimeInUse();
        throw err;
      }
    },
  };
}
