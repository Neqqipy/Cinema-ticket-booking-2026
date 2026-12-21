import { describe, expect, it } from 'vitest';
import { toShowtimeDto } from '../src/modules/showtimes/showtime.dto.js';
import {
  DEFAULT_CLEANING_MINUTES,
  computeShowtimeEndsAt,
  hasTimeOverlap,
} from '../src/modules/showtimes/showtime.schedule.js';

describe('showtime.schedule & showtime.dto', () => {
  it('tính endsAt bằng startsAt + thời lượng phim + thời gian dọn phòng mặc định (15 phút)', () => {
    expect(DEFAULT_CLEANING_MINUTES).toBe(15);

    const endsAt = computeShowtimeEndsAt('2026-12-22T12:00:00.000Z', 110);
    expect(endsAt.toISOString()).toBe('2026-12-22T14:05:00.000Z');
  });

  it('chuẩn hóa đúng múi giờ +07:00 sang UTC và xử lý qua nửa đêm UTC', () => {
    // 19:00+07:00 = 12:00Z; + 120 phút phim + 20 phút dọn phòng = 14:20Z
    const fromOffset = computeShowtimeEndsAt('2026-12-22T19:00:00+07:00', 120, 20);
    expect(fromOffset.toISOString()).toBe('2026-12-22T14:20:00.000Z');

    // 23:00Z + 90 phút phim + 0 phút dọn phòng = 00:30Z ngày hôm sau
    const crossingMidnight = computeShowtimeEndsAt(new Date('2026-12-22T23:00:00.000Z'), 90, 0);
    expect(crossingMidnight.toISOString()).toBe('2026-12-23T00:30:00.000Z');
  });

  it('ném RangeError khi tham số tính giờ không hợp lệ', () => {
    expect(() => computeShowtimeEndsAt('invalid-date', 100)).toThrow(RangeError);
    expect(() => computeShowtimeEndsAt('2026-12-22T12:00:00Z', 0)).toThrow(RangeError);
    expect(() => computeShowtimeEndsAt('2026-12-22T12:00:00Z', -10)).toThrow(RangeError);
    expect(() => computeShowtimeEndsAt('2026-12-22T12:00:00Z', 100, -1)).toThrow(RangeError);
  });

  it('hasTimeOverlap phát hiện chồng lấp và cho phép 2 suất nối tiếp sát mốc [startsAt, endsAt)', () => {
    const slotA = { startsAt: '2026-12-22T12:00:00Z', endsAt: '2026-12-22T14:05:00Z' };

    expect(hasTimeOverlap(slotA, { startsAt: '2026-12-22T14:05:00Z', endsAt: '2026-12-22T16:10:00Z' })).toBe(false);
    expect(hasTimeOverlap(slotA, { startsAt: '2026-12-22T10:00:00Z', endsAt: '2026-12-22T12:00:00Z' })).toBe(false);
    expect(hasTimeOverlap(slotA, { startsAt: '2026-12-22T14:04:59Z', endsAt: '2026-12-22T16:00:00Z' })).toBe(true);
    expect(hasTimeOverlap(slotA, { startsAt: '2026-12-22T12:30:00Z', endsAt: '2026-12-22T13:30:00Z' })).toBe(true);
    expect(hasTimeOverlap(slotA, { startsAt: '2026-12-22T11:00:00Z', endsAt: '2026-12-22T15:00:00Z' })).toBe(true);
  });

  it('toShowtimeDto ánh xạ đúng trường whitelist sang camelCase và chuẩn ISO UTC', () => {
    const dto = toShowtimeDto({
      id: 'st-1',
      movie_id: 'mv-1',
      auditorium_id: 'aud-1',
      cinema_id: 'cin-1',
      starts_at: new Date('2026-12-22T12:00:00.000Z'),
      ends_at: new Date('2026-12-22T14:05:00.000Z'),
      format: '2D',
      status: 'draft',
      created_at: '2026-12-20T10:00:00.000Z',
      updated_at: '2026-12-20T10:00:00.000Z',
      internal_note: 'should-not-leak',
    });

    expect(dto).toEqual({
      id: 'st-1',
      movieId: 'mv-1',
      auditoriumId: 'aud-1',
      cinemaId: 'cin-1',
      startsAt: '2026-12-22T12:00:00.000Z',
      endsAt: '2026-12-22T14:05:00.000Z',
      format: '2D',
      status: 'draft',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
    });
    expect(dto).not.toHaveProperty('internal_note');
  });
});
