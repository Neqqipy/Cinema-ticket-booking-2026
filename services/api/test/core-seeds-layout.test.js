import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR } from '../src/db/knex.js';
import {
  buildAuditoriumSeats,
  DEMO_AUDITORIUMS,
  DEMO_CINEMAS,
  NGUYEN_VAN_CU_SLUG,
} from '../src/db/seeds/02_cinemas_auditoriums_seats.js';
import { DEMO_GENRES, DEMO_MOVIES } from '../src/db/seeds/03_genres_movies.js';
import {
  buildPricingRules,
  DEMO_CONCESSIONS,
  DEMO_DAY_TYPES,
  DEMO_FORMATS,
  DEMO_SEAT_TYPES,
  DEMO_TIME_SLOTS,
} from '../src/db/seeds/04_pricing_and_concessions.js';

describe('Core DB seeds: sơ đồ ghế, bảng giá và tính nhất quán dữ liệu mẫu', () => {
  it('buildAuditoriumSeats sinh đúng số ghế, không trùng vị trí và mọi couple_group có đúng 2 ghế liền kề', () => {
    const cases = [
      { auditoriumId: 'aud-even', rowCount: 8, colCount: 10 },
      { auditoriumId: 'aud-odd', rowCount: 8, colCount: 9 },
      { auditoriumId: 'aud-imax', rowCount: 10, colCount: 12 },
    ];

    for (const spec of cases) {
      const seats = buildAuditoriumSeats(spec);
      expect(seats).toHaveLength(spec.rowCount * spec.colCount);

      const positions = new Set(seats.map((s) => `${s.row_label}-${s.seat_number}`));
      expect(positions.size).toBe(seats.length);

      const coupleGroups = new Map();
      for (const seat of seats) {
        if (seat.seat_type === 'couple') {
          expect(seat.couple_group).toMatch(/^[A-Z]-\d{2}$/);
          const list = coupleGroups.get(seat.couple_group) ?? [];
          list.push(seat);
          coupleGroups.set(seat.couple_group, list);
        } else {
          expect(seat.couple_group).toBeNull();
        }
      }

      expect(coupleGroups.size).toBe(Math.floor(spec.colCount / 2));
      for (const pair of coupleGroups.values()) {
        expect(pair).toHaveLength(2);
        expect(pair[0].row_label).toBe(pair[1].row_label);
        expect(Math.abs(pair[1].seat_number - pair[0].seat_number)).toBe(1);
      }

      if (spec.colCount % 2 === 1) {
        const lastRowLabel = String.fromCharCode(65 + spec.rowCount - 1);
        const oddLastSeat = seats.find((s) => s.row_label === lastRowLabel && s.seat_number === spec.colCount);
        expect(oddLastSeat).toMatchObject({ seat_type: 'standard', couple_group: null });
      }
    }
  });

  it('buildPricingRules phủ kín 24h [00:00:00, 24:00:00) không trùng, không hở cho mọi tổ hợp BR-04', () => {
    const rules = buildPricingRules();
    const expectedCount = DEMO_FORMATS.length * DEMO_SEAT_TYPES.length * DEMO_DAY_TYPES.length * DEMO_TIME_SLOTS.length;
    expect(rules).toHaveLength(expectedCount);

    const uniqueKeys = new Set();
    const byCombo = new Map();
    for (const rule of rules) {
      expect(rule.time_slot).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(Number.isInteger(rule.price_vnd) && rule.price_vnd >= 0).toBe(true);
      expect(rule.start_time < rule.end_time).toBe(true);

      const slotKey = `${rule.format}:${rule.seat_type}:${rule.day_type}:${rule.time_slot}`;
      expect(uniqueKeys.has(slotKey)).toBe(false);
      uniqueKeys.add(slotKey);

      const comboKey = `${rule.format}:${rule.seat_type}:${rule.day_type}`;
      const list = byCombo.get(comboKey) ?? [];
      list.push(rule);
      byCombo.set(comboKey, list);
    }

    for (const comboRules of byCombo.values()) {
      const sorted = [...comboRules].sort((a, b) => a.start_time.localeCompare(b.start_time));
      expect(sorted[0].start_time).toBe('00:00:00');
      expect(sorted[sorted.length - 1].end_time).toBe('24:00:00');
      for (let i = 1; i < sorted.length; i += 1) {
        expect(sorted[i].start_time).toBe(sorted[i - 1].end_time);
      }
    }
  });

  it('dữ liệu mẫu rạp, phòng, phim, thể loại và bắp nước nhất quán khóa tự nhiên', () => {
    const cinemaSlugs = new Set(DEMO_CINEMAS.map((c) => c.slug));
    expect(cinemaSlugs.has(NGUYEN_VAN_CU_SLUG)).toBe(true);
    for (const auditorium of DEMO_AUDITORIUMS) {
      expect(cinemaSlugs.has(auditorium.cinemaSlug)).toBe(true);
    }
    expect(new Set(DEMO_AUDITORIUMS.map((a) => a.format))).toEqual(new Set(['2D', '3D', 'IMAX']));

    const genreSlugs = new Set(DEMO_GENRES.map((g) => g.slug));
    for (const movie of DEMO_MOVIES) {
      expect(movie.genreSlugs.length).toBeGreaterThan(0);
      for (const slug of movie.genreSlugs) {
        expect(genreSlugs.has(slug)).toBe(true);
      }
    }

    const concessionCodes = new Set(DEMO_CONCESSIONS.map((c) => c.code));
    expect(concessionCodes.size).toBe(DEMO_CONCESSIONS.length);
    for (const item of DEMO_CONCESSIONS) {
      expect(item.code).toMatch(/^[A-Z0-9][A-Z0-9_]*$/);
      expect(Number.isInteger(item.price_vnd) && item.price_vnd >= 0).toBe(true);
    }
  });

  it('các file migration của Issue #6 sắp xếp đúng sau các migration Auth (#8)', () => {
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.js'))
      .sort();
    const authLastIndex = files.indexOf('20261218090200_create_email_verifications.js');
    const triggerIndex = files.indexOf('20261220095900_create_updated_at_trigger_fn.js');
    const cinemasIndex = files.indexOf('20261220100000_create_cinemas.js');
    const concessionsIndex = files.indexOf('20261220100700_create_concessions.js');

    expect(authLastIndex).toBeGreaterThanOrEqual(0);
    expect(triggerIndex).toBeGreaterThan(authLastIndex);
    expect(cinemasIndex).toBeGreaterThan(triggerIndex);
    expect(concessionsIndex).toBeGreaterThan(cinemasIndex);
  });
});
