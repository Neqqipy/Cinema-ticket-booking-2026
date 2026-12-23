import { HttpError } from '../../http/errors.js';

const DEFAULT_TIMEOUT_MS = 3000;

/**
 * Bọc tác vụ đọc dữ liệu SSR với timeout ngắn dùng `AbortSignal.timeout`
 * để tránh treo kết nối nếu truy vấn nội bộ hoặc dịch vụ phụ trợ phản hồi chậm.
 */
async function runWithTimeout(taskFn, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const signal = AbortSignal.timeout(timeoutMs);

  let onAbort;
  const timeoutPromise = new Promise((_, reject) => {
    onAbort = () => {
      reject(new HttpError(504, 'SHARE_TIMEOUT', 'Quá thời gian tải dữ liệu trang chia sẻ. Vui lòng thử lại sau.'));
    };
    if (signal.aborted) {
      onAbort();
    } else {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });

  try {
    return await Promise.race([Promise.resolve().then(() => taskFn(signal)), timeoutPromise]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Dịch vụ đọc dữ liệu công khai cho các trang chia sẻ SSR (`/share/movies/:slug`, `/share/tickets/:code`).
 * Luôn lọc tối thiểu trường cần thiết và không bao giờ truy vấn/trả về PII khách hàng (email, SĐT, họ tên).
 */
export function createShareService({ db, moviesService, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  return {
    async getMovieShareData(slugOrId) {
      return runWithTimeout(async () => {
        let movie;
        try {
          movie = await moviesService.getByIdOrSlug(slugOrId);
        } catch (err) {
          if (err?.status === 404) {
            return null;
          }
          throw err;
        }

        if (!movie) {
          return null;
        }

        let showtimes = [];
        if (db) {
          const rows = await db('showtimes as s')
            .join('cinemas as c', 'c.id', 's.cinema_id')
            .join('auditoriums as a', 'a.id', 's.auditorium_id')
            .where('s.movie_id', movie.id)
            .andWhere('s.status', 'on_sale')
            .andWhere('s.starts_at', '>=', db.fn.now())
            .orderBy('s.starts_at', 'asc')
            .limit(6)
            .select('s.id', 's.starts_at as startsAt', 's.format', 'c.name as cinemaName', 'a.name as auditoriumName');
          showtimes = rows;
        }

        return { movie, showtimes };
      }, timeoutMs);
    },

    async getTicketShareData(bookingCode) {
      return runWithTimeout(async () => {
        if (!db) {
          return null;
        }
        const normalizedCode = String(bookingCode ?? '')
          .trim()
          .toUpperCase();
        if (!normalizedCode) {
          return null;
        }

        // Chỉ chọn trường hiển thị vé không chứa PII (tuyệt đối không đọc email/SĐT/họ tên)
        const row = await db('bookings as b')
          .join('showtimes as s', 's.id', 'b.showtime_id')
          .join('movies as m', 'm.id', 's.movie_id')
          .join('cinemas as c', 'c.id', 's.cinema_id')
          .join('auditoriums as a', 'a.id', 's.auditorium_id')
          .where('b.booking_code', normalizedCode)
          .first(
            'b.id',
            'b.booking_code as bookingCode',
            'b.status',
            's.starts_at as startsAt',
            's.format',
            'm.title as movieTitle',
            'm.slug as movieSlug',
            'c.name as cinemaName',
            'a.name as auditoriumName',
          );

        if (!row) {
          return null;
        }

        const seatRows = await db('booking_seats as bs')
          .join('seats as st', 'st.id', 'bs.seat_id')
          .where('bs.booking_id', row.id)
          .andWhere('bs.is_active', true)
          .orderBy('st.row_label', 'asc')
          .orderBy('st.seat_number', 'asc')
          .select('st.row_label as rowLabel', 'st.seat_number as seatNumber');

        return {
          bookingCode: row.bookingCode,
          status: row.status,
          startsAt: row.startsAt,
          format: row.format,
          movieTitle: row.movieTitle,
          movieSlug: row.movieSlug,
          cinemaName: row.cinemaName,
          auditoriumName: row.auditoriumName,
          seats: seatRows.map((s) => `${s.rowLabel}${s.seatNumber}`),
        };
      }, timeoutMs);
    },
  };
}
