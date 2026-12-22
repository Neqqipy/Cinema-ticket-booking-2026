import { describe, expect, it } from 'vitest';
import {
  formatVietnamDateTime,
  toAttendeeItemDto,
  toAttendeeSummaryDto,
  toCheckInTicketDto,
} from '../src/modules/check-in/check-in.dto.js';
import { resolveCheckInRejectionError } from '../src/modules/check-in/check-in.service.js';

describe('resolveCheckInRejectionError()', () => {
  it('trả 404 BOOKING_NOT_FOUND khi không tìm thấy vé', () => {
    const err = resolveCheckInRejectionError(undefined);
    expect(err.status).toBe(404);
    expect(err.code).toBe('BOOKING_NOT_FOUND');
  });

  it('trả 409 đúng mã cho vé chưa thanh toán, đã hủy hoặc hết hạn', () => {
    expect(resolveCheckInRejectionError({ status: 'pending_payment', checked_in_at: null }).code).toBe(
      'BOOKING_NOT_PAID',
    );
    expect(resolveCheckInRejectionError({ status: 'cancelled', checked_in_at: null }).code).toBe('BOOKING_CANCELLED');
    expect(resolveCheckInRejectionError({ status: 'expired', checked_in_at: null }).code).toBe('BOOKING_EXPIRED');
  });

  it('trả 409 ALREADY_CHECKED_IN kèm thời điểm soát vé và nhân viên soát', () => {
    const checkedInAt = new Date('2026-12-23T11:30:00.000Z');
    const err = resolveCheckInRejectionError({
      status: 'confirmed',
      checked_in_at: checkedInAt,
      checked_in_by: '11111111-1111-4111-8111-111111111111',
      showtime_status: 'on_sale',
    });

    expect(err.status).toBe(409);
    expect(err.code).toBe('ALREADY_CHECKED_IN');
    expect(err.message).toContain(formatVietnamDateTime(checkedInAt));
    expect(err.details).toEqual([
      { field: 'checkedInAt', message: '2026-12-23T11:30:00.000Z' },
      { field: 'checkedInBy', message: '11111111-1111-4111-8111-111111111111' },
    ]);
  });

  it('trả 409 khi suất chiếu đã hủy, còn nháp hoặc đã kết thúc', () => {
    expect(
      resolveCheckInRejectionError({ status: 'confirmed', checked_in_at: null, showtime_status: 'cancelled' }).code,
    ).toBe('SHOWTIME_CANCELLED');
    expect(
      resolveCheckInRejectionError({ status: 'confirmed', checked_in_at: null, showtime_status: 'draft' }).code,
    ).toBe('SHOWTIME_NOT_OPEN_FOR_CHECK_IN');
    expect(
      resolveCheckInRejectionError({ status: 'confirmed', checked_in_at: null, showtime_status: 'completed' }).code,
    ).toBe('SHOWTIME_NOT_OPEN_FOR_CHECK_IN');
  });
});

describe('check-in DTO mappers', () => {
  it('toCheckInTicketDto ẩn email/SĐT thô và chuẩn hóa kiểu dữ liệu', () => {
    const dto = toCheckInTicketDto(
      {
        id: 'b-1',
        booking_code: 'CVN-2026-0001',
        showtime_id: 's-1',
        cinema_id: 'c-1',
        cinema_name: 'CinemaVN Nguyễn Văn Cừ',
        auditorium_id: 'a-1',
        auditorium_name: 'Phòng 1 - 2D',
        movie_id: 'm-1',
        movie_title: 'Đất Rừng Phương Nam',
        showtime_starts_at: '2026-12-23T12:00:00.000Z',
        showtime_ends_at: '2026-12-23T14:05:00.000Z',
        showtime_status: 'on_sale',
        customer_name: 'Nguyễn Văn An',
        customer_email: 'secret@example.com',
        customer_phone: '0901234567',
        total_amount_vnd: '190000',
        status: 'confirmed',
        checked_in_at: '2026-12-23T11:45:00.000Z',
        checked_in_by: 'u-staff',
        checked_in_by_name: 'Lê Thu Soát',
      },
      ['A1', 'A2'],
      [{ name: 'Combo Đôi', quantity: '2' }],
    );

    expect(dto.totalAmountVnd).toBe(190000);
    expect(dto.seatCount).toBe(2);
    expect(dto.concessions).toEqual([{ name: 'Combo Đôi', quantity: 2 }]);
    expect(dto).not.toHaveProperty('customerEmail');
    expect(dto).not.toHaveProperty('customerPhone');
  });

  it('toAttendeeItemDto và toAttendeeSummaryDto chuẩn hóa null và số lượng', () => {
    const item = toAttendeeItemDto(
      {
        id: 'b-2',
        booking_code: 'CVN-2026-0002',
        showtime_id: 's-1',
        customer_name: 'Phạm Thị Bình',
        total_amount_vnd: 95000,
        status: 'confirmed',
        checked_in_at: null,
        checked_in_by: null,
        checked_in_by_name: null,
        created_at: new Date('2026-12-22T08:00:00.000Z'),
      },
      ['B3'],
    );
    expect(item.checkedInAt).toBeNull();
    expect(item.checkedInBy).toBeNull();
    expect(item.seatCount).toBe(1);

    expect(toAttendeeSummaryDto(undefined)).toEqual({
      totalBookings: 0,
      totalConfirmed: 0,
      checkedInCount: 0,
      pendingCheckInCount: 0,
      totalSeatsConfirmed: 0,
      checkedInSeatsCount: 0,
    });
  });
});
