import { describe, expect, it } from 'vitest';
import { SHOWTIME_STATUSES } from '@cinema/shared-schemas/showtimes';
import { HttpError } from '../src/http/errors.js';
import {
  SHOWTIME_ALLOWED_TRANSITIONS,
  assertShowtimeBookable,
  assertValidShowtimeTransition,
  canTransitionShowtimeStatus,
  getAllowedNextStatuses,
  isShowtimeBookable,
  shouldReleaseSeatHoldsOnTransition,
} from '../src/modules/showtimes/showtime.lifecycle.js';

describe('showtime.lifecycle (máy trạng thái và điều kiện mở bán)', () => {
  const expectedValidPairs = new Set([
    'draft->on_sale',
    'draft->cancelled',
    'on_sale->started',
    'on_sale->cancelled',
    'started->completed',
  ]);

  it('phủ toàn bộ ma trận 5x5 trạng thái: chỉ 5 cạnh hợp lệ được phép chuyển, 20 cạnh còn lại bị chặn 422', () => {
    for (const fromStatus of SHOWTIME_STATUSES) {
      for (const toStatus of SHOWTIME_STATUSES) {
        const key = `${fromStatus}->${toStatus}`;
        const shouldBeValid = expectedValidPairs.has(key);

        expect(canTransitionShowtimeStatus(fromStatus, toStatus), key).toBe(shouldBeValid);

        if (shouldBeValid) {
          expect(() => assertValidShowtimeTransition(fromStatus, toStatus), key).not.toThrow();
        } else {
          try {
            assertValidShowtimeTransition(fromStatus, toStatus);
            expect.unreachable(`Phải ném lỗi 422 cho ${key}`);
          } catch (err) {
            expect(err).toBeInstanceOf(HttpError);
            expect(err.status).toBe(422);
            expect(err.code).toBe('INVALID_SHOWTIME_STATUS_TRANSITION');
          }
        }
      }
    }
  });

  it('completed và cancelled là trạng thái kết thúc, trạng thái lạ trả danh sách rỗng', () => {
    expect(SHOWTIME_ALLOWED_TRANSITIONS.completed).toEqual([]);
    expect(SHOWTIME_ALLOWED_TRANSITIONS.cancelled).toEqual([]);
    expect(getAllowedNextStatuses('unknown_status')).toEqual([]);
    expect(canTransitionShowtimeStatus('unknown_status', 'on_sale')).toBe(false);
  });

  it('chỉ cho phép đặt vé khi suất chiếu ở trạng thái on_sale', () => {
    expect(isShowtimeBookable('on_sale')).toBe(true);
    expect(isShowtimeBookable({ status: 'on_sale' })).toBe(true);
    expect(() => assertShowtimeBookable({ status: 'on_sale' })).not.toThrow();

    for (const status of ['draft', 'started', 'completed', 'cancelled']) {
      expect(isShowtimeBookable(status), status).toBe(false);
      expect(isShowtimeBookable({ status }), status).toBe(false);
      try {
        assertShowtimeBookable({ status });
        expect.unreachable(`Phải chặn đặt vé khi status=${status}`);
      } catch (err) {
        expect(err).toBeInstanceOf(HttpError);
        expect(err.status).toBe(422);
        expect(err.code).toBe('SHOWTIME_NOT_ON_SALE');
      }
    }

    expect(isShowtimeBookable(null)).toBe(false);
    expect(isShowtimeBookable(undefined)).toBe(false);
  });

  it('chỉ giải phóng seat_holds khi chuyển sang started hoặc cancelled', () => {
    expect(shouldReleaseSeatHoldsOnTransition('started')).toBe(true);
    expect(shouldReleaseSeatHoldsOnTransition('cancelled')).toBe(true);
    expect(shouldReleaseSeatHoldsOnTransition('draft')).toBe(false);
    expect(shouldReleaseSeatHoldsOnTransition('on_sale')).toBe(false);
    expect(shouldReleaseSeatHoldsOnTransition('completed')).toBe(false);
  });
});
