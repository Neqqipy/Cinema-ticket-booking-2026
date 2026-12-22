import { describe, expect, it } from 'vitest';
import {
  QR_PAYLOAD_MAX_LENGTH,
  checkInRequestBodySchema,
  listAttendeesQuerySchema,
  parseBookingCodeInput,
  parseQrTicketInput,
} from '../src/check-in.js';

const VALID_SIG = 'a'.repeat(64);
const OTHER_SIG = 'b'.repeat(64);
const SHOWTIME_UUID = '550e8400-e29b-41d4-a716-446655440000';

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

describe('parseQrTicketInput()', () => {
  it('tách mã đặt chỗ và chữ ký từ chuỗi gọn <BOOKING_CODE>.<sig>', () => {
    expect(parseQrTicketInput(`  cvn-2026-0001.${VALID_SIG.toUpperCase()}  `)).toEqual({
      ok: true,
      bookingCode: 'CVN-2026-0001',
      signature: VALID_SIG,
      showtimeId: null,
    });
  });

  it('tách bookingCode, showtimeId và chữ ký từ payload JSON', () => {
    expect(
      parseQrTicketInput(
        JSON.stringify({ booking_code: 'cvn-2026-0002', showtime_id: SHOWTIME_UUID, signature: VALID_SIG }),
      ),
    ).toEqual({
      ok: true,
      bookingCode: 'CVN-2026-0002',
      signature: VALID_SIG,
      showtimeId: SHOWTIME_UUID,
    });
  });

  it('từ chối chuỗi có nhiều dấu chấm, showtimeId không phải UUID hoặc chữ ký sai độ dài', () => {
    expect(parseQrTicketInput(`CVN-1.${VALID_SIG}.extra`).ok).toBe(false);
    expect(
      parseQrTicketInput(JSON.stringify({ bookingCode: 'CVN-2026-0002', showtimeId: 'bad', sig: VALID_SIG })).ok,
    ).toBe(false);
    expect(parseQrTicketInput('CVN-2026-0002.1234').ok).toBe(false);
  });
});

describe('checkInRequestBodySchema', () => {
  it('chấp nhận cặp bookingCode + signature hoặc qrPayload đã ký', () => {
    expect(
      checkInRequestBodySchema.parse({ bookingCode: 'cvn-2026-0001', signature: VALID_SIG.toUpperCase() }),
    ).toEqual({
      bookingCode: 'CVN-2026-0001',
      signature: VALID_SIG,
    });
    expect(checkInRequestBodySchema.parse({ qrPayload: `cvn-2026-0002.${VALID_SIG}` })).toEqual({
      qrPayload: `cvn-2026-0002.${VALID_SIG}`,
    });
    expect(
      checkInRequestBodySchema.parse({
        qrPayload: JSON.stringify({ bookingCode: 'cvn-2026-0003', sig: VALID_SIG }),
      }),
    ).toEqual({
      qrPayload: JSON.stringify({ bookingCode: 'cvn-2026-0003', sig: VALID_SIG }),
    });
  });

  it('chấp nhận khi cả bookingCode, signature và qrPayload khớp nhau', () => {
    const parsed = checkInRequestBodySchema.safeParse({
      bookingCode: 'cvn-2026-0003',
      signature: VALID_SIG,
      qrPayload: JSON.stringify({ booking_code: 'CVN-2026-0003', signature: VALID_SIG }),
    });
    expect(parsed.success).toBe(true);
  });

  it('từ chối bookingCode trần không có chữ ký HMAC hoặc qrPayload không ký', () => {
    const bareCode = checkInRequestBodySchema.safeParse({ bookingCode: 'CVN-2026-0001' });
    expect(bareCode.success).toBe(false);
    expect(bareCode.error.issues[0].path).toEqual(['signature']);

    const unsignedQr = checkInRequestBodySchema.safeParse({ qrPayload: '{"bookingCode":"CVN-2026-0001"}' });
    expect(unsignedQr.success).toBe(false);
    expect(unsignedQr.error.issues[0].path).toEqual(['qrPayload']);
  });

  it('từ chối khi thiếu dữ liệu hoặc bookingCode/signature không khớp qrPayload', () => {
    const empty = checkInRequestBodySchema.safeParse({});
    expect(empty.success).toBe(false);
    expect(empty.error.issues[0].path).toEqual(['bookingCode']);

    const mismatchCode = checkInRequestBodySchema.safeParse({
      bookingCode: 'CVN-2026-0001',
      signature: VALID_SIG,
      qrPayload: JSON.stringify({ bookingCode: 'CVN-2026-9999', sig: VALID_SIG }),
    });
    expect(mismatchCode.success).toBe(false);
    expect(mismatchCode.error.issues[0].path).toEqual(['qrPayload']);

    const mismatchSig = checkInRequestBodySchema.safeParse({
      bookingCode: 'CVN-2026-0001',
      signature: OTHER_SIG,
      qrPayload: JSON.stringify({ bookingCode: 'CVN-2026-0001', sig: VALID_SIG }),
    });
    expect(mismatchSig.success).toBe(false);
    expect(mismatchSig.error.issues[0].path).toEqual(['qrPayload']);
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
