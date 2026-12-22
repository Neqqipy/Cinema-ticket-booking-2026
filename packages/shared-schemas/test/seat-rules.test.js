import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_SEATS_PER_SELECTION,
  SEAT_RULE_CODES,
  expandCoupleSeatSelection,
  validateSeatSelection,
} from '../src/seat-rules.js';

function makeRow(rowLabel, count, overrides = {}) {
  return Array.from({ length: count }, (_, idx) => {
    const seatNumber = idx + 1;
    const id = `${rowLabel}${seatNumber}`;
    return {
      id,
      rowLabel,
      seatNumber,
      seatType: 'standard',
      coupleGroup: null,
      isActive: true,
      status: 'available',
      ...(overrides[seatNumber] ?? {}),
    };
  });
}

function makeCoupleRow(rowLabel, count) {
  const coupleMax = Math.floor(count / 2) * 2;
  return Array.from({ length: count }, (_, idx) => {
    const seatNumber = idx + 1;
    const isCouple = seatNumber <= coupleMax;
    const pairIndex = Math.ceil(seatNumber / 2);
    return {
      id: `${rowLabel}${seatNumber}`,
      rowLabel,
      seatNumber,
      seatType: isCouple ? 'couple' : 'standard',
      coupleGroup: isCouple ? `${rowLabel}-${String(pairIndex).padStart(2, '0')}` : null,
      isActive: true,
      status: 'available',
    };
  });
}

