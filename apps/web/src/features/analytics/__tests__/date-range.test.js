import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_MAX_RANGE_DAYS,
  detectActivePreset,
  formatCompactVnd,
  formatPeriodAxisLabel,
  formatPeriodFullLabel,
  getPresetDateRange,
  shouldUseCompactRankLabels,
  truncateAxisLabel,
  validateAnalyticsDateRange,
  wrapLabelToTwoLines,
} from '@/features/analytics/date-range';

describe('analytics date-range & formatting helpers', () => {
  const fixedNow = new Date('2026-12-25T10:00:00+07:00');

  it('computes preset date ranges accurately in Asia/Ho_Chi_Minh timezone', () => {
    expect(getPresetDateRange('7d', fixedNow)).toEqual({ from: '2026-12-19', to: '2026-12-25' });
    expect(getPresetDateRange('14d', fixedNow)).toEqual({ from: '2026-12-12', to: '2026-12-25' });
    expect(getPresetDateRange('30d', fixedNow)).toEqual({ from: '2026-11-26', to: '2026-12-25' });
    expect(getPresetDateRange('month', fixedNow)).toEqual({ from: '2026-12-01', to: '2026-12-25' });
  });

  it('detects active preset or custom range', () => {
    expect(detectActivePreset('2026-12-19', '2026-12-25', fixedNow)).toBe('7d');
    expect(detectActivePreset('2026-12-01', '2026-12-25', fixedNow)).toBe('month');
    expect(detectActivePreset('2026-12-10', '2026-12-20', fixedNow)).toBe('custom');
  });

  it('validates date range bounds and max span', () => {
    expect(validateAnalyticsDateRange('2026-12-01', '2026-12-25')).toBeNull();
    expect(validateAnalyticsDateRange('2026-12-26', '2026-12-25')).toContain('lớn hơn hoặc bằng');
    expect(validateAnalyticsDateRange('2026-02-30', '2026-03-01')).toContain('định dạng lịch');
    expect(validateAnalyticsDateRange('2025-01-01', '2026-12-25')).toContain(String(ANALYTICS_MAX_RANGE_DAYS));
  });

  it('formats chart axis labels, tooltip titles, and compact VND values', () => {
    expect(formatPeriodAxisLabel('2026-12-25', 'day')).toBe('25/12');
    expect(formatPeriodAxisLabel('2026-W52', 'week')).toBe('T52/26');
    expect(formatPeriodAxisLabel('2026-12', 'month')).toBe('12/26');

    expect(formatPeriodFullLabel('2026-12-25', '2026-12-25', 'day')).toBe('Ngày 25/12/2026');
    expect(formatPeriodFullLabel('2026-W52', '2026-12-21', 'week')).toBe('Tuần 52 (từ 21/12/2026)');
    expect(formatPeriodFullLabel('2026-12', '2026-12-01', 'month')).toBe('Tháng 12/2026');

    expect(formatCompactVnd(0)).toBe('0 ₫');
    expect(formatCompactVnd(500_000)).toBe('500K');
    expect(formatCompactVnd(12_500_000)).toBe('12,5 tr');
    expect(formatCompactVnd(1_200_000_000)).toBe('1,2 tỷ');

    expect(truncateAxisLabel('Đất Rừng Phương Nam', 12)).toBe('Đất Rừng Ph…');
    expect(truncateAxisLabel('Mai', 12)).toBe('Mai');

    expect(wrapLabelToTwoLines('Nguyễn Văn Cừ', 10)).toEqual(['Nguyễn', 'Văn Cừ']);
    expect(wrapLabelToTwoLines('Crescent Mall', 10)).toEqual(['Crescent', 'Mall']);
    expect(wrapLabelToTwoLines('Thảo Điền', 10)).toEqual(['Thảo Điền']);
    expect(wrapLabelToTwoLines('Đất Rừng Phương Nam', 16)).toEqual(['Đất Rừng', 'Phương Nam']);
    expect(wrapLabelToTwoLines('Mèo Con Du Ký', 16)).toEqual(['Mèo Con Du Ký']);

    // Khi mỗi cột quá hẹp so với nhãn dài nhất -> tự chuyển sang #1, #2... kèm chú giải
    expect(
      shouldUseCompactRankLabels({
        containerWidth: 280,
        itemCount: 5,
        labels: ['Biệt Đội Không Gian', 'Đất Rừng Phương Nam', 'Lật Mặt: Chuyến Tàu Đêm', 'Mèo Con Du Ký', 'Mai'],
        yAxisWidth: 54,
        horizontalMargin: 10,
      }),
    ).toBe(true);

    // Khi đủ độ rộng cột -> giữ nhãn chữ trực tiếp trên trục X
    expect(
      shouldUseCompactRankLabels({
        containerWidth: 520,
        itemCount: 5,
        labels: ['Biệt Đội Không Gian', 'Đất Rừng Phương Nam', 'Lật Mặt: Chuyến Tàu Đêm', 'Mèo Con Du Ký', 'Mai'],
        yAxisWidth: 54,
        horizontalMargin: 10,
      }),
    ).toBe(false);
  });
});
