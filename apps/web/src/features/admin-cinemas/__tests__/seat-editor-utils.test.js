import { describe, expect, it } from 'vitest';
import { toApiSortParam } from '@/features/admin-cinemas/api';
import { parseRowListInput, slugifyVietnamese } from '@/features/admin-cinemas/form-utils';
import {
  applyBrushToRow,
  applyBrushToSeat,
  buildInitialDraftSeats,
  SEAT_BRUSH_MODES,
  summarizeSeats,
} from '@/features/admin-cinemas/seat-editor-utils';

describe('seat-editor-utils', () => {
  const auditorium = { rowCount: 2, colCount: 4 };

  it('tạo ma trận mặc định và giữ nguyên dữ liệu ghế hiện có từ server', () => {
    const seats = buildInitialDraftSeats(auditorium, [
      { rowLabel: 'A', seatNumber: 2, seatType: 'vip', coupleGroup: null, isActive: true },
    ]);
    expect(seats).toHaveLength(8);
    expect(seats.find((s) => s.rowLabel === 'A' && s.seatNumber === 2)?.seatType).toBe('vip');
    expect(seats.find((s) => s.rowLabel === 'B' && s.seatNumber === 4)?.seatType).toBe('standard');
  });

  it('ghép cặp ghế đôi hợp lệ và tự tách cặp cũ khi đổi 1 ghế sang VIP', () => {
    const initial = buildInitialDraftSeats(auditorium, []);
    const coupled = applyBrushToSeat(initial, 'B', 1, SEAT_BRUSH_MODES.COUPLE);
    expect(coupled.warning).toBeNull();

    const b1 = coupled.seats.find((s) => s.rowLabel === 'B' && s.seatNumber === 1);
    const b2 = coupled.seats.find((s) => s.rowLabel === 'B' && s.seatNumber === 2);
    expect(b1.seatType).toBe('couple');
    expect(b2.seatType).toBe('couple');
    expect(b1.coupleGroup).toBe('B-1-2');
    expect(b2.coupleGroup).toBe('B-1-2');

    // Chuyển B1 sang VIP -> B2 phải tự tách về standard, coupleGroup = null
    const broken = applyBrushToSeat(coupled.seats, 'B', 1, SEAT_BRUSH_MODES.VIP);
    const b1After = broken.seats.find((s) => s.rowLabel === 'B' && s.seatNumber === 1);
    const b2After = broken.seats.find((s) => s.rowLabel === 'B' && s.seatNumber === 2);
    expect(b1After.seatType).toBe('vip');
    expect(b1After.coupleGroup).toBeNull();
    expect(b2After.seatType).toBe('standard');
    expect(b2After.coupleGroup).toBeNull();
  });

  it('bật/tắt bảo trì trên 1 ghế đôi sẽ đồng bộ trạng thái isActive cho cả cặp', () => {
    const initial = buildInitialDraftSeats(auditorium, []);
    const { seats: coupled } = applyBrushToSeat(initial, 'B', 3, SEAT_BRUSH_MODES.COUPLE);
    const { seats: disabled } = applyBrushToSeat(coupled, 'B', 4, SEAT_BRUSH_MODES.MAINTENANCE);

    const b3 = disabled.find((s) => s.rowLabel === 'B' && s.seatNumber === 3);
    const b4 = disabled.find((s) => s.rowLabel === 'B' && s.seatNumber === 4);
    expect(b3.isActive).toBe(false);
    expect(b4.isActive).toBe(false);
  });

  it('gán cả hàng ghế đôi với số cột lẻ giữ ghế cuối là standard và trả cảnh báo', () => {
    const oddSeats = buildInitialDraftSeats({ rowCount: 1, colCount: 3 }, []);
    const result = applyBrushToRow(oddSeats, 'A', SEAT_BRUSH_MODES.COUPLE);
    expect(result.warning).toContain('A3');
    expect(result.seats[0].seatType).toBe('couple');
    expect(result.seats[1].seatType).toBe('couple');
    expect(result.seats[2].seatType).toBe('standard');
    expect(summarizeSeats(result.seats)).toEqual({
      total: 3,
      active: 3,
      standard: 1,
      vip: 0,
      couple: 2,
      maintenance: 0,
    });
  });

  it('chuyển đổi slug tiếng Việt, danh sách hàng và tham số sort chính xác', () => {
    expect(slugifyVietnamese('Rạp Đà Nẵng – Điện Biên Phủ')).toBe('rap-da-nang-dien-bien-phu');
    expect(parseRowListInput('d, e, D,  f')).toEqual(['D', 'E', 'F']);
    expect(toApiSortParam('name', 'asc')).toBe('name');
    expect(toApiSortParam('createdAt', 'desc')).toBe('-createdAt');
    expect(toApiSortParam(null, null, '-createdAt')).toBe('-createdAt');
  });
});
