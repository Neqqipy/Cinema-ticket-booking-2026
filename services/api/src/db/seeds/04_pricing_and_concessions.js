/**
 * Dữ liệu mẫu đề xuất (demo) cho bảng giá vé (`pricing_rules`, theo BR-04)
 * và danh mục combo bắp nước (`concessions`).
 */
export const DEMO_FORMATS = ['2D', '3D', 'IMAX'];
export const DEMO_SEAT_TYPES = ['standard', 'vip', 'couple'];
export const DEMO_DAY_TYPES = ['weekday', 'weekend'];

/** 4 khung giờ nửa mở `[startTime, endTime)` phủ kín 24h theo múi giờ `Asia/Ho_Chi_Minh`. */
export const DEMO_TIME_SLOTS = [
  { key: 'morning', label: 'Sáng (00:00-12:00)', startTime: '00:00:00', endTime: '12:00:00', deltaVnd: -10000 },
  { key: 'afternoon', label: 'Chiều (12:00-17:00)', startTime: '12:00:00', endTime: '17:00:00', deltaVnd: 0 },
  { key: 'evening', label: 'Tối (17:00-22:00)', startTime: '17:00:00', endTime: '22:00:00', deltaVnd: 15000 },
  { key: 'late_night', label: 'Khuya (22:00-24:00)', startTime: '22:00:00', endTime: '24:00:00', deltaVnd: -5000 },
];

const BASE_PRICE_BY_FORMAT = { '2D': 85000, '3D': 115000, IMAX: 165000 };
const SEAT_SURCHARGE = { standard: 0, vip: 20000, couple: 110000 };
const DAY_SURCHARGE = { weekday: 0, weekend: 20000 };

/** Sinh đủ 72 quy tắc giá mẫu (3 định dạng × 3 loại ghế × 2 loại ngày × 4 khung giờ). */
export function buildPricingRules() {
  const rules = [];
  for (const format of DEMO_FORMATS) {
    for (const seatType of DEMO_SEAT_TYPES) {
      for (const dayType of DEMO_DAY_TYPES) {
        for (const slot of DEMO_TIME_SLOTS) {
          const priceVnd =
            BASE_PRICE_BY_FORMAT[format] + SEAT_SURCHARGE[seatType] + DAY_SURCHARGE[dayType] + slot.deltaVnd;
          rules.push({
            name: `${format} · ${seatType.toUpperCase()} · ${dayType === 'weekend' ? 'Cuối tuần' : 'Ngày thường'} · ${slot.label}`,
            format,
            seat_type: seatType,
            day_type: dayType,
            time_slot: slot.key,
            start_time: slot.startTime,
            end_time: slot.endTime,
            price_vnd: priceVnd,
            priority: dayType === 'weekend' ? 10 : 0,
          });
        }
      }
    }
  }
  return rules;
}

export const DEMO_CONCESSIONS = [
  {
    code: 'COMBO_SOLO',
    name: 'Combo Solo (1 Bắp Lớn + 1 Nước Lớn)',
    description: '1 hộp bắp rang bơ cỡ lớn và 1 ly nước ngọt 22oz.',
    price_vnd: 89000,
    image_url: '/images/concessions/combo-solo.jpg',
  },
  {
    code: 'COMBO_COUPLE',
    name: 'Combo Couple (1 Bắp Lớn + 2 Nước Lớn)',
    description: '1 hộp bắp rang vị tự chọn và 2 ly nước ngọt 22oz dành cho 2 người.',
    price_vnd: 129000,
    image_url: '/images/concessions/combo-couple.jpg',
  },
  {
    code: 'COMBO_FAMILY',
    name: 'Combo Family (2 Bắp Lớn + 4 Nước Lớn)',
    description: '2 hộp bắp rang cỡ lớn và 4 ly nước ngọt dành cho gia đình hoặc nhóm bạn.',
    price_vnd: 239000,
    image_url: '/images/concessions/combo-family.jpg',
  },
  {
    code: 'POPCORN_CARAMEL_L',
    name: 'Bắp Rang Caramel Cỡ Lớn',
    description: 'Bắp rang giòn phủ caramel thơm béo cỡ lớn.',
    price_vnd: 65000,
    image_url: '/images/concessions/popcorn-caramel.jpg',
  },
  {
    code: 'PEPSI_L',
    name: 'Nước Ngọt Pepsi Cỡ Lớn',
    description: 'Ly Pepsi lạnh 22oz.',
    price_vnd: 39000,
    image_url: '/images/concessions/pepsi-l.jpg',
  },
  {
    code: 'MINERAL_WATER',
    name: 'Nước Suối Aquafina 500ml',
    description: 'Nước tinh khiết đóng chai 500ml.',
    price_vnd: 25000,
    image_url: '/images/concessions/aquafina.jpg',
  },
];

/**
 * Idempotent: không tạo trùng và không ghi đè giá/tên Admin đã chỉnh sửa.
 *
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  await knex.transaction(async (trx) => {
    await trx('pricing_rules')
      .insert(buildPricingRules())
      .onConflict(['format', 'seat_type', 'day_type', 'time_slot'])
      .ignore();

    await trx('concessions').insert(DEMO_CONCESSIONS).onConflict('code').ignore();
  });
}
