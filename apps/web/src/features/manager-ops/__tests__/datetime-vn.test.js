import { describe, expect, it } from 'vitest';
import {
  estimateShowtimeEndsAtIso,
  getMinVnDateTimeLocal,
  isoUtcToVnDateTimeLocal,
  vnDateFilterToIsoBound,
  vnDateTimeLocalToIsoUtc,
} from '@/features/manager-ops/datetime-vn';

describe('manager-ops Vietnam datetime (+07:00) helpers', () => {
  it('converts datetime-local string in Vietnam timezone (+07:00) to UTC ISO', () => {
    expect(vnDateTimeLocalToIsoUtc('2026-12-26T19:30')).toBe('2026-12-26T12:30:00.000Z');
    expect(vnDateTimeLocalToIsoUtc('2026-12-27T00:15')).toBe('2026-12-26T17:15:00.000Z');
    expect(vnDateTimeLocalToIsoUtc('')).toBeNull();
    expect(vnDateTimeLocalToIsoUtc('invalid')).toBeNull();
  });

  it('converts UTC ISO string back to Vietnam datetime-local string', () => {
    expect(isoUtcToVnDateTimeLocal('2026-12-26T12:30:00.000Z')).toBe('2026-12-26T19:30');
    expect(isoUtcToVnDateTimeLocal('2026-12-26T17:15:00.000Z')).toBe('2026-12-27T00:15');
    expect(isoUtcToVnDateTimeLocal('')).toBe('');
  });

  it('estimates showtime endsAt by adding movie duration and 15m cleaning buffer', () => {
    // 19:00 UTC+7 (12:00Z) + 110p + 15p = 14:05Z
    expect(estimateShowtimeEndsAtIso('2026-12-26T19:00', 110, 15)).toBe('2026-12-26T14:05:00.000Z');
    expect(estimateShowtimeEndsAtIso('', 110, 15)).toBeNull();
  });

  it('computes minimum future datetime-local and Vietnam day filter bounds', () => {
    const fixedNow = new Date('2026-12-25T12:00:00.000Z'); // 19:00 UTC+7
    expect(getMinVnDateTimeLocal(fixedNow, 15)).toBe('2026-12-25T19:15');

    expect(vnDateFilterToIsoBound('2026-12-25', 'start')).toBe('2026-12-24T17:00:00.000Z');
    expect(vnDateFilterToIsoBound('2026-12-25', 'end')).toBe('2026-12-25T16:59:59.999Z');
    expect(vnDateFilterToIsoBound('', 'start')).toBeUndefined();
  });
});
