/**
 * Dữ liệu mẫu đề xuất (demo) cho cụm rạp, phòng chiếu và sơ đồ ghế của chuỗi CinemaVN.
 * Chạy sau `01_demo_users.js` để gắn `cinema_id` cụm Nguyễn Văn Cừ cho `manager.nvc` và `staff.nvc`.
 */
export const NGUYEN_VAN_CU_SLUG = 'cinemavn-nguyen-van-cu';

export const DEMO_CINEMAS = [
  {
    name: 'CinemaVN Nguyễn Văn Cừ',
    slug: NGUYEN_VAN_CU_SLUG,
    address: '235 Nguyễn Văn Cừ, Phường Nguyễn Cư Trinh, Quận 1, TP. Hồ Chí Minh',
    city: 'TP. Hồ Chí Minh',
  },
  {
    name: 'CinemaVN Thảo Điền',
    slug: 'cinemavn-thao-dien',
    address: '12 Quốc Hương, Phường Thảo Điền, TP. Thủ Đức, TP. Hồ Chí Minh',
    city: 'TP. Hồ Chí Minh',
  },
  {
    name: 'CinemaVN Bà Triệu',
    slug: 'cinemavn-ba-trieu',
    address: '191 Bà Triệu, Phường Lê Đại Hành, Quận Hai Bà Trưng, Hà Nội',
    city: 'Hà Nội',
  },
];

export const DEMO_AUDITORIUMS = [
  { cinemaSlug: NGUYEN_VAN_CU_SLUG, name: 'Phòng 1 - 2D', format: '2D', rowCount: 8, colCount: 10 },
  { cinemaSlug: NGUYEN_VAN_CU_SLUG, name: 'Phòng 2 - 3D', format: '3D', rowCount: 8, colCount: 9 },
  { cinemaSlug: NGUYEN_VAN_CU_SLUG, name: 'Phòng 3 - IMAX', format: 'IMAX', rowCount: 10, colCount: 12 },
  { cinemaSlug: 'cinemavn-thao-dien', name: 'Phòng 1 - 2D', format: '2D', rowCount: 8, colCount: 10 },
  { cinemaSlug: 'cinemavn-thao-dien', name: 'Phòng 2 - IMAX', format: 'IMAX', rowCount: 9, colCount: 12 },
  { cinemaSlug: 'cinemavn-ba-trieu', name: 'Phòng 1 - 2D', format: '2D', rowCount: 8, colCount: 10 },
  { cinemaSlug: 'cinemavn-ba-trieu', name: 'Phòng 2 - 3D', format: '3D', rowCount: 8, colCount: 9 },
];

const DEMO_SCOPED_USER_EMAILS = ['manager.nvc@cinemavn.demo', 'staff.nvc@cinemavn.demo'];

/**
 * Sinh danh sách ghế cho một phòng chiếu theo kích thước `rowCount × colCount`:
 * - Các hàng đầu là `standard`, các hàng giữa là `vip`, hàng cuối là `couple` (khi `rowCount >= 4` và `colCount >= 2`).
 * - Trên hàng `couple`, ghế được ghép thành từng cặp liền kề `(1, 2), (3, 4)...` chung `couple_group` (`H-01`, `H-02`...).
 * - Nếu `colCount` lẻ, ghế cuối hàng trở thành `standard` (`couple_group: null`) để mọi nhóm ghế đôi luôn có đúng 2 ghế.
 */
