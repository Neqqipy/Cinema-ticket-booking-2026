import { describe, expect, it } from 'vitest';
import {
  URL_MAX_LENGTH,
  bookingCancelledBodySchema,
  bookingConfirmationBodySchema,
  bookingRefundedBodySchema,
  emailVerificationBodySchema,
} from '../src/notification.js';

const valid = {
  to: 'an@example.com',
  fullName: 'Nguyễn An',
  verifyUrl: 'http://localhost:5173/verify-email?token=abc',
};

const fieldsOf = (result) => result.error.issues.map((issue) => issue.path.join('.'));

describe('emailVerificationBodySchema', () => {
  it('chuẩn hóa email, trim họ tên và bỏ trường lạ', () => {
    const data = emailVerificationBodySchema.parse({
      ...valid,
      to: ' An@Example.COM ',
      fullName: '  Nguyễn An ',
      html: '<b>chèn nội dung</b>',
    });

    expect(data).toEqual(valid);
  });

  it('báo lỗi từng trường khi thiếu dữ liệu', () => {
    expect(fieldsOf(emailVerificationBodySchema.safeParse({}))).toEqual(['to', 'fullName', 'verifyUrl']);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://example.com/verify',
    '/verify-email?token=abc',
    'khong phai url',
  ])('từ chối verifyUrl không phải URL http(s) tuyệt đối: %s', (verifyUrl) => {
    expect(fieldsOf(emailVerificationBodySchema.safeParse({ ...valid, verifyUrl }))).toEqual(['verifyUrl']);
  });

  it(`từ chối verifyUrl dài quá ${URL_MAX_LENGTH} ký tự`, () => {
    const verifyUrl = `https://example.com/verify-email?token=${'a'.repeat(URL_MAX_LENGTH)}`;

    expect(fieldsOf(emailVerificationBodySchema.safeParse({ ...valid, verifyUrl }))).toEqual(['verifyUrl']);
  });

  it('nhận URL https có cổng và query', () => {
    const verifyUrl = 'https://cinemavn.demo:8443/verify-email?token=abc&lang=vi';

    expect(emailVerificationBodySchema.parse({ ...valid, verifyUrl }).verifyUrl).toBe(verifyUrl);
  });
});

describe('schema email đơn đặt vé', () => {
  const sig = 'a'.repeat(64);
  const showtimeId = '55555555-5555-4555-8555-555555555501';
  const booking = { to: 'an@example.com', customerName: 'Nguyễn An', bookingCode: 'CVN-ABCD2345' };
  const ticket = {
    movieTitle: 'Mai',
    cinemaName: 'CinemaVN',
    auditoriumName: 'Phòng 1',
    startsAt: '2026-12-26T12:30:00.000Z',
    seats: ['A1', 'AB12'],
  };
  const confirmation = { ...booking, totalAmountVnd: 95000, qrPayload: `CVN-ABCD2345.${sig}` };

  it('nhận cả hai định dạng QR đã ký, có hoặc không có chi tiết vé, combo mặc định rỗng', () => {
    const json = JSON.stringify({ bookingCode: 'CVN-ABCD2345', showtimeId, sig });

    expect(bookingConfirmationBodySchema.parse(confirmation)).toEqual(confirmation);
    expect(bookingConfirmationBodySchema.parse({ ...confirmation, qrPayload: json, ticket }).ticket).toEqual({
      ...ticket,
      concessions: [],
    });
  });

  it.each([
    ['thiếu chữ ký', 'CVN-ABCD2345'],
    ['khác mã đặt chỗ', `CVN-KHAC2345.${sig}`],
    ['chữ ký sai định dạng', 'CVN-ABCD2345.abc'],
    ['chứa email khách', JSON.stringify({ bookingCode: 'CVN-ABCD2345', showtimeId, sig, email: 'an@example.com' })],
    ['rỗng', ''],
  ])('từ chối qrPayload %s', (_label, qrPayload) => {
    expect(fieldsOf(bookingConfirmationBodySchema.safeParse({ ...confirmation, qrPayload }))).toEqual(['qrPayload']);
  });

  it.each([
    ['startsAt', { startsAt: '2026-12-26 19:30' }, 'ticket.startsAt'],
    ['seats rỗng', { seats: [] }, 'ticket.seats'],
    ['mã ghế lạ', { seats: ['<b>'] }, 'ticket.seats.0'],
  ])('từ chối chi tiết vé sai: %s', (_label, patch, field) => {
    const body = { ...confirmation, ticket: { ...ticket, ...patch } };

    expect(fieldsOf(bookingConfirmationBodySchema.safeParse(body))).toEqual([field]);
  });

  it('kiểm tra email hủy vé và email hoàn tiền', () => {
    expect(
      bookingCancelledBodySchema.safeParse({ ...booking, refundAmountVnd: 0, refunded: false, ticket }).success,
    ).toBe(true);
    expect(fieldsOf(bookingCancelledBodySchema.safeParse({ ...booking, refundAmountVnd: -1 }))).toEqual([
      'refundAmountVnd',
      'refunded',
    ]);
    const refund = { ...booking, amountVnd: 95000, reason: 'LATE_PAYMENT_BOOKING_EXPIRED', refunded: true };
    expect(bookingRefundedBodySchema.parse(refund)).toEqual(refund);
    expect(fieldsOf(bookingRefundedBodySchema.safeParse({ ...refund, reason: 'hết hạn' }))).toEqual(['reason']);
  });
});
