import { CreateBookingResponseSchema, ErrorResponseSchema } from '@cinema/shared-schemas';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { generateBookingCode } from '../src/modules/bookings/booking-code.js';

const SHOWTIME_ID = '55555555-5555-4555-8555-555555555501';
const CONCESSION_ID = '77777777-7777-4777-8777-777777777701';
const VALID_TOKEN = '9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d';
const USER_ID = '11111111-1111-4111-8111-111111111111';

const SAMPLE_BOOKING_DTO = {
  id: '88888888-8888-4888-8888-888888888801',
  bookingCode: 'CVN-7K9P2M4X',
  userId: null,
  showtimeId: SHOWTIME_ID,
  customerName: 'Nguyễn Văn An',
  customerEmail: 'khach@example.com',
  customerPhone: '0901234567',
  status: 'pending_payment',
  tickets: [
    {
      seatId: '33333333-3333-4333-8333-333333333301',
      rowLabel: 'A',
      seatNumber: 1,
      seatCode: 'A1',
      seatType: 'standard',
      coupleGroup: null,
      priceVnd: 85000,
    },
  ],
  concessions: [
    {
      concessionId: CONCESSION_ID,
      code: 'COMBO_SOLO',
      name: 'Combo Solo',
      quantity: 1,
      unitPriceVnd: 89000,
      lineTotalVnd: 89000,
    },
  ],
  ticketsTotalVnd: 85000,
  concessionsTotalVnd: 89000,
  totalAmountVnd: 174000,
  payment: {
    id: '99999999-9999-4999-8999-999999999901',
    status: 'pending',
    amountVnd: 174000,
    checkoutUrl: '/checkout/99999999-9999-4999-8999-999999999901?token=signed-jwt',
  },
  createdAt: '2026-12-25T15:00:00.000Z',
};

describe('generateBookingCode', () => {
  it('sinh mã đặt chỗ dạng CVN-XXXXXXXX đúng định dạng không chứa ký tự dễ nhầm (0/O/1/I)', () => {
    const codes = new Set();
    for (let i = 0; i < 50; i += 1) {
      const code = generateBookingCode();
      expect(code).toMatch(/^CVN-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
      codes.add(code);
    }
    expect(codes.size).toBe(50);
  });
});

describe('Bookings routes (POST /api/v1/bookings)', () => {
  const accessTokens = {
    verify: vi.fn(async (token) => {
      if (token === 'valid.customer.jwt') {
        return { userId: USER_ID, role: 'customer', cinemaId: null };
      }
      throw new Error('Invalid token');
    }),
  };

  function buildApp({ rateLimitMax = 10 } = {}) {
    const bookingsService = {
      createBooking: vi.fn(async (input) => ({
        ...SAMPLE_BOOKING_DTO,
        userId: input.userId,
      })),
    };
    const app = createApp({
      bookingsService,
      accessTokens,
      bookingRateLimitMax: rateLimitMax,
      bookingRateLimitWindowMs: 60000,
    });
    return { app, bookingsService };
  }

  it('ưu tiên X-Hold-Token, gắn Cache-Control: no-store và trả 201 khớp CreateBookingResponseSchema', async () => {
    const { app, bookingsService } = buildApp();

    const res = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', VALID_TOKEN)
      .send({
        showtimeId: SHOWTIME_ID,
        concessions: [{ concessionId: CONCESSION_ID, quantity: 1 }],
        customer: { name: 'Nguyễn Văn An', email: 'khach@example.com', phone: '0901234567' },
        totalAmountVnd: 1,
      });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(() => CreateBookingResponseSchema.parse(res.body)).not.toThrow();
    expect(bookingsService.createBooking).toHaveBeenCalledWith({
      showtimeId: SHOWTIME_ID,
      holdToken: VALID_TOKEN,
      concessions: [{ concessionId: CONCESSION_ID, quantity: 1 }],
      customer: { name: 'Nguyễn Văn An', email: 'khach@example.com', phone: '0901234567' },
      userId: null,
    });
  });

  it('truyền userId từ JWT Bearer khi Khách hàng đã đăng nhập', async () => {
    const { app, bookingsService } = buildApp();

    const res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', 'Bearer valid.customer.jwt')
      .set('X-Hold-Token', VALID_TOKEN)
      .send({ showtimeId: SHOWTIME_ID });

    expect(res.status).toBe(201);
    expect(res.body.data.userId).toBe(USER_ID);
    expect(bookingsService.createBooking).toHaveBeenCalledWith({
      showtimeId: SHOWTIME_ID,
      holdToken: VALID_TOKEN,
      concessions: [],
      customer: undefined,
      userId: USER_ID,
    });
  });

  it('từ chối 422 khi X-Hold-Token sai định dạng hoặc showtimeId không phải UUID', async () => {
    const { app } = buildApp();

    const badHeader = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', 'short')
      .send({ showtimeId: SHOWTIME_ID });
    expect(badHeader.status).toBe(422);
    expect(ErrorResponseSchema.parse(badHeader.body).error.code).toBe('VALIDATION_ERROR');

    const badBody = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', VALID_TOKEN)
      .send({ showtimeId: 'not-a-uuid' });
    expect(badBody.status).toBe(422);
    expect(ErrorResponseSchema.parse(badBody.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('áp dụng rate limit và trả 429 BOOKING_RATE_LIMITED khi vượt ngưỡng', async () => {
    const { app } = buildApp({ rateLimitMax: 2 });

    const r1 = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', VALID_TOKEN)
      .send({ showtimeId: SHOWTIME_ID });
    const r2 = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', VALID_TOKEN)
      .send({ showtimeId: SHOWTIME_ID });
    const r3 = await request(app)
      .post('/api/v1/bookings')
      .set('X-Hold-Token', VALID_TOKEN)
      .send({ showtimeId: SHOWTIME_ID });

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r3.status).toBe(429);
    expect(ErrorResponseSchema.parse(r3.body).error.code).toBe('BOOKING_RATE_LIMITED');
  });
});
