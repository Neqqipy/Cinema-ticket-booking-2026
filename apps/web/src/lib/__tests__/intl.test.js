import { describe, expect, it } from 'vitest';
import {
  VIETNAM_LOCALE,
  VIETNAM_TIMEZONE,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  formatPercent,
  formatTime,
} from '@/lib/intl';

describe('Vietnam Intl formatters', () => {
  it('exports the expected locale and timezone constants', () => {
    expect(VIETNAM_LOCALE).toBe('vi-VN');
    expect(VIETNAM_TIMEZONE).toBe('Asia/Ho_Chi_Minh');
  });

  describe('formatCurrency', () => {
    it('formats VND amounts according to specification', () => {
      expect(formatCurrency(95000)).toBe('95.000 ₫');
      expect(formatCurrency(541700000)).toBe('541.700.000 ₫');
      expect(formatCurrency(0)).toBe('0 ₫');
      expect(formatCurrency(-50000)).toBe('-50.000 ₫');
      expect(formatCurrency('85000')).toBe('85.000 ₫');
    });

    it('returns empty string for invalid currency inputs', () => {
      expect(formatCurrency(null)).toBe('');
      expect(formatCurrency(undefined)).toBe('');
      expect(formatCurrency('')).toBe('');
      expect(formatCurrency(Number.NaN)).toBe('');
      expect(formatCurrency('not-a-number')).toBe('');
    });
  });

  describe('formatDate and formatTime in Asia/Ho_Chi_Minh', () => {
    it('formats UTC timestamp to Vietnam date and 24-hour time', () => {
      // 2026-12-20T12:30:00Z = 19:30 20/12/2026 (UTC+7)
      const iso = '2026-12-20T12:30:00Z';
      expect(formatDate(iso)).toBe('20/12/2026');
      expect(formatTime(iso)).toBe('19:30');
      expect(formatDateTime(iso)).toBe('20/12/2026 19:30');
    });

    it('handles UTC day rollover into next day in Asia/Ho_Chi_Minh', () => {
      // 2026-12-19T18:30:00Z = 01:30 20/12/2026 (UTC+7)
      const iso = '2026-12-19T18:30:00Z';
      expect(formatDate(iso)).toBe('20/12/2026');
      expect(formatTime(iso)).toBe('01:30');
    });

    it('formats midnight as 00:00 using 24-hour h23 cycle', () => {
      // 2026-12-19T17:00:00Z = 00:00 20/12/2026 (UTC+7)
      const iso = '2026-12-19T17:00:00Z';
      expect(formatDate(iso)).toBe('20/12/2026');
      expect(formatTime(iso)).toBe('00:00');
    });

    it('accepts Date instances and Unix timestamps', () => {
      const date = new Date('2026-12-20T13:15:00Z');
      expect(formatTime(date)).toBe('20:15');
      expect(formatDate(date.getTime())).toBe('20/12/2026');
    });

    it('returns empty string for invalid date inputs', () => {
      expect(formatDate(null)).toBe('');
      expect(formatDate('invalid-date')).toBe('');
      expect(formatTime(undefined)).toBe('');
      expect(formatDateTime('')).toBe('');
    });
  });

  describe('formatNumber and formatPercent', () => {
    it('formats numbers and percentages with Vietnamese separators', () => {
      expect(formatNumber(1250)).toBe('1.250');
      expect(formatNumber(18.4, 1)).toBe('18,4');
      expect(formatPercent(18.4)).toBe('18,4%');
      expect(formatPercent(92, 0)).toBe('92%');
      expect(formatNumber(null)).toBe('');
      expect(formatPercent(Number.NaN)).toBe('');
    });
  });
});
