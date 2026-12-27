import { CancelBookingResponseSchema } from '@cinema/shared-schemas/bookings';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/http/errors.js';

const SAMPLE_CANCEL_RESULT = {
  bookingCode: 'CVN-ABCD2345',
  status: 'cancelled',
  refundAmountVnd: 279000,
  refunded: true,
  refundStatus: 'refunded',
  releasedSeatCount: 2,
  cancelledAt: '2026-12-26T10:00:00.000Z',
};

describe('POST /api/v1/bookings/cancel (routes #43)', () => {
  it('cho phép Customer đăng nhập hủy vé qua Bearer token và trả 200 kèm Cache-Control: no-store', async () => {
    const cancelBooking = vi.fn().mockResolvedValue(SAMPLE_CANCEL_RESULT);
    const accessTokens = {
      verify: vi.fn().mockResolvedValue({ userId: '11111111-1111-4111-8111-111111111111', role: 'customer' }),
    };
    const app = createApp({
      bookingsService: { createBooking: vi.fn(), lookupBookingByCode: vi.fn(), cancelBooking },
      accessTokens,
    });

    const res = await request(app)
      .post('/api/v1/bookings/cancel')
      .set('Authorization', 'Bearer valid.jwt.token')
      .send({ bookingCode: '  cvn-abcd2345 ', reason: '  Bận việc đột xuất ' });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(cancelBooking).toHaveBeenCalledWith({
      bookingCode: 'CVN-ABCD2345',
      email: undefined,
      reason: 'Bận việc đột xuất',
      userId: '11111111-1111-4111-8111-111111111111',
    });
    expect(CancelBookingResponseSchema.parse(res.body)).toEqual({ data: SAMPLE_CANCEL_RESULT });
  });

  it('cho phép Guest hủy vé kèm email và truyền chuẩn hóa vào service', async () => {
    const cancelBooking = vi.fn().mockResolvedValue(SAMPLE_CANCEL_RESULT);
    const app = createApp({
      bookingsService: { createBooking: vi.fn(), lookupBookingByCode: vi.fn(), cancelBooking },
    });

    const res = await request(app)
      .post('/api/v1/bookings/cancel')
      .send({ bookingCode: 'cvn-abcd2345', email: '  Khach@Example.COM ' });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(cancelBooking).toHaveBeenCalledWith({
      bookingCode: 'CVN-ABCD2345',
      email: 'khach@example.com',
      reason: undefined,
      userId: null,
    });
  });

  it('trả 404 / 409 đúng chuẩn ErrorResponseSchema khi sai quyền sở hữu hoặc sát giờ chiếu', async () => {
    const cancelBooking = vi
      .fn()
      .mockRejectedValueOnce(new HttpError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé phù hợp để hủy'))
      .mockRejectedValueOnce(
        new HttpError(409, 'BOOKING_CANCEL_CUTOFF_PASSED', 'Chỉ được hủy vé trước giờ chiếu tối thiểu 2 giờ'),
      );
    const app = createApp({
      bookingsService: { createBooking: vi.fn(), lookupBookingByCode: vi.fn(), cancelBooking },
    });

    const notFound = await request(app)
      .post('/api/v1/bookings/cancel')
      .send({ bookingCode: 'CVN-ABCD2345', email: 'sai@example.com' });
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('BOOKING_NOT_FOUND');
    expect(notFound.headers['cache-control']).toBe('no-store');

    const cutoff = await request(app)
      .post('/api/v1/bookings/cancel')
      .send({ bookingCode: 'CVN-ABCD2345', email: 'khach@example.com' });
    expect(cutoff.status).toBe(409);
    expect(cutoff.body.error.code).toBe('BOOKING_CANCEL_CUTOFF_PASSED');
  });

  it('trả 422 khi thiếu bookingCode hoặc email sai định dạng, và 429 khi vượt rate limit', async () => {
    const cancelBooking = vi.fn().mockResolvedValue(SAMPLE_CANCEL_RESULT);
    const app = createApp({
      bookingsService: { createBooking: vi.fn(), lookupBookingByCode: vi.fn(), cancelBooking },
      bookingCancelRateLimitMax: 2,
      bookingCancelRateLimitWindowMs: 60000,
    });

    const bad = await request(app)
      .post('/api/v1/bookings/cancel')
      .send({ bookingCode: 'CVN-ABCD2345', email: 'not-email' });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const ok1 = await request(app)
      .post('/api/v1/bookings/cancel')
      .send({ bookingCode: 'CVN-ABCD2345', email: 'khach@example.com' });
    const limited = await request(app)
      .post('/api/v1/bookings/cancel')
      .send({ bookingCode: 'CVN-ABCD2345', email: 'khach@example.com' });

    expect(ok1.status).toBe(200);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('BOOKING_CANCEL_RATE_LIMITED');
  });
});