describe('validateSeatSelection & expandCoupleSeatSelection (BR-01)', () => {
  it('chấp nhận chọn các ghế liền kề từ đầu hàng hoặc để trống >= 2 ghế mỗi bên', () => {
    const rowA = makeRow('A', 8);

    expect(validateSeatSelection(rowA, ['A1', 'A2'])).toEqual({ valid: true, violations: [] });
    expect(validateSeatSelection(rowA, ['A3', 'A4'])).toEqual({ valid: true, violations: [] });
    expect(validateSeatSelection(rowA, ['A7', 'A8'])).toEqual({ valid: true, violations: [] });
  });

  it('từ chối để trống 1 ghế lẻ ở đầu hàng (mép trái)', () => {
    const rowA = makeRow('A', 8);
    const result = validateSeatSelection(rowA, ['A2', 'A3']);

    expect(result.valid).toBe(false);
    expect(result.violations).toEqual([
      expect.objectContaining({ code: SEAT_RULE_CODES.SINGLE_GAP_SEAT, seatIds: ['A1'], rowLabel: 'A' }),
    ]);
  });

  it('từ chối để trống 1 ghế lẻ ở cuối hàng (mép phải)', () => {
    const rowA = makeRow('A', 8);
    const result = validateSeatSelection(rowA, ['A6', 'A7']);

    expect(result.valid).toBe(false);
    expect(result.violations).toEqual([
      expect.objectContaining({ code: SEAT_RULE_CODES.SINGLE_GAP_SEAT, seatIds: ['A8'], rowLabel: 'A' }),
    ]);
  });

  it('từ chối để trống 1 ghế lẻ kẹp giữa 2 ghế đang chọn', () => {
    const rowA = makeRow('A', 8);
    const result = validateSeatSelection(rowA, ['A1', 'A3']);

    expect(result.valid).toBe(false);
    expect(result.violations).toEqual([
      expect.objectContaining({ code: SEAT_RULE_CODES.SINGLE_GAP_SEAT, seatIds: ['A2'], rowLabel: 'A' }),
    ]);
  });

  it('từ chối để trống 1 ghế lẻ kẹp giữa ghế đã bán/đang giữ và ghế đang chọn', () => {
    const rowA = makeRow('A', 8, {
      1: { status: 'booked' },
      2: { status: 'booked' },
    });

    const result = validateSeatSelection(rowA, ['A4', 'A5']);
    expect(result.valid).toBe(false);
    expect(result.violations[0]).toMatchObject({
      code: SEAT_RULE_CODES.SINGLE_GAP_SEAT,
      seatIds: ['A3'],
      rowLabel: 'A',
    });
  });

  it('cho phép lấp kín 1 ghế trống duy nhất còn lại giữa các ghế đã bán', () => {
    const rowA = makeRow('A', 6, {
      1: { status: 'booked' },
      2: { status: 'booked' },
      4: { status: 'held' },
      5: { status: 'booked' },
    });

    expect(validateSeatSelection(rowA, ['A3'])).toEqual({ valid: true, violations: [] });
  });

  it('tách đoạn theo lối đi hoặc ghế bảo trì và không báo oan đoạn khác', () => {
    // Đoạn trái: A1..A4 (A3 bảo trì -> tạo 1 ghế lẻ A4 sẵn có), lối đi giữa A4 và A6, đoạn phải: A6..A9
    const rowA = [
      ...makeRow('A', 4, { 3: { isActive: false } }),
      ...makeRow('A', 4).map((s) => ({ ...s, id: `A${s.seatNumber + 5}`, seatNumber: s.seatNumber + 5 })),
    ];

    // Chọn A6-A7 ở đoạn phải hợp lệ (không bị ảnh hưởng bởi ghế lẻ A4 ở đoạn trái)
    expect(validateSeatSelection(rowA, ['A6', 'A7'])).toEqual({ valid: true, violations: [] });

    // Chọn A7-A8 ở đoạn phải bỏ trống 1 ghế A6 cạnh lối đi -> bị chặn
    const orphanNearAisle = validateSeatSelection(rowA, ['A7', 'A8']);
    expect(orphanNearAisle.valid).toBe(false);
    expect(orphanNearAisle.violations[0]).toMatchObject({
      code: SEAT_RULE_CODES.SINGLE_GAP_SEAT,
      seatIds: ['A6'],
    });
  });

  it('bắt buộc chọn đủ cả cặp 2 ghế đối với ghế đôi (couple)', () => {
    const rowH = makeCoupleRow('H', 8);

    const halfPair = validateSeatSelection(rowH, ['H1']);
    expect(halfPair.valid).toBe(false);
    expect(halfPair.violations).toContainEqual(
      expect.objectContaining({
        code: SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT,
        seatIds: ['H1', 'H2'],
        rowLabel: 'H',
      }),
    );

    expect(validateSeatSelection(rowH, ['H1', 'H2'])).toEqual({ valid: true, violations: [] });
    expect(validateSeatSelection(rowH, ['H1', 'H2', 'H5', 'H6'])).toEqual({ valid: true, violations: [] });

    // Chọn nửa sau của cặp đầu hàng (H2) chỉ báo INCOMPLETE_COUPLE_SEAT, không báo chồng SINGLE_GAP_SEAT cho H1
    const secondHalfOnly = validateSeatSelection(rowH, ['H2']);
    expect(secondHalfOnly.valid).toBe(false);
    expect(secondHalfOnly.violations).toHaveLength(1);
    expect(secondHalfOnly.violations[0]).toMatchObject({
      code: SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT,
      seatIds: ['H1', 'H2'],
      rowLabel: 'H',
    });
  });

  it('phát hiện ghế lẻ cuối hàng trên hàng ghế đôi có tổng số cột lẻ (9 cột theo seed #6)', () => {
    const rowH = makeCoupleRow('H', 9); // H1-H8 là 4 cặp đôi, H9 là standard

    // Chọn cặp H7-H8 để trống đúng 1 ghế H9 ở cuối hàng -> bị chặn
    const orphanTail = validateSeatSelection(rowH, ['H7', 'H8']);
    expect(orphanTail.valid).toBe(false);
    expect(orphanTail.violations[0]).toMatchObject({
      code: SEAT_RULE_CODES.SINGLE_GAP_SEAT,
      seatIds: ['H9'],
      rowLabel: 'H',
    });

    // Chọn kèm H9 hoặc chọn cặp H1-H2 -> hợp lệ
    expect(validateSeatSelection(rowH, ['H7', 'H8', 'H9'])).toEqual({ valid: true, violations: [] });
    expect(validateSeatSelection(rowH, ['H1', 'H2'])).toEqual({ valid: true, violations: [] });
  });

  it('chặn dữ liệu cặp ghế đôi bị thiếu đối tác (dữ liệu bẩn)', () => {
    const brokenRow = [
      { id: 'H1', rowLabel: 'H', seatNumber: 1, seatType: 'couple', coupleGroup: 'H-01', isActive: true },
      { id: 'H2', rowLabel: 'H', seatNumber: 2, seatType: 'standard', coupleGroup: null, isActive: true },
    ];

    const result = validateSeatSelection(brokenRow, ['H1']);
    expect(result.valid).toBe(false);
    expect(result.violations[0].code).toBe(SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT);
  });

  it('expandCoupleSeatSelection mở rộng đủ 2 ghế khi click ghế đôi và giữ nguyên 1 ghế với standard/vip', () => {
    const seats = [...makeRow('A', 4), ...makeCoupleRow('H', 6)];

    expect(expandCoupleSeatSelection(seats, 'A2')).toEqual(['A2']);
    expect(expandCoupleSeatSelection(seats, 'H3')).toEqual(['H3', 'H4']);
    expect(expandCoupleSeatSelection(seats, 'H4')).toEqual(['H3', 'H4']);
    expect(expandCoupleSeatSelection(seats, 'KHONG_TON_TAI')).toEqual([]);
  });

  it('kiểm tra độc lập nhiều hàng cùng lúc và tổng hợp vi phạm theo từng hàng', () => {
    const seats = [...makeRow('A', 6), ...makeRow('B', 6)];

    // Hàng A hợp lệ (A1-A2), hàng B để trống 1 ghế đầu (B1) -> chỉ báo lỗi hàng B
    const result = validateSeatSelection(seats, ['A1', 'A2', 'B2', 'B3']);
    expect(result.valid).toBe(false);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0]).toMatchObject({
      code: SEAT_RULE_CODES.SINGLE_GAP_SEAT,
      seatIds: ['B1'],
      rowLabel: 'B',
    });
  });

  it('từ chối danh sách rỗng, ghế không tồn tại và ghế đã bán/đang giữ/bảo trì', () => {
    const rowA = makeRow('A', 5, {
      2: { status: 'booked' },
      3: { isActive: false },
    });

    expect(validateSeatSelection(rowA, []).violations[0].code).toBe(SEAT_RULE_CODES.EMPTY_SELECTION);
    expect(validateSeatSelection(rowA, ['Z99']).violations[0].code).toBe(SEAT_RULE_CODES.SEAT_NOT_FOUND);

    const unavailable = validateSeatSelection(rowA, ['A2', 'A3']);
    expect(unavailable.valid).toBe(false);
    expect(unavailable.violations[0]).toMatchObject({
      code: SEAT_RULE_CODES.SEAT_UNAVAILABLE,
      seatIds: ['A2', 'A3'],
    });
  });

  it('khử trùng ID trong selectedSeatIds và kiểm tra giới hạn tối đa maxSeatsPerSelection', () => {
    const rowA = makeRow('A', 12);

    // Trùng ID không bị tính lặp số lượng
    expect(validateSeatSelection(rowA, ['A1', 'A1', 'A2', 'A2'])).toEqual({ valid: true, violations: [] });

    // Vượt giới hạn mặc định 8 ghế
    const nineSeats = Array.from({ length: DEFAULT_MAX_SEATS_PER_SELECTION + 1 }, (_, i) => `A${i + 1}`);
    const exceeded = validateSeatSelection(rowA, nineSeats);
    expect(exceeded.valid).toBe(false);
    expect(exceeded.violations).toContainEqual(expect.objectContaining({ code: SEAT_RULE_CODES.MAX_SEATS_EXCEEDED }));
  });

  it('xử lý an toàn khi selectedSeatIds là Set hợp lệ hoặc sai kiểu (chuỗi/object/null)', () => {
    const rowA = makeRow('A', 6);

    expect(validateSeatSelection(rowA, new Set(['A1', 'A2']))).toEqual({ valid: true, violations: [] });
    expect(validateSeatSelection(rowA, 'A1').violations[0].code).toBe(SEAT_RULE_CODES.EMPTY_SELECTION);
    expect(validateSeatSelection(rowA, {}).violations[0].code).toBe(SEAT_RULE_CODES.EMPTY_SELECTION);
    expect(validateSeatSelection(rowA, null).violations[0].code).toBe(SEAT_RULE_CODES.EMPTY_SELECTION);
  });

  it('xử lý đúng đầu vào seats không theo thứ tự seatNumber và giữ thứ tự seatIds ổn định', () => {
    const unsortedRowA = makeRow('A', 5).reverse();
    const gapResult = validateSeatSelection(unsortedRowA, ['A2', 'A3']);
    expect(gapResult.valid).toBe(false);
    expect(gapResult.violations).toEqual([
      expect.objectContaining({ code: SEAT_RULE_CODES.SINGLE_GAP_SEAT, seatIds: ['A1'], rowLabel: 'A' }),
    ]);

    const unsortedCouple = makeCoupleRow('H', 4).reverse();
    const coupleResult = validateSeatSelection(unsortedCouple, ['H2']);
    expect(coupleResult.valid).toBe(false);
    expect(coupleResult.violations).toEqual([
      expect.objectContaining({
        code: SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT,
        seatIds: ['H1', 'H2'],
        rowLabel: 'H',
      }),
    ]);
  });

  it('chặn ghế đôi thiếu coupleGroup (null hoặc chỉ chứa khoảng trắng) và chuẩn hóa khoảng trắng thừa', () => {
    const rowH = [
      { id: 'H1', rowLabel: 'H', seatNumber: 1, seatType: 'couple', coupleGroup: null, isActive: true },
      { id: 'H2', rowLabel: 'H', seatNumber: 2, seatType: 'couple', coupleGroup: '   ', isActive: true },
      { id: 'H3', rowLabel: 'H', seatNumber: 3, seatType: 'couple', coupleGroup: ' H-02 ', isActive: true },
      { id: 'H4', rowLabel: 'H', seatNumber: 4, seatType: 'couple', coupleGroup: 'H-02', isActive: true },
    ];

    expect(validateSeatSelection(rowH, ['H1']).violations[0].code).toBe(SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT);
    expect(validateSeatSelection(rowH, ['H2']).violations[0].code).toBe(SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT);
    expect(expandCoupleSeatSelection(rowH, 'H2')).toEqual(['H2']);
    expect(expandCoupleSeatSelection(rowH, 'H3')).toEqual(['H3', 'H4']);
    expect(validateSeatSelection(rowH, ['H3', 'H4'])).toEqual({ valid: true, violations: [] });
  });

  it('chặn chọn ghế còn lại khi đối tác trong cặp ghế đôi đã bán hoặc đang bảo trì', () => {
    const bookedPartnerRow = makeCoupleRow('H', 4).map((seat) =>
      seat.id === 'H1' ? { ...seat, status: 'booked' } : seat,
    );
    const bookedResult = validateSeatSelection(bookedPartnerRow, ['H2']);
    expect(bookedResult.valid).toBe(false);
    expect(bookedResult.violations).toEqual([
      expect.objectContaining({
        code: SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT,
        seatIds: ['H1', 'H2'],
        rowLabel: 'H',
      }),
    ]);

    const inactivePartnerRow = makeCoupleRow('H', 4).map((seat) =>
      seat.id === 'H4' ? { ...seat, isActive: false } : seat,
    );
    const inactiveResult = validateSeatSelection(inactivePartnerRow, ['H3']);
    expect(inactiveResult.valid).toBe(false);
    expect(inactiveResult.violations).toEqual([
      expect.objectContaining({
        code: SEAT_RULE_CODES.INCOMPLETE_COUPLE_SEAT,
        seatIds: ['H3', 'H4'],
        rowLabel: 'H',
      }),
    ]);
  });

  it('báo đồng thời 2 lỗi SINGLE_GAP_SEAT khi chọn 1 ghế ở giữa tạo 2 ghế lẻ hai bên', () => {
    const rowA = makeRow('A', 3);
    const result = validateSeatSelection(rowA, ['A2']);

    expect(result.valid).toBe(false);
    expect(result.violations).toHaveLength(2);
    expect(result.violations).toEqual([
      expect.objectContaining({ code: SEAT_RULE_CODES.SINGLE_GAP_SEAT, seatIds: ['A1'], rowLabel: 'A' }),
      expect.objectContaining({ code: SEAT_RULE_CODES.SINGLE_GAP_SEAT, seatIds: ['A3'], rowLabel: 'A' }),
    ]);
  });

  it('hỗ trợ options.maxSeatsPerSelection tùy biến và bỏ qua giá trị giới hạn <= 0', () => {
    const rowA = makeRow('A', 6);

    expect(validateSeatSelection(rowA, ['A1', 'A2'], { maxSeatsPerSelection: 2 })).toEqual({
      valid: true,
      violations: [],
    });

    const exceeded = validateSeatSelection(rowA, ['A1', 'A2', 'A3'], { maxSeatsPerSelection: 2 });
    expect(exceeded.valid).toBe(false);
    expect(exceeded.violations).toEqual([
      expect.objectContaining({ code: SEAT_RULE_CODES.MAX_SEATS_EXCEEDED, seatIds: ['A1', 'A2', 'A3'] }),
    ]);

    expect(validateSeatSelection(rowA, ['A1', 'A2'], { maxSeatsPerSelection: 0 })).toEqual({
      valid: true,
      violations: [],
    });
  });
});
