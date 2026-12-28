import { PRICING_SEAT_TYPES, matchPricingRule, resolveVietnamShowtimeContext } from '@cinema/shared-schemas/pricing';

const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Khoảng lịch chiếu và số bản ghi tối đa nạp cho trợ lý, giữ prompt gọn và chi phí ổn định. */
export const SHOWTIME_WINDOW_DAYS = 7;
export const MAX_SHOWTIMES = 150;
const MAX_MOVIES = 60;
const MAX_CONCESSIONS = 40;
const MAX_DESCRIPTION_LENGTH = 120;

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VIETNAM_TIMEZONE,
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Ví dụ `Chủ Nhật 27/12/2026 19:30` theo giờ Việt Nam. */
export function formatVietnamDateTime(value) {
  const parts = Object.fromEntries(dateTimeFormatter.formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${parts.weekday} ${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

function truncate(text, maxLength) {
  const value = String(text ?? '').trim();
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value;
}

/** Giá một suất chiếu theo thứ tự `PRICING_SEAT_TYPES`, dùng chung quy tắc với lúc tính tiền đơn đặt vé. */
function resolveSeatPrices(showtime, pricingRules) {
  const { dayType, timeSeconds } = resolveVietnamShowtimeContext(showtime.starts_at);
  return PRICING_SEAT_TYPES.map((seatType) => {
    const rule = matchPricingRule({ pricingRules, format: showtime.format, seatType, dayType, timeSeconds });
    return rule ? Number(rule.price_vnd) : null;
  });
}

/**
 * Nạp dữ liệu công khai (phim, suất chiếu đang bán, giá vé, bắp nước, cụm rạp) cho trợ lý ảo.
 * Chỉ đọc dữ liệu ai cũng xem được trên web; không đụng tới bảng người dùng hay đơn đặt vé.
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 */
export function createAssistantContextLoader({ db }) {
  /** @param {Date} now */
  return async function loadAssistantContext(now) {
    const [movies, showtimeRows, pricingRules, concessions, cinemas] = await Promise.all([
      db('movies as m')
        .leftJoin('movie_genres as mg', 'mg.movie_id', 'm.id')
        .leftJoin('genres as g', 'g.id', 'mg.genre_id')
        .whereIn('m.status', ['now_showing', 'coming_soon'])
        .groupBy('m.id')
        .orderBy([
          { column: 'm.status', order: 'desc' },
          { column: 'm.release_date', order: 'desc', nulls: 'last' },
          { column: 'm.id', order: 'asc' },
        ])
        .limit(MAX_MOVIES)
        .select(
          'm.title',
          'm.description',
          'm.director',
          'm.duration_minutes',
          'm.age_rating',
          'm.language',
          'm.status',
          db.raw("to_char(m.release_date, 'DD/MM/YYYY') as release_date_label"),
          db.raw("string_agg(g.name, ', ' order by g.name) as genres"),
        ),
      db('showtimes as s')
        .join('movies as m', 'm.id', 's.movie_id')
        .join('cinemas as c', 'c.id', 's.cinema_id')
        .join('auditoriums as a', 'a.id', 's.auditorium_id')
        .where('s.status', 'on_sale')
        .where('c.is_active', true)
        .where('a.is_active', true)
        .whereNot('m.status', 'ended')
        .where('s.starts_at', '>', now)
        .where('s.starts_at', '<', new Date(now.getTime() + SHOWTIME_WINDOW_DAYS * DAY_MS))
        .orderBy([
          { column: 's.starts_at', order: 'asc' },
          { column: 's.id', order: 'asc' },
        ])
        .limit(MAX_SHOWTIMES + 1)
        .select('m.title as movie', 'c.name as cinema', 'a.name as auditorium', 's.format', 's.starts_at'),
      db('pricing_rules')
        .where({ is_active: true })
        .orderBy(['format', 'seat_type', 'day_type', 'start_time'])
        .select('format', 'seat_type', 'day_type', 'start_time', 'end_time', 'price_vnd', 'priority', 'is_active'),
      db('concessions')
        .where({ is_available: true })
        .orderBy('price_vnd', 'asc')
        .limit(MAX_CONCESSIONS)
        .select('name', 'price_vnd'),
      db('cinemas').where({ is_active: true }).orderBy(['city', 'name']).select('name', 'address', 'city'),
    ]);

    const showtimes = showtimeRows.slice(0, MAX_SHOWTIMES);

    return {
      movies: movies.map((movie) => ({
        title: movie.title,
        status: movie.status,
        genres: movie.genres ?? '',
        durationMinutes: movie.duration_minutes,
        ageRating: movie.age_rating,
        language: movie.language,
        director: movie.director ?? '',
        releaseDate: movie.release_date_label ?? '',
        description: truncate(movie.description, MAX_DESCRIPTION_LENGTH),
      })),
      showtimes: showtimes.map((showtime) => ({
        startsAt: showtime.starts_at,
        movie: showtime.movie,
        cinema: showtime.cinema,
        auditorium: showtime.auditorium,
        format: showtime.format,
        seatPricesVnd: resolveSeatPrices(showtime, pricingRules),
      })),
      showtimesTruncated: showtimeRows.length > MAX_SHOWTIMES,
      pricingRules: pricingRules.map((rule) => ({
        format: rule.format,
        seatType: rule.seat_type,
        dayType: rule.day_type,
        timeSlot: `${String(rule.start_time).slice(0, 5)}-${String(rule.end_time).slice(0, 5)}`,
        priceVnd: Number(rule.price_vnd),
      })),
      concessions: concessions.map((item) => ({ name: item.name, priceVnd: Number(item.price_vnd) })),
      cinemas: cinemas.map((cinema) => ({ name: cinema.name, address: cinema.address, city: cinema.city })),
    };
  };
}
