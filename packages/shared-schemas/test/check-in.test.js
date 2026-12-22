import { describe, expect, it } from 'vitest';
import {
  QR_PAYLOAD_MAX_LENGTH,
  checkInRequestBodySchema,
  listAttendeesQuerySchema,
  parseBookingCodeInput,
} from '../src/check-in.js';

describe('parseBookingCodeInput()', () => {
  it('chuẩn hóa mã đặt chỗ thuần (trim + uppercase)', () => {
    expect(parseBookingCodeInput('  cvn-20261222-abcd  ')).toEqual({
      ok: true,
      bookingCode: 'CVN-20261222-ABCD',
    });
  });

  it('đọc mã đặt chỗ từ payload JSON dùng khóa bookingCode', () => {
    expect(parseBookingCodeInput('{"bookingCode":"cvn-2026-0001"}')).toEqual({
      ok: true,
      bookingCode: 'CVN-2026-0001',
    });
  });

  it('đọc mã đặt chỗ từ payload JSON dùng khóa booking_code', () => {
    expect(parseBookingCodeInput('{"booking_code":" cvn-2026-0002 ","v":1}')).toEqual({
      ok: true,
      bookingCode: 'CVN-2026-0002',
    });
  });

  it('từ chối dữ liệu rỗng hoặc không phải chuỗi', () => {
    expect(parseBookingCodeInput('').ok).toBe(false);
    expect(parseBookingCodeInput('   ').ok).toBe(false);
    expect(parseBookingCodeInput(null).ok).toBe(false);
    expect(parseBookingCodeInput(12345).ok).toBe(false);
  });

  it('từ chối JSON sai cú pháp, JSON không phải object hoặc thiếu bookingCode', () => {
    expect(parseBookingCodeInput('{bad json').ok).toBe(false);
    expect(parseBookingCodeInput('{}').ok).toBe(false);
    expect(parseBookingCodeInput('{"bookingCode":123}').ok).toBe(false);
  });

  it('từ chối mã đặt chỗ sai định dạng hoặc vượt quá độ dài', () => {
    expect(parseBookingCodeInput('AB').ok).toBe(false);
    expect(parseBookingCodeInput('CVN 2026!@#').ok).toBe(false);
    expect(parseBookingCodeInput('A'.repeat(33)).ok).toBe(false);
    expect(parseBookingCodeInput('A'.repeat(QR_PAYLOAD_MAX_LENGTH + 1)).ok).toBe(false);
  });
});

describe('checkInRequestBodySchema', () => {
  it('chấp nhận khi chỉ gửi bookingCode hoặc chỉ gửi qrPayload', () => {
    expect(checkInRequestBodySchema.parse({ bookingCode: 'cvn-2026-0001' })).toEqual({
      bookingCode: 'CVN-2026-0001',
    });
    expect(checkInRequestBodySchema.parse({ qrPayload: '{"bookingCode":"cvn-2026-0002"}' })).toEqual({
      qrPayload: '{"bookingCode":"cvn-2026-0002"}',
    });
  });

  it('chấp nhận khi cả bookingCode và qrPayload khớp nhau', () => {
    const parsed = checkInRequestBodySchema.safeParse({
      bookingCode: 'cvn-2026-0003',
      qrPayload: '{"booking_code":"CVN-2026-0003"}',
    });
    expect(parsed.success).toBe(true);
  });

  it('từ chối khi thiếu cả bookingCode và qrPayload', () => {
    const parsed = checkInRequestBodySchema.safeParse({});
    expect(parsed.success).toBe(false);
    expect(parsed.error.issues[0].path).toEqual(['bookingCode']);
  });

  it('từ chối khi bookingCode và qrPayload không khớp nhau', () => {
    const parsed = checkInRequestBodySchema.safeParse({
      bookingCode: 'CVN-2026-0001',
      qrPayload: '{"bookingCode":"CVN-2026-9999"}',
    });
    expect(parsed.success).toBe(false);
    expect(parsed.error.issues[0].path).toEqual(['qrPayload']);
  });
});

describe('listAttendeesQuerySchema', () => {
  it('áp dụng giá trị phân trang và sắp xếp mặc định', () => {
    expect(listAttendeesQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'createdAt',
      sortDir: 'desc',
    });
  });

  it('chặn pageSize > 100 và sortBy ngoài whitelist', () => {
    expect(listAttendeesQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
    expect(listAttendeesQuerySchema.safeParse({ sortBy: 'customer_email' }).success).toBe(false);
    expect(listAttendeesQuerySchema.safeParse({ checkedIn: 'yes' }).success).toBe(false);
  });
});
