import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../src/db/knex.js';
import { buildAuditoriumSeats, DEMO_AUDITORIUMS } from '../src/db/seeds/02_cinemas_auditoriums_seats.js';
import { DEMO_GENRES, DEMO_MOVIES } from '../src/db/seeds/03_genres_movies.js';
import { buildPricingRules, DEMO_CONCESSIONS } from '../src/db/seeds/04_pricing_and_concessions.js';
import {
  buildRichBookingPlans,
  buildRichShowtimeSpecs,
  RICH_BOOKING_CODE_PREFIX,
  RICH_DEMO_MOVIES,
  seed as runRichDemoSeed,
  shouldRunRichDemoSeed,
} from '../src/db/seeds/06_demo_rich_data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_PUBLIC_DIR = path.resolve(__dirname, '../../../apps/web/public');

describe('06_demo_rich_data seed builders & assets', () => {
  it('shouldRunRichDemoSeed tự tắt trên test và bật trên dev/prod, ưu tiên DB_SEED_RICH', () => {
    expect(shouldRunRichDemoSeed({ NODE_ENV: 'development' })).toBe(true);
    expect(shouldRunRichDemoSeed({ NODE_ENV: 'production' })).toBe(true);
    expect(shouldRunRichDemoSeed({ NODE_ENV: 'test' })).toBe(false);
    expect(shouldRunRichDemoSeed({ NODE_ENV: 'development', VITEST: 'true' })).toBe(false);
    expect(shouldRunRichDemoSeed({ NODE_ENV: 'test', VITEST: 'true', DB_SEED_RICH: 'true' })).toBe(true);
    expect(shouldRunRichDemoSeed({ NODE_ENV: 'production', DB_SEED_RICH: 'false' })).toBe(false);
  });

  it('danh mục phim mở rộng hợp lệ, không trùng slug với phim nền và mọi ảnh poster/combo đều tồn tại', () => {
    const validGenreSlugs = new Set(DEMO_GENRES.map((genre) => genre.slug));
    const baseSlugs = new Set(DEMO_MOVIES.map((movie) => movie.slug));
    const richSlugs = new Set();

    for (const movie of RICH_DEMO_MOVIES) {
      expect(movie.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(baseSlugs.has(movie.slug)).toBe(false);
      expect(richSlugs.has(movie.slug)).toBe(false);
      richSlugs.add(movie.slug);

      expect(movie.duration_minutes).toBeGreaterThan(0);
      expect(['P', 'K', 'T13', 'T16', 'T18']).toContain(movie.age_rating);
      expect(['coming_soon', 'now_showing', 'ended']).toContain(movie.status);
      expect(movie.genreSlugs.length).toBeGreaterThan(0);
      for (const slug of movie.genreSlugs) {
        expect(validGenreSlugs.has(slug)).toBe(true);
      }
    }

    for (const movie of [...DEMO_MOVIES, ...RICH_DEMO_MOVIES]) {
      const relative = movie.poster_url.replace(/^\//, '');
      expect(fs.existsSync(path.join(WEB_PUBLIC_DIR, relative))).toBe(true);
    }

    for (const item of DEMO_CONCESSIONS) {
      const relative = item.image_url.replace(/^\//, '');
      expect(fs.existsSync(path.join(WEB_PUBLIC_DIR, relative))).toBe(true);
    }
  });

  it('buildRichShowtimeSpecs sinh lịch 60 ngày không chồng lấp giờ chiếu trong cùng phòng', () => {
    const now = new Date('2026-12-27T05:00:00.000Z');
    const movies = [...DEMO_MOVIES, ...RICH_DEMO_MOVIES].map((movie, idx) => ({
      id: `movie-${idx + 1}`,
      slug: movie.slug,
      duration_minutes: movie.duration_minutes,
      status: movie.status,
    }));
    const auditoriums = DEMO_AUDITORIUMS.map((aud, idx) => ({
      id: `aud-${idx + 1}`,
      cinema_id: `cinema-${aud.cinemaSlug}`,
      name: aud.name,
      format: aud.format,
    }));

    const specs = buildRichShowtimeSpecs({ now, cleaningMinutes: 15, movies, auditoriums });
    expect(specs.length).toBeGreaterThan(1400);

    const statuses = new Set(specs.map((spec) => spec.status));
    expect(statuses.has('completed')).toBe(true);
    expect(statuses.has('on_sale')).toBe(true);
    expect(statuses.has('draft')).toBe(true);

    // Kiểm tra bất biến không chồng lấp [startsAt, endsAt) trong từng phòng
    const byAuditorium = new Map();
    for (const spec of specs) {
      expect(spec.endsAt.getTime()).toBeGreaterThan(spec.startsAt.getTime());
      const list = byAuditorium.get(spec.auditoriumId) ?? [];
      list.push(spec);
      byAuditorium.set(spec.auditoriumId, list);
    }

    for (const list of byAuditorium.values()) {
      list.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
      for (let i = 1; i < list.length; i += 1) {
        expect(list[i].startsAt.getTime()).toBeGreaterThanOrEqual(list[i - 1].endsAt.getTime());
      }
    }
  });

  it('buildRichBookingPlans sinh đơn hợp lệ, không đặt trùng ghế, đủ cặp ghế đôi và khớp tổng tiền', () => {
    const now = new Date('2026-12-27T05:00:00.000Z');
    const movies = [...DEMO_MOVIES, ...RICH_DEMO_MOVIES].map((movie, idx) => ({
      id: `movie-${idx + 1}`,
      slug: movie.slug,
      duration_minutes: movie.duration_minutes,
      status: movie.status,
    }));
    const auditoriums = DEMO_AUDITORIUMS.map((aud, idx) => ({
      id: `aud-${idx + 1}`,
      cinema_id: `cinema-${aud.cinemaSlug}`,
      name: aud.name,
      format: aud.format,
      rowCount: aud.rowCount,
      colCount: aud.colCount,
    }));

    const showtimes = buildRichShowtimeSpecs({ now, cleaningMinutes: 15, movies, auditoriums }).map((spec, idx) => ({
      id: `st-${String(idx + 1).padStart(4, '0')}`,
      auditorium_id: spec.auditoriumId,
      format: spec.format,
      starts_at: spec.startsAt,
      status: spec.status,
    }));

    const seatsByAuditorium = new Map();
    const seatById = new Map();
    for (const aud of auditoriums) {
      const seats = buildAuditoriumSeats({
        auditoriumId: aud.id,
        rowCount: aud.rowCount,
        colCount: aud.colCount,
      }).map((seat, idx) => {
        const fullSeat = { ...seat, id: `${aud.id}-seat-${idx + 1}`, is_active: true };
        seatById.set(fullSeat.id, fullSeat);
        return fullSeat;
      });
      seatsByAuditorium.set(aud.id, seats);
    }

    const pricingMap = new Map(
      buildPricingRules().map((rule) => [
        `${rule.format}:${rule.seat_type}:${rule.day_type}:${rule.time_slot}`,
        rule.price_vnd,
      ]),
    );
    const concessions = DEMO_CONCESSIONS.map((item, idx) => ({
      id: `con-${idx + 1}`,
      price_vnd: item.price_vnd,
    }));
    const customers = [
      { id: 'cust-1', email: 'customer01@cinemavn.demo', full_name: 'Nguyễn Văn An', phone: '0901000004' },
      { id: 'cust-2', email: 'customer02@cinemavn.demo', full_name: 'Phạm Thị Bình', phone: '0901000005' },
    ];

    const plans = buildRichBookingPlans({
      now,
      showtimes,
      seatsByAuditorium,
      pricingMap,
      concessions,
      customers,
      staffUserId: 'staff-1',
    });

    expect(plans.length).toBeGreaterThan(150);

    const seenCodes = new Set();
    const activeShowtimeSeats = new Set();
    let confirmedCount = 0;
    let checkedInCount = 0;
    let customerOwnedCount = 0;

    for (const plan of plans) {
      expect(plan.bookingCode).toMatch(new RegExp(`^${RICH_BOOKING_CODE_PREFIX}-[0-9]{8}-[0-9]{4}$`));
      expect(seenCodes.has(plan.bookingCode)).toBe(false);
      seenCodes.add(plan.bookingCode);

      if (plan.status === 'confirmed') confirmedCount += 1;
      if (plan.checkedInAt) checkedInCount += 1;
      if (plan.userId) customerOwnedCount += 1;

      const seatsSum = plan.seatItems.reduce((sum, item) => sum + item.priceVnd, 0);
      const concessionsSum = plan.concessionItems.reduce((sum, item) => sum + item.unitPriceVnd * item.quantity, 0);
      expect(plan.totalAmountVnd).toBe(seatsSum + concessionsSum);
      expect(plan.totalAmountVnd).toBeGreaterThan(0);

      // Không trùng ghế hoạt động trong cùng suất chiếu và luôn đặt đủ cặp ghế đôi
      const coupleCounts = new Map();
      for (const item of plan.seatItems) {
        const seat = seatById.get(item.seatId);
        expect(seat).toBeDefined();
        if (seat.seat_type === 'couple' && seat.couple_group) {
          coupleCounts.set(seat.couple_group, (coupleCounts.get(seat.couple_group) ?? 0) + 1);
        }
        if (item.isActive) {
          const key = `${plan.showtimeId}:${item.seatId}`;
          expect(activeShowtimeSeats.has(key)).toBe(false);
          activeShowtimeSeats.add(key);
        }
      }
      for (const pairCount of coupleCounts.values()) {
        expect(pairCount).toBe(2);
      }
    }

    expect(confirmedCount).toBeGreaterThan(100);
    expect(checkedInCount).toBeGreaterThan(80);
    expect(customerOwnedCount).toBeGreaterThan(30);
  });
});

const TEST_DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!TEST_DB_URL)('06_demo_rich_data integration trên PostgreSQL thật', () => {
  let db;

  beforeAll(async () => {
    db = createDb(TEST_DB_URL, { pool: { max: 2 } });
    await db.migrate.latest();
    await db.seed.run();
  }, 60_000);

  afterAll(async () => {
    if (db) {
      await db.destroy();
    }
  });

  it('chạy seed(db, { force: true }) hai lần liên tiếp trên PostgreSQL không lỗi và không tạo trùng', async () => {
    const fixedNow = new Date('2026-12-27T05:00:00.000Z');
    await runRichDemoSeed(db, { force: true, now: fixedNow });

    const [moviesFirst, showtimesFirst, bookingsFirst] = await Promise.all([
      db('movies').count({ total: '*' }).first(),
      db('showtimes').count({ total: '*' }).first(),
      db('bookings').where('booking_code', 'like', `${RICH_BOOKING_CODE_PREFIX}-%`).count({ total: '*' }).first(),
    ]);

    expect(Number(moviesFirst.total)).toBeGreaterThanOrEqual(DEMO_MOVIES.length + RICH_DEMO_MOVIES.length);
    expect(Number(showtimesFirst.total)).toBeGreaterThan(1000);
    expect(Number(bookingsFirst.total)).toBeGreaterThan(500);

    // Chạy lại lần 2 với cùng mốc thời gian phải giữ nguyên số lượng bản ghi
    await runRichDemoSeed(db, { force: true, now: fixedNow });

    const [moviesSecond, showtimesSecond, bookingsSecond] = await Promise.all([
      db('movies').count({ total: '*' }).first(),
      db('showtimes').count({ total: '*' }).first(),
      db('bookings').where('booking_code', 'like', `${RICH_BOOKING_CODE_PREFIX}-%`).count({ total: '*' }).first(),
    ]);

    expect(Number(moviesSecond.total)).toBe(Number(moviesFirst.total));
    expect(Number(showtimesSecond.total)).toBe(Number(showtimesFirst.total));
    expect(Number(bookingsSecond.total)).toBe(Number(bookingsFirst.total));
  }, 60_000);
});
