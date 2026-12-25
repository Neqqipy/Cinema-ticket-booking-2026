import { describe, expect, it } from 'vitest';
import {
  OrderCalculationError,
  UpdateConcessionBodySchema,
  UpdatePricingRuleBodySchema,
  calculateOrderTotal,
  isHalfOpenTimeRangeOverlap,
} from '../src/pricing.js';

const SAMPLE_RULES = [
  {
    id: 'r-2d-std-wkd-morning',
    format: '2D',
    seatType: 'standard',
    dayType: 'weekday',
    timeSlot: 'morning',
    startTime: '00:00:00',
    endTime: '12:00:00',
    priceVnd: 75000,
    priority: 0,
    isActive: true,
  },
  {
    id: 'r-2d-std-wkd-afternoon',
    format: '2D',
    seatType: 'standard',
    dayType: 'weekday',
    timeSlot: 'afternoon',
    startTime: '12:00:00',
    endTime: '17:00:00',
    priceVnd: 85000,
    priority: 0,
    isActive: true,
  },
  {
    id: 'r-2d-vip-wkd-evening',
    format: '2D',
    seatType: 'vip',
    dayType: 'weekday',
    timeSlot: 'evening',
    startTime: '17:00:00',
    endTime: '22:00:00',
    priceVnd: 120000,
    priority: 0,
    isActive: true,
  },
  {
    id: 'r-2d-std-wkd-late',
    format: '2D',
    seatType: 'standard',
    dayType: 'weekday',
    timeSlot: 'late_night',
    startTime: '22:00:00',
    endTime: '24:00:00',
    priceVnd: 80000,
    priority: 0,
    isActive: true,
  },
  {
    id: 'r-2d-std-wke-morning',
    format: '2D',
    seatType: 'standard',
    dayType: 'weekend',
    timeSlot: 'morning',
    startTime: '00:00:00',
    endTime: '12:00:00',
    priceVnd: 95000,
    priority: 10,
    isActive: true,
  },
  {
    id: 'r-imax-vip-wke-evening',
    format: 'IMAX',
    seatType: 'vip',
    dayType: 'weekend',
    timeSlot: 'evening',
    startTime: '17:00:00',
    endTime: '22:00:00',
    priceVnd: 220000,
    priority: 10,
    isActive: true,
  },
  {
    id: 'r-2d-couple-wkd-evening',
    format: '2D',
    seatType: 'couple',
    dayType: 'weekday',
    timeSlot: 'evening',
    startTime: '17:00:00',
    endTime: '22:00:00',
    priceVnd: 210000,
    priority: 0,
    isActive: true,
  },
];

