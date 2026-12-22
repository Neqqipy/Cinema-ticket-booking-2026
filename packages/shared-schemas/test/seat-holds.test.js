import { describe, expect, it } from 'vitest';
import {
  createSeatHoldBodySchema,
  holdTokenSchema,
  releaseSeatHoldParamsSchema,
  releaseSeatHoldQuerySchema,
  showtimeSeatsQuerySchema,
} from '../src/seat-holds.js';

const SHOWTIME_ID = '55555555-5555-4555-8555-555555555501';
const SEAT_1 = '33333333-3333-4333-8333-333333333301';
const SEAT_2 = '33333333-3333-4333-8333-333333333302';
const VALID_TOKEN = '9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d';

describe('seat-holds schemas', () => {
  it('chấp nhận payload tạo hold hợp lệ (có hoặc không có holdToken)', () => {
    expect(createSeatHoldBodySchema.parse({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1, SEAT_2] })).toEqual({
      showtimeId: SHOWTIME_ID,
      seatIds: [SEAT_1, SEAT_2],
    });

    expect(
      createSeatHoldBodySchema.parse({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1], holdToken: `  ${VALID_TOKEN}  ` }),
    ).toEqual({
      showtimeId: SHOWTIME_ID,
      seatIds: [SEAT_1],
      holdToken: VALID_TOKEN,
    });
  });

  it('từ chối danh sách ghế rỗng, trùng lặp hoặc UUID không hợp lệ', () => {
    expect(createSeatHoldBodySchema.safeParse({ showtimeId: SHOWTIME_ID, seatIds: [] }).success).toBe(false);
    expect(createSeatHoldBodySchema.safeParse({ showtimeId: SHOWTIME_ID, seatIds: [SEAT_1, SEAT_1] }).success).toBe(
      false,
    );
    expect(createSeatHoldBodySchema.safeParse({ showtimeId: 'khong-phai-uuid', seatIds: [SEAT_1] }).success).toBe(
      false,
    );
  });

  it('kiểm tra định dạng holdToken cho query và params nhả ghế', () => {
    expect(holdTokenSchema.safeParse('short').success).toBe(false);
    expect(holdTokenSchema.safeParse('token có khoảng trắng và ký tự lạ!').success).toBe(false);
    expect(releaseSeatHoldParamsSchema.parse({ holdToken: VALID_TOKEN })).toEqual({ holdToken: VALID_TOKEN });
    expect(releaseSeatHoldQuerySchema.parse({ showtimeId: SHOWTIME_ID })).toEqual({ showtimeId: SHOWTIME_ID });
    expect(showtimeSeatsQuerySchema.parse({})).toEqual({});
  });
});
