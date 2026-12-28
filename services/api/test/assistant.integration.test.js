import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDb } from '../src/db/knex.js';
import { DEMO_SHOWTIMES } from '../src/db/seeds/05_showtimes.js';
import { createAssistantContextLoader } from '../src/modules/assistant/assistant.context.js';
import { buildSystemInstruction } from '../src/modules/assistant/assistant.prompt.js';

/** Kiểm thử truy vấn ngữ cảnh trợ lý ảo trên PostgreSQL 17 thật với dữ liệu seed. */
const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const SEED_DATE = DEMO_SHOWTIMES[0].startsAt.slice(0, 10);
const SEED_MIDDAY = new Date(`${SEED_DATE}T09:00:00.000Z`);
const OUT_OF_WINDOW_DATE = new Date(SEED_MIDDAY.getTime() - 12 * 24 * 60 * 60 * 1000);

describe.skipIf(!DB_URL)('Ngữ cảnh trợ lý ảo (PostgreSQL 17)', () => {
  let db;
  let loadContext;

  beforeAll(async () => {
    db = createDb(DB_URL);
    vi.stubEnv('BCRYPT_ROUNDS', '4');
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();
    loadContext = createAssistantContextLoader({ db });
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await db?.destroy();
  });

  it('chỉ lấy suất đang bán chưa chiếu, giá đúng khung giờ, bảng giá đủ ô', async () => {
    const context = await loadContext(SEED_MIDDAY);

    // Seed ngày Thứ Ba tương lai: 07:00Z đã chiếu, 08:00Z và 11:30Z là bản nháp.
    expect(context.showtimes.map((s) => s.startsAt.toISOString())).toEqual([
      `${SEED_DATE}T10:00:00.000Z`,
      `${SEED_DATE}T12:00:00.000Z`,
      `${SEED_DATE}T13:00:00.000Z`,
    ]);
    expect(context.showtimesTruncated).toBe(false);
    // IMAX, thứ Ba, khung 17:00-22:00: ghế thường, VIP, đôi (cả cặp).
    expect(context.showtimes[1]).toMatchObject({ format: 'IMAX', seatPricesVnd: [180000, 200000, 290000] });

    const text = buildSystemInstruction({
      context,
      now: SEED_MIDDAY,
      policy: { seatHoldMinutes: 7, maxSeats: 8, cancelMinMinutes: 120 },
    });
    expect(text).toContain('|IMAX|19:00 (180/200/290)');
    // Đủ 24 dòng: 3 định dạng x 2 loại ngày x 4 khung giờ, mỗi dòng đủ 3 loại ghế.
    const priceLines = text.split('\n').filter((line) => /^Vé (2D|3D|IMAX), /.test(line));
    expect(priceLines).toHaveLength(24);
    const saturday3d = priceLines.find((line) => line.startsWith('Vé 3D, Thứ 7, Chủ nhật, chiếu lúc 12:00-17:00: '));
    for (const price of ['ghế thường 135', 'ghế VIP 155', 'ghế đôi 245']) expect(saturday3d).toContain(price);
  });

  it('bỏ suất ở phòng tạm ngưng và suất của phim đã ngừng chiếu', async () => {
    const now = SEED_MIDDAY;
    const [first, second] = await db('showtimes')
      .where({ status: 'on_sale' })
      .where('starts_at', '>', now)
      .orderBy('starts_at')
      .select('id', 'movie_id', 'auditorium_id');
    const total = (await loadContext(now)).showtimes.length;

    const { status } = await db('movies').where({ id: first.movie_id }).first('status');
    await db('movies').where({ id: first.movie_id }).update({ status: 'ended' });
    const withoutEnded = await loadContext(now);
    await db('movies').where({ id: first.movie_id }).update({ status });
    expect(withoutEnded.showtimes.length).toBeLessThan(total);

    await db('auditoriums').where({ id: second.auditorium_id }).update({ is_active: false });
    const withoutRoom = await loadContext(now);
    await db('auditoriums').where({ id: second.auditorium_id }).update({ is_active: true });
    expect(withoutRoom.showtimes.length).toBeLessThan(total);
  });

  it('bỏ phim đã ngừng chiếu và suất ngoài 7 ngày tới', async () => {
    const context = await loadContext(OUT_OF_WINDOW_DATE);
    const ended = await db('movies').where({ status: 'ended' }).pluck('title');

    expect(context.showtimes).toEqual([]);
    expect(context.movies.length).toBeGreaterThan(0);
    expect(context.movies[0].status).toBe('now_showing');
    expect(context.movies.some((movie) => ended.includes(movie.title))).toBe(false);
    expect(context.movies.some((movie) => movie.genres.length > 0)).toBe(true);
    expect(context.pricingRules).toHaveLength(72);
    expect(context.concessions.length).toBeGreaterThan(0);
    expect(context.cinemas.length).toBeGreaterThan(0);
  });
});