describe('calculateOrderTotal (pure function — Issue #20)', () => {
  it('1. tính giá ghế standard ngày thường (weekday) theo múi giờ Asia/Ho_Chi_Minh', () => {
    // 2026-12-21 là Thứ Hai; 03:30 UTC = 10:30 giờ Việt Nam (morning)
    const res = calculateOrderTotal({
      format: '2D',
      startsAt: '2026-12-21T03:30:00.000Z',
      seats: [{ seatId: 's1', seatType: 'standard' }],
      pricingRules: SAMPLE_RULES,
    });
    expect(res).toMatchObject({
      currency: 'VND',
      timezone: 'Asia/Ho_Chi_Minh',
      dayType: 'weekday',
      localTime: '10:30:00',
      ticketsTotalVnd: 75000,
      concessionsTotalVnd: 0,
      totalAmountVnd: 75000,
    });
  });

  it('2. xử lý ranh giới ngày UTC → Asia/Ho_Chi_Minh (Thứ Sáu 17:30 UTC = Thứ Bảy 00:30 VN -> weekend)', () => {
    // 2026-12-18 là Thứ Sáu; 17:30 UTC = 2026-12-19 00:30 Thứ Bảy (weekend, morning)
    const res = calculateOrderTotal({
      format: '2D',
      startsAt: '2026-12-18T17:30:00.000Z',
      seats: [{ seatId: 's1', seatType: 'standard' }],
      pricingRules: SAMPLE_RULES,
    });
    expect(res.dayType).toBe('weekend');
    expect(res.localTime).toBe('00:30:00');
    expect(res.totalAmountVnd).toBe(95000);
  });

  it('3. tính giá ghế VIP cuối tuần IMAX khung giờ tối', () => {
    // 2026-12-20 là Chủ Nhật; 12:00 UTC = 19:00 giờ Việt Nam (evening)
    const res = calculateOrderTotal({
      format: 'IMAX',
      startsAt: '2026-12-20T12:00:00.000Z',
      seats: [
        { seatId: 'v1', seatType: 'vip' },
        { seatId: 'v2', seatType: 'vip' },
      ],
      pricingRules: SAMPLE_RULES,
    });
    expect(res.dayType).toBe('weekend');
    expect(res.ticketsTotalVnd).toBe(440000);
    expect(res.totalAmountVnd).toBe(440000);
  });

  it('4. cộng nhiều combo bắp nước với số lượng khác nhau cùng vé VIP ngày thường', () => {
    // 2026-12-21 Thứ Hai; 11:00 UTC = 18:00 VN (evening)
    const res = calculateOrderTotal({
      format: '2D',
      startsAt: '2026-12-21T11:00:00.000Z',
      seats: [{ seatId: 'v1', seatType: 'vip' }],
      concessions: [
        { code: 'COMBO_SOLO', priceVnd: 89000, quantity: 2 },
        { code: 'MINERAL_WATER', priceVnd: 25000, quantity: 3 },
      ],
      pricingRules: SAMPLE_RULES,
    });
    expect(res.ticketsTotalVnd).toBe(120000);
    expect(res.concessionsTotalVnd).toBe(253000);
    expect(res.totalAmountVnd).toBe(373000);
  });

  it('5. biên khung giờ nửa mở [startTime, endTime): đúng 12:00:00 vào afternoon và 23:59:59 vào late_night (24:00:00)', () => {
    // 05:00 UTC = 12:00:00 VN (biên giữa morning [00:00, 12:00) và afternoon [12:00, 17:00))
    const noon = calculateOrderTotal({
      format: '2D',
      startsAt: '2026-12-21T05:00:00.000Z',
      seats: [{ seatId: 's1', seatType: 'standard' }],
      pricingRules: SAMPLE_RULES,
    });
    expect(noon.tickets[0].timeSlot).toBe('afternoon');
    expect(noon.totalAmountVnd).toBe(85000);

    // 16:59:59 UTC = 23:59:59 VN (cuối khung late_night [22:00:00, 24:00:00))
    const late = calculateOrderTotal({
      format: '2D',
      startsAt: '2026-12-21T16:59:59.000Z',
      seats: [{ seatId: 's1', seatType: 'standard' }],
      pricingRules: SAMPLE_RULES,
    });
    expect(late.tickets[0].timeSlot).toBe('late_night');
    expect(late.totalAmountVnd).toBe(80000);
  });

  it('6. tính giá ghế đôi (couple — FB-008): 1 giá quy tắc cho cả cặp 2 ghế, chia đều nguyên VND xuống 2 ghế', () => {
    const res = calculateOrderTotal({
      format: '2D',
      startsAt: '2026-12-21T11:00:00.000Z',
      seats: [
        { seatId: 'c1', seatType: 'couple', coupleGroup: 'H-01' },
        { seatId: 'c2', seatType: 'couple', coupleGroup: 'H-01' },
      ],
      pricingRules: SAMPLE_RULES,
    });
    expect(res.ticketsTotalVnd).toBe(210000);
    expect(res.totalAmountVnd).toBe(210000);
    expect(res.tickets.map((t) => t.priceVnd)).toEqual([105000, 105000]);

    // Trường hợp giá cặp là số lẻ: Math.ceil + Math.floor vẫn bằng chính xác giá cặp
    const oddRules = SAMPLE_RULES.map((r) => (r.seatType === 'couple' ? { ...r, priceVnd: 195001 } : r));
    const oddRes = calculateOrderTotal({
      format: '2D',
      startsAt: '2026-12-21T11:00:00.000Z',
      seats: [
        { seatId: 'c1', seatType: 'couple', coupleGroup: 'H-01' },
        { seatId: 'c2', seatType: 'couple', coupleGroup: 'H-01' },
      ],
      pricingRules: oddRules,
    });
    expect(oddRes.tickets.map((t) => t.priceVnd)).toEqual([97501, 97500]);
    expect(oddRes.ticketsTotalVnd).toBe(195001);
  });

  it('6b. ném lỗi INVALID_COUPLE_PAIR khi ghế đôi chọn lẻ 1 ghế hoặc thiếu coupleGroup', () => {
    for (const badSeats of [
      [{ seatId: 'c1', seatType: 'couple', coupleGroup: 'H-01' }],
      [{ seatId: 'c1', seatType: 'couple', coupleGroup: null }],
    ]) {
      try {
        calculateOrderTotal({
          format: '2D',
          startsAt: '2026-12-21T11:00:00.000Z',
          seats: badSeats,
          pricingRules: SAMPLE_RULES,
        });
        expect.unreachable('Phải ném INVALID_COUPLE_PAIR');
      } catch (err) {
        expect(err).toBeInstanceOf(OrderCalculationError);
        expect(err.code).toBe('INVALID_COUPLE_PAIR');
      }
    }
  });

  it('7. ném lỗi PRICING_RULE_NOT_FOUND khi thiếu quy tắc giá phù hợp', () => {
    try {
      calculateOrderTotal({
        format: '3D',
        startsAt: '2026-12-21T11:00:00.000Z',
        seats: [{ seatId: 's1', seatType: 'standard' }],
        pricingRules: SAMPLE_RULES,
      });
      expect.unreachable('Phải ném PRICING_RULE_NOT_FOUND');
    } catch (err) {
      expect(err).toBeInstanceOf(OrderCalculationError);
      expect(err.code).toBe('PRICING_RULE_NOT_FOUND');
    }
  });

  it('8. từ chối số lượng combo <= 0 hoặc không phải số nguyên (INVALID_ORDER_INPUT)', () => {
    for (const badQty of [0, -2, 1.5]) {
      expect(() =>
        calculateOrderTotal({
          format: '2D',
          startsAt: '2026-12-21T03:30:00.000Z',
          seats: [],
          concessions: [{ code: 'COMBO_SOLO', priceVnd: 89000, quantity: badQty }],
          pricingRules: SAMPLE_RULES,
        }),
      ).toThrowError(OrderCalculationError);
    }
  });

  it('9. tính riêng concessions (0 ghế) vẫn hoạt động độc lập, không bị ảnh hưởng bởi FB-008', () => {
    const res = calculateOrderTotal({
      format: '2D',
      startsAt: '2026-12-21T03:30:00.000Z',
      seats: [],
      concessions: [{ code: 'COMBO_FAMILY', priceVnd: 239000, quantity: 2 }],
      pricingRules: SAMPLE_RULES,
    });
    expect(res.ticketsTotalVnd).toBe(0);
    expect(res.concessionsTotalVnd).toBe(478000);
    expect(res.totalAmountVnd).toBe(478000);
  });

  it('10. isHalfOpenTimeRangeOverlap xử lý đúng khoảng liền kề và khoảng chồng lấp', () => {
    expect(isHalfOpenTimeRangeOverlap('00:00:00', '12:00:00', '12:00:00', '17:00:00')).toBe(false);
    expect(isHalfOpenTimeRangeOverlap('17:00:00', '22:00:00', '22:00:00', '24:00:00')).toBe(false);
    expect(isHalfOpenTimeRangeOverlap('12:00:00', '18:00:00', '17:00:00', '22:00:00')).toBe(true);
  });

  it('11. UpdatePricingRuleBodySchema và UpdateConcessionBodySchema từ chối {} và không tự chèn default', () => {
    expect(UpdatePricingRuleBodySchema.safeParse({}).success).toBe(false);
    expect(UpdateConcessionBodySchema.safeParse({}).success).toBe(false);

    const parsedRule = UpdatePricingRuleBodySchema.parse({ priceVnd: 110000 });
    expect(parsedRule).toEqual({ priceVnd: 110000 });
    expect('priority' in parsedRule).toBe(false);
    expect('isActive' in parsedRule).toBe(false);

    const parsedConcession = UpdateConcessionBodySchema.parse({ name: 'Combo Mới' });
    expect(parsedConcession).toEqual({ name: 'Combo Mới' });
    expect('description' in parsedConcession).toBe(false);
    expect('isAvailable' in parsedConcession).toBe(false);
  });
});
