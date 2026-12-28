import { describe, expect, it } from 'vitest';
import {
  buildCheckInRequestPayload,
  CHECK_IN_FEEDBACK_KINDS,
  classifyCheckInError,
} from '@/features/staff-check-in/check-in-feedback';

const VALID_SIG = 'a'.repeat(64);
const VALID_SHOWTIME_ID = '11111111-1111-4111-8111-111111111111';

describe('check-in-feedback helpers', () => {
  describe('buildCheckInRequestPayload', () => {
    it('normalizes manual booking code to uppercase', () => {
      const result = buildCheckInRequestPayload('  cvn-20261225-abcd  ');
      expect(result).toEqual({
        ok: true,
        method: 'manual',
        bookingCode: 'CVN-20261225-ABCD',
        body: { bookingCode: 'CVN-20261225-ABCD' },
      });
    });

    it('accepts compact signed QR payload <BOOKING_CODE>.<hmac>', () => {
      const raw = `cvn-20261225-abcd.${VALID_SIG}`;
      const result = buildCheckInRequestPayload(raw);
      expect(result).toEqual({
        ok: true,
        method: 'qr',
        bookingCode: 'CVN-20261225-ABCD',
        body: { qrPayload: raw },
      });
    });

    it('accepts JSON signed QR payload with showtimeId', () => {
      const raw = JSON.stringify({
        bookingCode: 'CVN-20261225-ABCD',
        showtimeId: VALID_SHOWTIME_ID,
        sig: VALID_SIG,
      });
      const result = buildCheckInRequestPayload(raw);
      expect(result).toEqual({
        ok: true,
        method: 'qr',
        bookingCode: 'CVN-20261225-ABCD',
        body: { qrPayload: raw },
      });
    });

    it('rejects empty input and QR JSON without HMAC signature', () => {
      expect(buildCheckInRequestPayload('   ').ok).toBe(false);
      const missingSig = buildCheckInRequestPayload(JSON.stringify({ bookingCode: 'CVN-20261225-ABCD' }));
      expect(missingSig).toEqual({
        ok: false,
        message: 'Mã QR thiếu chữ ký xác thực hợp lệ.',
      });
    });
  });

  describe('classifyCheckInError', () => {
    it('classifies ALREADY_CHECKED_IN as already_used with Vietnam timestamp', () => {
      const feedback = classifyCheckInError(
        {
          status: 409,
          code: 'ALREADY_CHECKED_IN',
          message: 'Vé đã được soát',
          details: [{ field: 'checkedInAt', message: '2026-12-25T05:30:00.000Z' }],
        },
        { assignedCinemaName: 'CinemaVN Nguyễn Văn Cừ' },
      );

      expect(feedback.kind).toBe(CHECK_IN_FEEDBACK_KINDS.ALREADY_USED);
      expect(feedback.title).toBe('Vé đã được sử dụng');
      expect(feedback.checkedInAtLabel).toContain('12:30');
      expect(feedback.description).toContain('12:30');
    });

    it('classifies 404 BOOKING_NOT_FOUND as wrong_cinema with assigned cinema name', () => {
      const feedback = classifyCheckInError(
        {
          status: 404,
          code: 'BOOKING_NOT_FOUND',
          message: 'Không tìm thấy vé thuộc cụm rạp này',
        },
        { assignedCinemaName: 'CinemaVN Nguyễn Văn Cừ' },
      );

      expect(feedback.kind).toBe(CHECK_IN_FEEDBACK_KINDS.WRONG_CINEMA);
      expect(feedback.title).toBe('Sai cụm rạp hoặc không tìm thấy vé');
      expect(feedback.description).toContain('CinemaVN Nguyễn Văn Cừ');
    });

    it('classifies unpaid/cancelled/signature errors as invalid and strips internal rule codes', () => {
      const unpaid = classifyCheckInError({
        status: 409,
        code: 'BOOKING_NOT_PAID',
        message: 'BR-05 Vé CVN-2026 chưa thanh toán',
      });
      expect(unpaid.kind).toBe(CHECK_IN_FEEDBACK_KINDS.INVALID);
      expect(unpaid.title).toBe('Vé chưa thanh toán');
      expect(unpaid.description).not.toContain('BR-05');
      expect(unpaid.description).toContain('CVN-2026');

      const badQr = classifyCheckInError({
        status: 422,
        code: 'INVALID_QR_SIGNATURE',
        message: 'Chữ ký mã QR không hợp lệ',
      });
      expect(badQr.kind).toBe(CHECK_IN_FEEDBACK_KINDS.INVALID);
      expect(badQr.title).toBe('Mã QR hoặc mã đặt chỗ không hợp lệ');
    });
  });
});
