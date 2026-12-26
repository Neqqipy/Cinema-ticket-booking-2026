import { BookingLookupResponseSchema } from '@cinema/shared-schemas/bookings';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/http/errors.js';

const SAMPLE_LOOKUP = {
  bookingCode: 'CVN-ABCD2345',
  status: 'confirmed',
  customer: {
    name: 'Nguyễn Văn An',
    emailMasked: 'ng***n@e***.com',
    phoneMasked: '090****567',
  },
  showtime: {
    id: '55555555-5555-4555-8555-555555555501',
    startsAt: '2026-12-26T12:30:00.000Z',
    endsAt: '2026-12-26T14:40:00.000Z',
    format: '2D',
    status: 'on_sale',
    movie: {
      id: '11111111-1111-4111-8111-111111111101',
      slug: 'mai-2026',
      title: 'Mai',
      posterUrl: null,
      ageRating: 'T18',
      durationMinutes: 131,
    },
    cinema: {
      id: '22222222-2222-4222-8222-222222222201',
      name: 'CineVN Nguyễn Văn Cừ',
      address: '227 Nguyễn Văn Cừ, Quận 5',
      city: 'TP. Hồ Chí Minh',
    },
    auditorium: {
      id: '33333333-3333-4333-8333-333333333301',
      name: 'Phòng 1',
    },
  },
  tickets: [
    {
      seatId: '44444444-4444-4444-8444-444444444401',
      rowLabel: 'A',
      seatNumber: 1,
      seatCode: 'A1',
      seatType: 'standard',
      coupleGroup: null,
      priceVnd: 95000,
    },
  ],
  concessions: [],
  ticketsTotalVnd: 95000,
  concessionsTotalVnd: 0,
  totalAmountVnd: 95000,
  qrPayload: `CVN-ABCD2345.${'a'.repeat(64)}`,
  checkedInAt: null,
  createdAt: '2026-12-25T15:00:00.000Z',
};

describe('POST /api/v1/bookings/lookup (routes #40)', () => {
  it('trả 200 kèm Cache-Control: no-store, chuẩn hóa mã in hoa + email chữ thường và không lộ PII thô', async () => {
    const lookupBookingByCode = vi.fn().mockResolvedValue(SAMPLE_LOOKUP);
    const app = createApp({
      bookingsService: { createBooking: vi.fn(), lookupBookingByCode },
    });

    const res = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: '  cvn-abcd2345 ', email: '  NguyenVanAn@Example.COM  ' });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(lookupBookingByCode).toHaveBeenCalledWith({
      bookingCode: 'CVN-ABCD2345',
      email: 'nguyenvanan@example.com',
    });
    expect(BookingLookupResponseSchema.parse(res.body)).toEqual({ data: SAMPLE_LOOKUP });
    expect(res.body.data).not.toHaveProperty('userId');
    expect(res.body.data).not.toHaveProperty('customerEmail');
    expect(res.body.data).not.toHaveProperty('customerPhone');
  });

  it('trả 404 BOOKING_NOT_FOUND kèm Cache-Control: no-store khi không tìm thấy hoặc sai email (chống IDOR)', async () => {
    const lookupBookingByCode = vi
      .fn()
      .mockRejectedValue(
        new HttpError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé phù hợp với mã đặt chỗ và email'),
      );
    const app = createApp({
      bookingsService: { createBooking: vi.fn(), lookupBookingByCode },
    });

    const res = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: 'CVN-ABCD2345', email: 'sai@example.com' });

    expect(res.status).toBe(404);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.error.code).toBe('BOOKING_NOT_FOUND');
  });

  it('trả 422 VALIDATION_ERROR khi thiếu bookingCode hoặc email sai định dạng', async () => {
    const lookupBookingByCode = vi.fn();
    const app = createApp({
      bookingsService: { createBooking: vi.fn(), lookupBookingByCode },
    });

    const missing = await request(app).post('/api/v1/bookings/lookup').send({});
    expect(missing.status).toBe(422);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(missing.headers['cache-control']).toBe('no-store');

    const badEmail = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: 'CVN-ABCD2345', email: 'khong-hop-le' });
    expect(badEmail.status).toBe(422);
    expect(badEmail.body.error.details[0].field).toBe('email');
    expect(lookupBookingByCode).not.toHaveBeenCalled();
  });

  it('trả 429 BOOKING_LOOKUP_RATE_LIMITED khi vượt quá giới hạn tần suất tra cứu', async () => {
    const lookupBookingByCode = vi.fn().mockResolvedValue(SAMPLE_LOOKUP);
    const app = createApp({
      bookingsService: { createBooking: vi.fn(), lookupBookingByCode },
      bookingLookupRateLimitMax: 2,
      bookingLookupRateLimitWindowMs: 60000,
    });

    const payload = { bookingCode: 'CVN-ABCD2345', email: 'nguyenvanan@example.com' };
    const r1 = await request(app).post('/api/v1/bookings/lookup').send(payload);
    const r2 = await request(app).post('/api/v1/bookings/lookup').send(payload);
    const r3 = await request(app).post('/api/v1/bookings/lookup').send(payload);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('BOOKING_LOOKUP_RATE_LIMITED');
    expect(r3.headers['cache-control']).toBe('no-store');
  });
});
