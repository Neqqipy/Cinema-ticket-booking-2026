import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '../src/http/errors.js';
import { createShowtimeService } from '../src/modules/showtimes/showtime.service.js';

const MOVIE_ID = '550e8400-e29b-41d4-a716-446655440001';
const AUDITORIUM_ID = '550e8400-e29b-41d4-a716-446655440002';
const CINEMA_A = '550e8400-e29b-41d4-a716-446655440003';
const CINEMA_B = '550e8400-e29b-41d4-a716-446655440009';
const SHOWTIME_ID = '550e8400-e29b-41d4-a716-446655440004';

function createChain({ firstResult, insertResult, updateResult, delResult, throwOnInsert, throwOnDel } = {}) {
  const chain = {
    where: vi.fn(() => chain),
    andWhere: vi.fn(() => chain),
    whereNot: vi.fn(() => chain),
    forUpdate: vi.fn(() => chain),
    first: vi.fn(async () => firstResult),
    insert: vi.fn(() => ({
      returning: vi.fn(async () => {
        if (throwOnInsert) throw throwOnInsert;
        return insertResult ?? [];
      }),
    })),
    update: vi.fn(() => ({
      returning: vi.fn(async () => updateResult ?? []),
    })),
    del: vi.fn(async () => {
      if (throwOnDel) throw throwOnDel;
      return delResult ?? 1;
    }),
  };
  return chain;
}

function createMockDb(tableQueue) {
  const counters = new Map();
  const trx = vi.fn((tableName) => {
    const index = counters.get(tableName) ?? 0;
    counters.set(tableName, index + 1);
    const entries = tableQueue[tableName] ?? [];
    return entries[index] ?? createChain();
  });
  const db = vi.fn((tableName) => trx(tableName));
  db.transaction = vi.fn(async (callback) => callback(trx));
  return { db, trx };
}

