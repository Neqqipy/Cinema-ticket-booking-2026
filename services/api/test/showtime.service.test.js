import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '../src/http/errors.js';
import { MAX_CONCURRENT_RETRIES, createShowtimeService } from '../src/modules/showtimes/showtime.service.js';

const MOVIE_ID = '550e8400-e29b-41d4-a716-446655440001';
const AUDITORIUM_A = '550e8400-e29b-41d4-a716-446655440002';
const AUDITORIUM_B = '550e8400-e29b-41d4-a716-446655440005';
const AUDITORIUM_C = '550e8400-e29b-41d4-a716-446655440006';
const CINEMA_A = '550e8400-e29b-41d4-a716-446655440003';
const CINEMA_B = '550e8400-e29b-41d4-a716-446655440009';
const SHOWTIME_ID = '550e8400-e29b-41d4-a716-446655440004';
const FIXED_NOW = () => new Date('2026-12-20T00:00:00.000Z');

function createChain({
  firstResult,
  selectResult,
  insertResult,
  updateResult,
  delResult,
  throwOnFirst,
  throwOnSelect,
  throwOnInsert,
  throwOnUpdate,
  throwOnDel,
  onForUpdate,
} = {}) {
  const chain = {
    where: vi.fn(() => chain),
    whereIn: vi.fn(() => chain),
    andWhere: vi.fn(() => chain),
    whereNot: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    forUpdate: vi.fn(() => {
      onForUpdate?.();
      return chain;
    }),
    select: vi.fn(async () => {
      if (throwOnSelect) throw throwOnSelect;
      return selectResult ?? [];
    }),
    first: vi.fn(async () => {
      if (throwOnFirst) throw throwOnFirst;
      return firstResult;
    }),
    insert: vi.fn(() => ({
      returning: vi.fn(async () => {
        if (throwOnInsert) throw throwOnInsert;
        return insertResult ?? [];
      }),
    })),
    update: vi.fn(() => ({
      returning: vi.fn(async () => {
        if (throwOnUpdate) throw throwOnUpdate;
        return updateResult ?? [];
      }),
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

function createTransactionalMockDb(attemptQueues) {
  let attemptIndex = 0;
  const db = vi.fn(() => createChain());
  db.transaction = vi.fn(async (callback) => {
    const tableQueue = attemptQueues[attemptIndex] ?? {};
    attemptIndex += 1;
    const counters = new Map();
    const trx = vi.fn((tableName) => {
      const idx = counters.get(tableName) ?? 0;
      counters.set(tableName, idx + 1);
      const entries = tableQueue[tableName] ?? [];
      return entries[idx] ?? createChain();
    });
    return callback(trx);
  });
  return { db };
}

describe('createShowtimeService (unit nghiệp vụ, thứ tự khóa & retry stale-read)', () => {
  it('list trả danh sách rỗng ngay lập tức khi scopedCinemaId khác cinemaId người dùng truyền hoặc công khai lọc draft', async () => {
    const { db } = createMockDb({});
    const service = createShowtimeService({ db, now: FIXED_NOW });

    const result = await service.list(
      { page: 1, pageSize: 20, sortBy: 'startsAt', sortDir: 'asc', cinemaId: CINEMA_B },
      { scopedCinemaId: CINEMA_A },
    );

    expect(result).toEqual({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });

    const publicDraftResult = await service.list(
      { page: 1, pageSize: 20, sortBy: 'startsAt', sortDir: 'asc', status: 'draft' },
      { includeDraft: false },
    );
    expect(publicDraftResult).toEqual({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });

    const foreignManagerDraftResult = await service.list(
      { page: 1, pageSize: 20, sortBy: 'startsAt', sortDir: 'asc', status: 'draft', cinemaId: CINEMA_B },
      { includeDraft: false, draftCinemaId: CINEMA_A },
    );
    expect(foreignManagerDraftResult).toEqual({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });
    expect(db).not.toHaveBeenCalled();
  });

  it('getById tự động loại trừ suất chiếu draft ở chế độ công khai và chỉ mở draft đúng cụm rạp cho Manager', async () => {
    const publicChain = createChain({ firstResult: undefined });
    const managerChain = createChain({ firstResult: undefined });
    const { db } = createMockDb({ showtimes: [publicChain, managerChain] });
    const service = createShowtimeService({ db, now: FIXED_NOW });

    await expect(service.getById(SHOWTIME_ID, { includeDraft: false })).rejects.toMatchObject({
      status: 404,
      code: 'SHOWTIME_NOT_FOUND',
    });
    expect(publicChain.whereNot).toHaveBeenCalledWith({ status: 'draft' });

    await expect(service.getById(SHOWTIME_ID, { includeDraft: false, draftCinemaId: CINEMA_A })).rejects.toMatchObject({
      status: 404,
      code: 'SHOWTIME_NOT_FOUND',
    });
    const draftPredicate = managerChain.where.mock.calls.find((call) => typeof call[0] === 'function')?.[0];
    expect(draftPredicate).toBeTypeOf('function');
    const qb = { whereNot: vi.fn(), orWhere: vi.fn() };
    qb.whereNot.mockReturnValue(qb);
    draftPredicate(qb);
    expect(qb.whereNot).toHaveBeenCalledWith('status', 'draft');
    expect(qb.orWhere).toHaveBeenCalledWith('cinema_id', CINEMA_A);
  });

  it('create và update chặn 422 SHOWTIME_START_IN_PAST khi startsAt <= now()', async () => {
    const { db } = createMockDb({});
    const service = createShowtimeService({ db, now: FIXED_NOW });

    await expect(
      service.create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_A,
        startsAt: '2026-12-20T00:00:00.000Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'SHOWTIME_START_IN_PAST' });

    await expect(
      service.create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_A,
        startsAt: '2026-12-19T23:59:59.000Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'SHOWTIME_START_IN_PAST' });
    expect(db.transaction).not.toHaveBeenCalled();

    const updateDb = createTransactionalMockDb([
      {
        showtimes: [
          createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A } }),
          createChain({
            firstResult: {
              id: SHOWTIME_ID,
              movie_id: MOVIE_ID,
              auditorium_id: AUDITORIUM_A,
              cinema_id: CINEMA_A,
              starts_at: new Date('2026-12-22T12:00:00.000Z'),
              ends_at: new Date('2026-12-22T14:05:00.000Z'),
              format: '2D',
              status: 'draft',
            },
          }),
        ],
        auditoriums: [
          createChain({
            selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
          }),
        ],
        movies: [createChain({ firstResult: { id: MOVIE_ID, duration_minutes: 110, status: 'now_showing' } })],
      },
    ]);

    await expect(
      createShowtimeService({ db: updateDb.db, now: FIXED_NOW }).update(SHOWTIME_ID, {
        startsAt: '2026-12-19T12:00:00.000Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'SHOWTIME_START_IN_PAST' });
  });

  it('create trả 404 khi phòng chiếu không thuộc scopedCinemaId (chống IDOR)', async () => {
    const { db } = createMockDb({
      auditoriums: [
        createChain({
          selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_B, format: '2D', is_active: true }],
        }),
      ],
    });
    const service = createShowtimeService({ db, now: FIXED_NOW });

    await expect(
      service.create(
        { movieId: MOVIE_ID, auditoriumId: AUDITORIUM_A, startsAt: '2026-12-22T12:00:00Z' },
        { scopedCinemaId: CINEMA_A },
      ),
    ).rejects.toMatchObject({ status: 404, code: 'AUDITORIUM_NOT_FOUND' });
  });

  it('create trả 422 khi phòng chiếu ngưng hoạt động, lệch cụm rạp, phim đã ngừng chiếu hoặc sai định dạng', async () => {
    const inactiveDb = createMockDb({
      auditoriums: [
        createChain({
          selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: false }],
        }),
      ],
    });
    await expect(
      createShowtimeService({ db: inactiveDb.db, now: FIXED_NOW }).create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_A,
        startsAt: '2026-12-22T12:00:00Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'AUDITORIUM_INACTIVE' });

    const mismatchCinemaDb = createMockDb({
      auditoriums: [
        createChain({
          selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
        }),
      ],
    });
    await expect(
      createShowtimeService({ db: mismatchCinemaDb.db, now: FIXED_NOW }).create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_A,
        cinemaId: CINEMA_B,
        startsAt: '2026-12-22T12:00:00Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'CINEMA_AUDITORIUM_MISMATCH' });

    const endedMovieDb = createMockDb({
      auditoriums: [
        createChain({
          selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
        }),
      ],
      movies: [createChain({ firstResult: { id: MOVIE_ID, duration_minutes: 110, status: 'ended' } })],
    });
    await expect(
      createShowtimeService({ db: endedMovieDb.db, now: FIXED_NOW }).create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_A,
        startsAt: '2026-12-22T12:00:00Z',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'MOVIE_ENDED' });

    const formatMismatchDb = createMockDb({
      auditoriums: [
        createChain({
          selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
        }),
      ],
      movies: [createChain({ firstResult: { id: MOVIE_ID, duration_minutes: 110, status: 'now_showing' } })],
    });
    await expect(
      createShowtimeService({ db: formatMismatchDb.db, now: FIXED_NOW }).create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_A,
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
        createChain({
          selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
        }),
      ],
      movies: [createChain({ firstResult: { id: MOVIE_ID, duration_minutes: 110, status: 'now_showing' } })],
      showtimes: [createChain({ firstResult: undefined }), createChain({ throwOnInsert: pgExclusionError })],
    });

    const service = createShowtimeService({ db, cleaningMinutes: 15, now: FIXED_NOW });

    await expect(
      service.create({
        movieId: MOVIE_ID,
        auditoriumId: AUDITORIUM_A,
        startsAt: '2026-12-22T12:00:00Z',
      }),
    ).rejects.toSatisfy((err) => err instanceof HttpError && err.status === 409 && err.code === 'SHOWTIME_CONFLICT');
  });

  it('update khóa auditoriums (id ASC) trước khi khóa showtimes và chặn sửa suất ngoài draft', async () => {
    const lockOrder = [];
    const audChain = createChain({
      selectResult: [
        { id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true },
        { id: AUDITORIUM_B, cinema_id: CINEMA_A, format: '2D', is_active: true },
      ],
      onForUpdate: () => lockOrder.push('auditoriums'),
    });
    const showtimeLockChain = createChain({
      firstResult: {
        id: SHOWTIME_ID,
        movie_id: MOVIE_ID,
        auditorium_id: AUDITORIUM_B,
        cinema_id: CINEMA_A,
        starts_at: new Date('2026-12-22T12:00:00Z'),
        ends_at: new Date('2026-12-22T14:05:00Z'),
        format: '2D',
        status: 'on_sale',
      },
      onForUpdate: () => lockOrder.push('showtimes'),
    });

    const { db } = createTransactionalMockDb([
      {
        showtimes: [createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_B } }), showtimeLockChain],
        auditoriums: [audChain],
      },
    ]);

    await expect(
      createShowtimeService({ db }).update(SHOWTIME_ID, { auditoriumId: AUDITORIUM_A }),
    ).rejects.toMatchObject({ status: 409, code: 'SHOWTIME_NOT_EDITABLE' });

    expect(lockOrder).toEqual(['auditoriums', 'showtimes']);
    expect(audChain.whereIn).toHaveBeenCalledWith('id', [AUDITORIUM_A, AUDITORIUM_B]);
    expect(audChain.orderBy).toHaveBeenCalledWith('id', 'asc');
  });

  it('update thử lại bằng transaction mới khi gặp stale-read và thành công ở lần thử thứ 2', async () => {
    const updatedRow = {
      id: SHOWTIME_ID,
      movie_id: MOVIE_ID,
      auditorium_id: AUDITORIUM_C,
      cinema_id: CINEMA_A,
      starts_at: new Date('2026-12-22T12:00:00Z'),
      ends_at: new Date('2026-12-22T14:05:00Z'),
      format: '2D',
      status: 'draft',
      created_at: new Date('2026-12-20T10:00:00Z'),
      updated_at: new Date('2026-12-20T11:00:00Z'),
    };

    const { db } = createTransactionalMockDb([
      // Lần 1: đọc trước thấy phòng A, nhưng sau khi khóa phòng A & C thì suất chiếu đã bị đổi sang phòng B -> retry
      {
        showtimes: [
          createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A } }),
          createChain({
            firstResult: {
              ...updatedRow,
              auditorium_id: AUDITORIUM_B,
            },
          }),
        ],
        auditoriums: [
          createChain({
            selectResult: [
              { id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true },
              { id: AUDITORIUM_C, cinema_id: CINEMA_A, format: '2D', is_active: true },
            ],
          }),
        ],
      },
      // Lần 2: đọc trước thấy phòng B, khóa B & C, dữ liệu khớp -> cập nhật sang C thành công
      {
        showtimes: [
          createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_B } }),
          createChain({
            firstResult: {
              ...updatedRow,
              auditorium_id: AUDITORIUM_B,
            },
          }),
          createChain({ firstResult: undefined }),
          createChain({ updateResult: [updatedRow] }),
        ],
        auditoriums: [
          createChain({
            selectResult: [
              { id: AUDITORIUM_B, cinema_id: CINEMA_A, format: '2D', is_active: true },
              { id: AUDITORIUM_C, cinema_id: CINEMA_A, format: '2D', is_active: true },
            ],
          }),
        ],
        movies: [createChain({ firstResult: { id: MOVIE_ID, duration_minutes: 110, status: 'now_showing' } })],
      },
    ]);

    const result = await createShowtimeService({ db, now: FIXED_NOW }).update(SHOWTIME_ID, {
      auditoriumId: AUDITORIUM_C,
    });

    expect(db.transaction).toHaveBeenCalledTimes(2);
    expect(result.auditoriumId).toBe(AUDITORIUM_C);
  });

  it('update trả 409 CONCURRENT_MODIFICATION sau tối đa 3 lần stale-read liên tiếp', async () => {
    const makeStaleAttempt = () => ({
      showtimes: [
        createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A } }),
        createChain({
          firstResult: {
            id: SHOWTIME_ID,
            movie_id: MOVIE_ID,
            auditorium_id: AUDITORIUM_B,
            cinema_id: CINEMA_A,
            starts_at: new Date('2026-12-22T12:00:00Z'),
            ends_at: new Date('2026-12-22T14:05:00Z'),
            format: '2D',
            status: 'draft',
          },
        }),
      ],
      auditoriums: [
        createChain({
          selectResult: [
            { id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true },
            { id: AUDITORIUM_C, cinema_id: CINEMA_A, format: '2D', is_active: true },
          ],
        }),
      ],
    });

    const { db } = createTransactionalMockDb([makeStaleAttempt(), makeStaleAttempt(), makeStaleAttempt()]);

    await expect(
      createShowtimeService({ db }).update(SHOWTIME_ID, { auditoriumId: AUDITORIUM_C }),
    ).rejects.toMatchObject({ status: 409, code: 'CONCURRENT_MODIFICATION' });

    expect(db.transaction).toHaveBeenCalledTimes(MAX_CONCURRENT_RETRIES);
  });

  it('không nuốt hoặc retry lỗi PostgreSQL 40P01 (deadlock_detected) như stale-read', async () => {
    const deadlockError = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    const { db } = createTransactionalMockDb([
      {
        showtimes: [
          createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A } }),
          createChain({ throwOnFirst: deadlockError }),
        ],
        auditoriums: [
          createChain({
            selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
          }),
        ],
      },
    ]);

    await expect(
      createShowtimeService({ db }).update(SHOWTIME_ID, { startsAt: '2026-12-22T15:00:00Z' }),
    ).rejects.toMatchObject({ code: '40P01' });

    expect(db.transaction).toHaveBeenCalledTimes(1);
  });

  it('remove tuân thủ thứ tự khóa auditorium -> showtime, chặn xóa ngoài draft, retry stale-read và map 23503', async () => {
    const lockOrder = [];
    const onSaleDb = createTransactionalMockDb([
      {
        showtimes: [
          createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A } }),
          createChain({
            firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A, status: 'on_sale' },
            onForUpdate: () => lockOrder.push('showtimes'),
          }),
        ],
        auditoriums: [
          createChain({
            selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
            onForUpdate: () => lockOrder.push('auditoriums'),
          }),
        ],
      },
    ]);
    await expect(createShowtimeService({ db: onSaleDb.db }).remove(SHOWTIME_ID)).rejects.toMatchObject({
      status: 409,
      code: 'SHOWTIME_NOT_DELETABLE',
    });
    expect(lockOrder).toEqual(['auditoriums', 'showtimes']);

    const makeStaleRemove = () => ({
      showtimes: [
        createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A } }),
        createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_B, status: 'draft' } }),
      ],
      auditoriums: [
        createChain({
          selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
        }),
      ],
    });
    const staleRemoveDb = createTransactionalMockDb([makeStaleRemove(), makeStaleRemove(), makeStaleRemove()]);
    await expect(createShowtimeService({ db: staleRemoveDb.db }).remove(SHOWTIME_ID)).rejects.toMatchObject({
      status: 409,
      code: 'CONCURRENT_MODIFICATION',
    });
    expect(staleRemoveDb.db.transaction).toHaveBeenCalledTimes(MAX_CONCURRENT_RETRIES);

    const fkError = Object.assign(new Error('update or delete on table "showtimes" violates foreign key constraint'), {
      code: '23503',
    });
    const inUseDb = createTransactionalMockDb([
      {
        showtimes: [
          createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A } }),
          createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A, status: 'draft' } }),
          createChain({ throwOnDel: fkError }),
        ],
        auditoriums: [
          createChain({
            selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
          }),
        ],
      },
    ]);
    await expect(createShowtimeService({ db: inUseDb.db }).remove(SHOWTIME_ID)).rejects.toMatchObject({
      status: 409,
      code: 'SHOWTIME_IN_USE',
    });
  });

  it('transitionStatus giữ đúng thứ tự khóa auditoriums -> showtimes, giải phóng seat_holds và retry stale-read', async () => {
    const lockOrder = [];
    const seatHoldsChain = createChain({ delResult: 2 });
    const baseRow = {
      id: SHOWTIME_ID,
      movie_id: MOVIE_ID,
      auditorium_id: AUDITORIUM_A,
      cinema_id: CINEMA_A,
      starts_at: new Date('2026-12-22T12:00:00.000Z'),
      ends_at: new Date('2026-12-22T14:05:00.000Z'),
      format: '2D',
      status: 'on_sale',
      created_at: new Date('2026-12-20T10:00:00.000Z'),
      updated_at: new Date('2026-12-20T10:00:00.000Z'),
    };
    const { db } = createTransactionalMockDb([
      {
        showtimes: [
          createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A } }),
          createChain({ firstResult: baseRow, onForUpdate: () => lockOrder.push('showtimes') }),
          createChain({ updateResult: [{ ...baseRow, status: 'started' }] }),
        ],
        auditoriums: [
          createChain({
            selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
            onForUpdate: () => lockOrder.push('auditoriums'),
          }),
        ],
        seat_holds: [seatHoldsChain],
      },
    ]);

    const updated = await createShowtimeService({ db }).transitionStatus(SHOWTIME_ID, { status: 'started' });
    expect(updated.status).toBe('started');
    expect(lockOrder).toEqual(['auditoriums', 'showtimes']);
    expect(seatHoldsChain.del).toHaveBeenCalledTimes(1);

    const makeStaleTransition = () => ({
      showtimes: [
        createChain({ firstResult: { id: SHOWTIME_ID, auditorium_id: AUDITORIUM_A } }),
        createChain({ firstResult: { ...baseRow, auditorium_id: AUDITORIUM_B } }),
      ],
      auditoriums: [
        createChain({
          selectResult: [{ id: AUDITORIUM_A, cinema_id: CINEMA_A, format: '2D', is_active: true }],
        }),
      ],
    });
    const staleDb = createTransactionalMockDb([makeStaleTransition(), makeStaleTransition(), makeStaleTransition()]);
    await expect(
      createShowtimeService({ db: staleDb.db }).transitionStatus(SHOWTIME_ID, { status: 'started' }),
    ).rejects.toMatchObject({ status: 409, code: 'CONCURRENT_MODIFICATION' });
    expect(staleDb.db.transaction).toHaveBeenCalledTimes(MAX_CONCURRENT_RETRIES);
  });

  it('assertBookable chỉ chấp nhận on_sale, trả 404 khi thiếu suất và 422 khi không mở bán', async () => {
    const onSaleRow = {
      id: SHOWTIME_ID,
      movie_id: MOVIE_ID,
      auditorium_id: AUDITORIUM_A,
      cinema_id: CINEMA_A,
      starts_at: new Date('2026-12-22T12:00:00.000Z'),
      ends_at: new Date('2026-12-22T14:05:00.000Z'),
      format: '2D',
      status: 'on_sale',
      created_at: new Date('2026-12-20T10:00:00.000Z'),
      updated_at: new Date('2026-12-20T10:00:00.000Z'),
    };
    const { db } = createMockDb({
      showtimes: [
        createChain({ firstResult: onSaleRow }),
        createChain({ firstResult: { ...onSaleRow, status: 'started' } }),
        createChain({ firstResult: undefined }),
      ],
    });
    const service = createShowtimeService({ db });

    expect((await service.assertBookable(SHOWTIME_ID)).status).toBe('on_sale');
    await expect(service.assertBookable(SHOWTIME_ID)).rejects.toMatchObject({
      status: 422,
      code: 'SHOWTIME_NOT_ON_SALE',
    });
    await expect(service.assertBookable(SHOWTIME_ID)).rejects.toMatchObject({
      status: 404,
      code: 'SHOWTIME_NOT_FOUND',
    });
  });

  it('listBookings trả rỗng ngay lập tức khi scopedCinemaId khác cinemaId và listBookingsByShowtime trả 404 khi không thuộc cụm rạp', async () => {
    const { db } = createMockDb({
      showtimes: [createChain({ firstResult: undefined })],
    });
    const service = createShowtimeService({ db });

    const empty = await service.listBookings(
      { page: 1, pageSize: 20, sortBy: 'createdAt', sortDir: 'desc', cinemaId: CINEMA_B },
      { scopedCinemaId: CINEMA_A },
    );
    expect(empty).toEqual({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      summary: { confirmedCount: 0, totalAmountVnd: 0, totalSeats: 0 },
    });
    expect(db).not.toHaveBeenCalled();

    await expect(
      service.listBookingsByShowtime(
        SHOWTIME_ID,
        { page: 1, pageSize: 20, sortBy: 'createdAt', sortDir: 'desc' },
        { scopedCinemaId: CINEMA_A },
      ),
    ).rejects.toMatchObject({ status: 404, code: 'SHOWTIME_NOT_FOUND' });
  });

  it('listBookings trả rỗng sớm trước query booking_seats khi rows rỗng và chặn prototype key trong sortBy', async () => {
    const createBookingChain = ({ firstResult, selectResult } = {}) => {
      const chain = {
        join: vi.fn(() => chain),
        where: vi.fn(() => chain),
        andWhere: vi.fn(() => chain),
        whereIn: vi.fn(() => chain),
        whereRaw: vi.fn(() => chain),
        count: vi.fn(() => chain),
        select: vi.fn(() => chain),
        orderBy: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        first: vi.fn(async () => firstResult),
        offset: vi.fn(async () => selectResult ?? []),
      };
      return chain;
    };

    const countChain = createBookingChain({ firstResult: { total: '1' } });
    const summaryChain = createBookingChain({ firstResult: { confirmed_count: '1', total_amount_vnd: '120000' } });
    const seatSubqueryChain = createBookingChain();
    const seatCountChain = createBookingChain({ firstResult: { total_seats: '2' } });
    const rowsChain = createBookingChain({ selectResult: [] });
    const bookingQueue = [countChain, summaryChain, seatSubqueryChain, rowsChain];
    const db = vi.fn((tableName) => {
      if (tableName === 'bookings as b') {
        return bookingQueue.shift() ?? createBookingChain();
      }
      if (tableName === 'booking_seats as bs') {
        return seatCountChain;
      }
      throw new Error(`Không được truy vấn bảng thừa: ${tableName}`);
    });
    db.raw = vi.fn((sql) => sql);

    const result = await createShowtimeService({ db }).listBookings({
      page: 2,
      pageSize: 20,
      sortBy: 'toString',
      sortDir: 'desc',
    });

    expect(result).toEqual({
      data: [],
      meta: { page: 2, pageSize: 20, total: 1, totalPages: 1 },
      summary: { confirmedCount: 1, totalAmountVnd: 120000, totalSeats: 2 },
    });
    expect(rowsChain.orderBy).toHaveBeenNthCalledWith(1, 'b.created_at', 'desc');
    expect(seatSubqueryChain.andWhere).toHaveBeenCalledWith('b.status', 'confirmed');
    expect(db).toHaveBeenCalledTimes(5);
  });
});
