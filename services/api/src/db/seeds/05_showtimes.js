import { NGUYEN_VAN_CU_SLUG } from './02_cinemas_auditoriums_seats.js';

const DEFAULT_CLEANING_MINUTES = 15;
const MINUTE_MS = 60 * 1000;

/**
 * Dữ liệu mẫu đề xuất (demo) cho lịch chiếu tại 3 cụm rạp CinemaVN.
 * Mọi thời điểm lưu chuẩn UTC (`Z`), tương ứng khung giờ chiều/tối tại `Asia/Ho_Chi_Minh` (UTC+7).
 */
export const DEMO_SHOWTIMES = [
  {
    cinemaSlug: NGUYEN_VAN_CU_SLUG,
    auditoriumName: 'Phòng 1 - 2D',
    movieSlug: 'dat-rung-phuong-nam',
    startsAt: '2026-12-22T07:00:00.000Z',
    status: 'on_sale',
  },
  {
    cinemaSlug: NGUYEN_VAN_CU_SLUG,
    auditoriumName: 'Phòng 1 - 2D',
    movieSlug: 'lat-mat-chuyen-tau-dem',
    startsAt: '2026-12-22T10:00:00.000Z',
    status: 'on_sale',
  },
  {
    cinemaSlug: NGUYEN_VAN_CU_SLUG,
    auditoriumName: 'Phòng 2 - 3D',
    movieSlug: 'meo-con-du-ky',
    startsAt: '2026-12-22T08:00:00.000Z',
    status: 'draft',
  },
  {
    cinemaSlug: NGUYEN_VAN_CU_SLUG,
    auditoriumName: 'Phòng 3 - IMAX',
    movieSlug: 'biet-doi-khong-gian-chan-troi-moi',
    startsAt: '2026-12-22T12:00:00.000Z',
    status: 'on_sale',
  },
  {
    cinemaSlug: 'cinemavn-thao-dien',
    auditoriumName: 'Phòng 1 - 2D',
    movieSlug: 'ngoi-nha-tren-doi-suong',
    startsAt: '2026-12-22T13:00:00.000Z',
    status: 'on_sale',
  },
  {
    cinemaSlug: 'cinemavn-ba-trieu',
    auditoriumName: 'Phòng 1 - 2D',
    movieSlug: 'dat-rung-phuong-nam',
    startsAt: '2026-12-22T11:30:00.000Z',
    status: 'draft',
  },
];

function resolveCleaningMinutes() {
  const parsed = Number(process.env.SHOWTIME_CLEANING_MINUTES ?? DEFAULT_CLEANING_MINUTES);
  if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 120) {
    return parsed;
  }
  return DEFAULT_CLEANING_MINUTES;
}

/**
 * Nạp dữ liệu mẫu suất chiếu theo kiểu idempotent: bỏ qua nếu phòng chiếu đã có
 * suất chưa hủy trùng khung giờ (tránh ghi đè chỉnh sửa của Manager/Admin khi chạy lại seed).
 *
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const cleaningMinutes = resolveCleaningMinutes();

  await knex.transaction(async (trx) => {
    const cinemas = await trx('cinemas').select('id', 'slug');
    const cinemaBySlug = new Map(cinemas.map((cinema) => [cinema.slug, cinema.id]));

    const auditoriums = await trx('auditoriums').select('id', 'cinema_id', 'name', 'format');
    const auditoriumByKey = new Map(auditoriums.map((aud) => [`${aud.cinema_id}:${aud.name}`, aud]));

    const movies = await trx('movies').select('id', 'slug', 'duration_minutes');
    const movieBySlug = new Map(movies.map((movie) => [movie.slug, movie]));

    for (const item of DEMO_SHOWTIMES) {
      const cinemaId = cinemaBySlug.get(item.cinemaSlug);
      const movie = movieBySlug.get(item.movieSlug);
      if (!cinemaId || !movie) continue;

      const auditorium = auditoriumByKey.get(`${cinemaId}:${item.auditoriumName}`);
      if (!auditorium) continue;

      const startsAt = new Date(item.startsAt);
      const endsAt = new Date(startsAt.getTime() + (movie.duration_minutes + cleaningMinutes) * MINUTE_MS);
      const now = new Date();
      let effectiveStatus = item.status;
      if (effectiveStatus === 'on_sale') {
        if (endsAt <= now) {
          effectiveStatus = 'completed';
        } else if (startsAt <= now) {
          effectiveStatus = 'started';
        }
      }

      const overlapping = await trx('showtimes')
        .where({ auditorium_id: auditorium.id })
        .whereNot({ status: 'cancelled' })
        .andWhere('starts_at', '<', endsAt)
        .andWhere('ends_at', '>', startsAt)
        .first('id');

      if (overlapping) continue;

      await trx('showtimes').insert({
        movie_id: movie.id,
        auditorium_id: auditorium.id,
        cinema_id: cinemaId,
        starts_at: startsAt,
        ends_at: endsAt,
        format: auditorium.format,
        status: effectiveStatus,
      });
    }
  });
}