export function buildAuditoriumSeats({ auditoriumId, rowCount, colCount }) {
  const seats = [];
  const hasCoupleRow = rowCount >= 4 && colCount >= 2;
  const standardEndRow = Math.max(1, Math.floor(rowCount / 3));
  const coupleRowIndex = hasCoupleRow ? rowCount - 1 : -1;

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const rowLabel = String.fromCharCode(65 + rowIndex);
    const isCoupleRow = rowIndex === coupleRowIndex;
    const coupleMaxSeat = isCoupleRow ? Math.floor(colCount / 2) * 2 : 0;

    for (let seatNumber = 1; seatNumber <= colCount; seatNumber += 1) {
      let seatType = 'vip';
      let coupleGroup = null;

      if (isCoupleRow && seatNumber <= coupleMaxSeat) {
        const pairIndex = Math.ceil(seatNumber / 2);
        seatType = 'couple';
        coupleGroup = `${rowLabel}-${String(pairIndex).padStart(2, '0')}`;
      } else if (isCoupleRow || rowIndex < standardEndRow) {
        seatType = 'standard';
      }

      seats.push({
        auditorium_id: auditoriumId,
        row_label: rowLabel,
        seat_number: seatNumber,
        seat_type: seatType,
        couple_group: coupleGroup,
      });
    }
  }

  return seats;
}

const SEAT_CHUNK_SIZE = 200;

/**
 * Idempotent: không tạo trùng và không ghi đè bản ghi Admin đã chỉnh sửa.
 *
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  await knex.transaction(async (trx) => {
    await trx('cinemas').insert(DEMO_CINEMAS).onConflict('slug').ignore();

    const cinemaRows = await trx('cinemas')
      .whereIn(
        'slug',
        DEMO_CINEMAS.map((cinema) => cinema.slug),
      )
      .select('id', 'slug');
    const cinemaIdBySlug = new Map(cinemaRows.map((row) => [row.slug, row.id]));

    const nvcCinemaId = cinemaIdBySlug.get(NGUYEN_VAN_CU_SLUG);
    if (nvcCinemaId) {
      await trx('users')
        .whereIn('email', DEMO_SCOPED_USER_EMAILS)
        .whereNull('cinema_id')
        .update({ cinema_id: nvcCinemaId });
    }

    const auditoriumPayload = DEMO_AUDITORIUMS.map((item) => ({
      cinema_id: cinemaIdBySlug.get(item.cinemaSlug),
      name: item.name,
      format: item.format,
      row_count: item.rowCount,
      col_count: item.colCount,
    }));

    await trx('auditoriums').insert(auditoriumPayload).onConflict(['cinema_id', 'name']).ignore();

    const auditoriumRows = await trx('auditoriums')
      .whereIn('cinema_id', [...cinemaIdBySlug.values()])
      .select('id', 'cinema_id', 'name', 'row_count', 'col_count');

    // Bảo toàn tuyệt đối sơ đồ ghế của các phòng đã có ghế (kể cả khi Admin đã xóa/tùy chỉnh ghế
    // hoặc thay đổi cấu hình hàng ghế đôi): chỉ sinh sơ đồ ghế khởi tạo cho phòng chưa có ghế nào.
    const auditoriumIds = auditoriumRows.map((row) => row.id);
    const seededAuditoriumIds = new Set(
      auditoriumIds.length > 0
        ? await trx('seats').whereIn('auditorium_id', auditoriumIds).distinct().pluck('auditorium_id')
        : [],
    );

    const auditoriumByKey = new Map(auditoriumRows.map((row) => [`${row.cinema_id}:${row.name}`, row]));
    const allSeats = [];

    for (const spec of DEMO_AUDITORIUMS) {
      const cinemaId = cinemaIdBySlug.get(spec.cinemaSlug);
      const auditorium = auditoriumByKey.get(`${cinemaId}:${spec.name}`);
      if (!auditorium || seededAuditoriumIds.has(auditorium.id)) continue;

      allSeats.push(
        ...buildAuditoriumSeats({
          auditoriumId: auditorium.id,
          rowCount: auditorium.row_count,
          colCount: auditorium.col_count,
        }),
      );
    }

    for (let i = 0; i < allSeats.length; i += SEAT_CHUNK_SIZE) {
      const chunk = allSeats.slice(i, i + SEAT_CHUNK_SIZE);
      await trx('seats').insert(chunk).onConflict(['auditorium_id', 'row_label', 'seat_number']).ignore();
    }
  });
}
