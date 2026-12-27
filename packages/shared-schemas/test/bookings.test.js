import { describe, expect, it } from 'vitest';
import {
  BookingLookupBodySchema,
  BookingLookupResponseSchema,
  CancelBookingBodySchema,
  CancelBookingResponseSchema,
  CreateBookingBodySchema,
} from '../src/bookings.js';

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

describe('BookingLookupBodySchema & BookingLookupResponseSchema (#40)', () => {
  it('chuẩn hóa bookingCode in hoa và email chữ thường', () => {
    const parsed = BookingLookupBodySchema.parse({
      bookingCode: '  cvn-abcd2345  ',
      email: '  Khach@Example.COM  ',
    });
    expect(parsed).toEqual({
      bookingCode: 'CVN-ABCD2345',
      email: 'khach@example.com',
    });
  });

  it('từ chối khi thiếu bookingCode hoặc email không đúng định dạng', () => {
    expect(BookingLookupBodySchema.safeParse({ bookingCode: '   ', email: 'khach@example.com' }).success).toBe(false);
    expect(BookingLookupBodySchema.safeParse({ bookingCode: 'CVN-ABCD2345', email: 'khong-phai-email' }).success).toBe(
      false,
    );
  });

  it('cho phép mã đặt chỗ sai định dạng đi qua schema để service trả 404 thống nhất', () => {
    const parsed = BookingLookupBodySchema.parse({ bookingCode: '!!', email: 'khach@example.com' });
    expect(parsed.bookingCode).toBe('!!');
  });

  it('chấp nhận payload phản hồi tra cứu vé đã che PII', () => {
    const response = {
      data: {
        bookingCode: 'CVN-ABCD2345',
        status: 'confirmed',
        customer: {
          name: 'Nguyễn Văn An',
          emailMasked: 'ng***n@e***.com',
          phoneMasked: '090****567',
        },
        showtime: {
          id: SHOWTIME_ID,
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
      },
    };
    expect(BookingLookupResponseSchema.parse(response)).toEqual(response);
  });
});

describe('CancelBookingBodySchema & CancelBookingResponseSchema (#43)', () => {
  it('chuẩn hóa bookingCode, email tùy chọn và reason cho cả Customer và Guest', () => {
    expect(CancelBookingBodySchema.parse({ bookingCode: '  cvn-abcd2345 ' })).toEqual({
      bookingCode: 'CVN-ABCD2345',
      email: undefined,
      reason: undefined,
    });
    expect(
      CancelBookingBodySchema.parse({
        bookingCode: 'cvn-abcd2345',
        email: '  Khach@Example.COM ',
        reason: '  Đổi lịch cá nhân  ',
      }),
    ).toEqual({
      bookingCode: 'CVN-ABCD2345',
      email: 'khach@example.com',
      reason: 'Đổi lịch cá nhân',
    });
  });

  it('từ chối khi thiếu bookingCode hoặc email sai định dạng', () => {
    expect(CancelBookingBodySchema.safeParse({ bookingCode: '   ' }).success).toBe(false);
    expect(CancelBookingBodySchema.safeParse({ bookingCode: 'CVN-ABCD2345', email: 'sai-email' }).success).toBe(false);
  });

  it('chấp nhận payload phản hồi hủy vé hợp lệ', () => {
    const response = {
      data: {
        bookingCode: 'CVN-ABCD2345',
        status: 'cancelled',
        refundAmountVnd: 279000,
        refunded: true,
        refundStatus: 'refunded',
        releasedSeatCount: 2,
        cancelledAt: '2026-12-26T10:00:00.000Z',
      },
    };
    expect(CancelBookingResponseSchema.parse(response)).toEqual(response);
  });
});