describe('createShowtimeService (unit nghiệp vụ & xử lý lỗi PostgreSQL)', () => {
  it('list trả danh sách rỗng ngay lập tức khi scopedCinemaId khác cinemaId người dùng truyền', async () => {
    const { db } = createMockDb({});
    const service = createShowtimeService({ db });

    const result = await service.list(
      { page: 1, pageSize: 20, sortBy: 'startsAt', sortDir: 'asc', cinemaId: CINEMA_B },
      { scopedCinemaId: CINEMA_A },
    );

    expect(result).toEqual({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });
    expect(db).not.toHaveBeenCalled();
  });

  it('create trả 404 khi phòng chiếu không thuộc scopedCinemaId (chống IDOR)', async () => {
    const { db } = createMockDb({
      auditoriums: [
        createChain({ firstResult: { id: AUDITORIUM_ID, cinema_id: CINEMA_B, format: '2D', is_active: true } }),
      ],
    });
    const service = createShowtimeService({ db });

    await expect(
      service.create(
        { movieId: MOVIE_ID, auditoriumId: AUDITORIUM_ID, startsAt: '2026-12-22T12:00:00Z' },
        { scopedCinemaId: CINEMA_A },
      ),
    ).rejects.toMatchObject({ status: 404, code: 'AUDITORIUM_NOT_FOUND' });
  });

  it('create trả 422 khi phòng chiếu ngưng hoạt động, lệch cụm rạp, phim đã ngừng chiếu hoặc sai định dạng', async () => {
    const inactiveDb = createMockDb({
      auditoriums: [
        createChain({ firstResult: { id: AUDITORIUM_ID, cinema_id: CINEMA_A, format: '2D', is_active: false } }),
      ],
    });
    await expect(
      createShowtimeService({ db: inactiveDb.db }).create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T12:00:00Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'AUDITORIUM_INACTIVE' });

    const mismatchCinemaDb = createMockDb({
      auditoriums: [
        createChain({ firstResult: { id: AUDITORIUM_ID, cinema_id: CINEMA_A, format: '2D', is_active: true } }),
      ],
    });
    await expect(
      createShowtimeService({ db: mismatchCinemaDb.db }).create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        cinemaId: CINEMA_B,
        startsAt: '2026-12-22T12:00:00Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'CINEMA_AUDITORIUM_MISMATCH' });

    const endedMovieDb = createMockDb({
      auditoriums: [
        createChain({ firstResult: { id: AUDITORIUM_ID, cinema_id: CINEMA_A, format: '2D', is_active: true } }),
      ],
      movies: [createChain({ firstResult: { id: MOVIE_ID, duration_minutes: 110, status: 'ended' } })],
    });
    await expect(
      createShowtimeService({ db: endedMovieDb.db }).create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T12:00:00Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'MOVIE_ENDED' });

    const formatMismatchDb = createMockDb({
      auditoriums: [
        createChain({ firstResult: { id: AUDITORIUM_ID, cinema_id: CINEMA_A, format: '2D', is_active: true } }),
      ],
      movies: [createChain({ firstResult: { id: MOVIE_ID, duration_minutes: 110, status: 'now_showing' } })],
    });
    await expect(
      createShowtimeService({ db: formatMismatchDb.db }).create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T12:00:00Z',
        format: 'IMAX',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'SHOWTIME_FORMAT_MISMATCH' });
  });

  it('create chuyển mã lỗi PostgreSQL 23P01 (exclusion_violation) sang 409 SHOWTIME_CONFLICT', async () => {
    const pgExclusionError = Object.assign(new Error('conflicting key value violates exclusion constraint'), {
      code: '23P01',
      constraint: 'ex_showtimes_auditorium_time_range',
    });

    const { db } = createMockDb({
      auditoriums: [
        createChain({ firstResult: { id: AUDITORIUM_ID, cinema_id: CINEMA_A, format: '2D', is_active: true } }),
      ],
      movies: [createChain({ firstResult: { id: MOVIE_ID, duration_minutes: 110, status: 'now_showing' } })],
      showtimes: [createChain({ firstResult: undefined }), createChain({ throwOnInsert: pgExclusionError })],
    });

    const service = createShowtimeService({ db, cleaningMinutes: 15 });

    await expect(
      service.create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_ID,
        startsAt: '2026-12-22T12:00:00Z',
      }),
    ).rejects.toSatisfy((err) => err instanceof HttpError && err.status === 409 && err.code === 'SHOWTIME_CONFLICT');
  });

  it('update chặn sửa suất chiếu không ở trạng thái draft (409 SHOWTIME_NOT_EDITABLE)', async () => {
    const { db } = createMockDb({
      showtimes: [
        createChain({
          firstResult: {
            id: SHOWTIME_ID,
            movie_id: MOVIE_ID,
            auditorium_id: AUDITORIUM_ID,
            cinema_id: CINEMA_A,
            starts_at: new Date('2026-12-22T12:00:00Z'),
            ends_at: new Date('2026-12-22T14:05:00Z'),
            format: '2D',
            status: 'on_sale',
          },
        }),
      ],
    });

    await expect(
      createShowtimeService({ db }).update(SHOWTIME_ID, { startsAt: '2026-12-22T16:00:00Z' }),
    ).rejects.toMatchObject({ status: 409, code: 'SHOWTIME_NOT_EDITABLE' });
  });

  it('remove chặn xóa suất không ở trạng thái draft và chuyển lỗi FK 23503 sang 409 SHOWTIME_IN_USE', async () => {
    const onSaleDb = createMockDb({
      showtimes: [createChain({ firstResult: { id: SHOWTIME_ID, status: 'on_sale' } })],
    });
    await expect(createShowtimeService({ db: onSaleDb.db }).remove(SHOWTIME_ID)).rejects.toMatchObject({
      status: 409,
      code: 'SHOWTIME_NOT_DELETABLE',
    });

    const fkError = Object.assign(new Error('update or delete on table "showtimes" violates foreign key constraint'), {
      code: '23503',
    });
    const inUseDb = createMockDb({
      showtimes: [
        createChain({ firstResult: { id: SHOWTIME_ID, status: 'draft' } }),
        createChain({ throwOnDel: fkError }),
      ],
    });
    await expect(createShowtimeService({ db: inUseDb.db }).remove(SHOWTIME_ID)).rejects.toMatchObject({
      status: 409,
      code: 'SHOWTIME_IN_USE',
    });
  });
});
