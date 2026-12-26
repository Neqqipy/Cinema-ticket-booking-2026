import { describe, expect, it } from 'vitest';
import { CreateBookingBodySchema } from '../src/bookings.js';

const SHOWTIME_ID = '55555555-5555-4555-8555-555555555501';
const CONCESSION_ID = '77777777-7777-4777-8777-777777777701';
const HOLD_TOKEN = '9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d';

describe('CreateBookingBodySchema (#32)', () => {
  it('chấp nhận payload hợp lệ cho Guest Checkout và tự loại bỏ trường giá/tổng tiền giả mạo từ client', () => {
    const parsed = CreateBookingBodySchema.parse({
      showtimeId: SHOWTIME_ID,
      holdToken: HOLD_TOKEN,
      concessions: [{ concessionId: CONCESSION_ID, quantity: 2 }],
      customer: {
        name: '  Nguyễn Văn An  ',
        email: '  Khach@Example.COM ',
        phone: '0901234567',
      },
      totalAmountVnd: 1000,
      priceVnd: 0,
    });

    expect(parsed).toEqual({
      showtimeId: SHOWTIME_ID,
      holdToken: HOLD_TOKEN,
      concessions: [{ concessionId: CONCESSION_ID, quantity: 2 }],
      customer: {
        name: 'Nguyễn Văn An',
        email: 'khach@example.com',
        phone: '0901234567',
      },
    });
    expect('totalAmountVnd' in parsed).toBe(false);
    expect('priceVnd' in parsed).toBe(false);
  });

  it('chấp nhận Guest Checkout không nhập phone hoặc nhập phone rỗng', () => {
    const noPhone = CreateBookingBodySchema.parse({
      showtimeId: SHOWTIME_ID,
      customer: { name: 'Khách Không SĐT', email: 'nophone@example.com' },
    });
    expect(noPhone.customer).toEqual({ name: 'Khách Không SĐT', email: 'nophone@example.com', phone: undefined });

    const emptyPhone = CreateBookingBodySchema.parse({
      showtimeId: SHOWTIME_ID,
      customer: { name: 'Khách SĐT Rỗng', email: 'empty@example.com', phone: '   ' },
    });
    expect(emptyPhone.customer.phone).toBeUndefined();
  });

  it('chấp nhận payload tối giản cho Customer đăng nhập (không cần customer và concessions)', () => {
    const parsed = CreateBookingBodySchema.parse({ showtimeId: SHOWTIME_ID });
    expect(parsed).toEqual({
      showtimeId: SHOWTIME_ID,
      concessions: [],
    });
  });

  it('từ chối danh sách combo trùng concessionId hoặc quantity không hợp lệ', () => {
    const dup = CreateBookingBodySchema.safeParse({
      showtimeId: SHOWTIME_ID,
      concessions: [
        { concessionId: CONCESSION_ID, quantity: 1 },
        { concessionId: CONCESSION_ID, quantity: 2 },
      ],
    });
    expect(dup.success).toBe(false);

    const badQty = CreateBookingBodySchema.safeParse({
      showtimeId: SHOWTIME_ID,
      concessions: [{ concessionId: CONCESSION_ID, quantity: 0 }],
    });
    expect(badQty.success).toBe(false);
  });
});
