import { HttpError } from '../../http/errors.js';

const DEFAULT_TIMEOUT_MS = 3000;

/**
 * Bọc tác vụ đọc dữ liệu SSR với timeout ngắn dùng `AbortSignal.timeout`
 * (kết hợp Knex `.timeout(ms, { cancel: true })` cho truy vấn SQL để hủy truy vấn thật trên PostgreSQL).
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
  } catch (err) {
    if (err?.name === 'KnexTimeoutError' || err?.code === '57014') {
      throw new HttpError(504, 'SHARE_TIMEOUT', 'Quá thời gian tải dữ liệu trang chia sẻ. Vui lòng thử lại sau.');
    }
    throw err;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Dịch vụ đọc dữ liệu công khai cho trang chia sẻ phim SSR (`/share/movies/:slug`).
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
            .andWhere('c.is_active', true)
            .andWhere('a.is_active', true)
            .andWhere('s.starts_at', '>=', db.fn.now())
            .orderBy('s.starts_at', 'asc')
            .limit(6)
            .select('s.id', 's.starts_at as startsAt', 's.format', 'c.name as cinemaName', 'a.name as auditoriumName')
            .timeout(timeoutMs, { cancel: true });
          showtimes = rows;
        }

        return { movie, showtimes };
      }, timeoutMs);
    },
  };
}
