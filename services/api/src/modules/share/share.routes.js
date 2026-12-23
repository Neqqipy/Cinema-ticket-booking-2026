import { Router } from 'express';
import {
  renderMovieShareHtml,
  renderNotFoundShareHtml,
  renderTicketShareHtml,
  sanitizeShareUrl,
} from './share.html.js';

const BOOKING_CODE_REGEX = /^[A-Za-z0-9_-]{4,40}$/;

function buildRequestOrigin(req) {
  const host = req.get('host');
  if (!host) {
    return '';
  }
  const protocol = req.protocol === 'https' ? 'https' : 'http';
  return `${protocol}://${host}`;
}

function buildSpaUrl(webAppUrl, pathname) {
  const safeBase = sanitizeShareUrl(webAppUrl, { requireAbsoluteHttp: true });
  if (!safeBase) {
    return pathname;
  }
  return `${safeBase.replace(/\/+$/, '')}${pathname}`;
}

/**
 * Router SSR công khai (`/share/movies/:slug`, `/share/tickets/:code`).
 * Phải được gắn TRƯỚC `notFoundHandler` để crawler mạng xã hội và `curl` nhận trực tiếp HTML có OpenGraph.
 */
export function createShareRouter({ shareService, webAppUrl = '' }) {
  const router = Router();
  const safeWebOrigin = sanitizeShareUrl(webAppUrl, { requireAbsoluteHttp: true }) ?? '';

  router.get('/movies/:slug', async (req, res, next) => {
    const slug = String(req.params.slug ?? '').trim();
    const fallbackSpaUrl = buildSpaUrl(safeWebOrigin, '/');

    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('X-Content-Type-Options', 'nosniff');

    if (!slug || slug.length > 220) {
      res.set('Cache-Control', 'no-store');
      return res.status(404).send(
        renderNotFoundShareHtml({
          title: 'Không tìm thấy phim',
          message: 'Đường dẫn chia sẻ phim không hợp lệ.',
          spaUrl: fallbackSpaUrl,
        }),
      );
    }

    try {
      const data = await shareService.getMovieShareData(slug);
      if (!data) {
        res.set('Cache-Control', 'no-store');
        return res.status(404).send(
          renderNotFoundShareHtml({
            title: 'Không tìm thấy phim',
            message: 'Phim bạn đang tìm không tồn tại hoặc đã ngừng phát hành.',
            spaUrl: fallbackSpaUrl,
          }),
        );
      }

      const origin = buildRequestOrigin(req);
      const shareUrl = origin ? `${origin}/share/movies/${encodeURIComponent(data.movie.slug)}` : '';
      const spaUrl = buildSpaUrl(safeWebOrigin, `/movies/${encodeURIComponent(data.movie.slug)}`);

      res.set('Cache-Control', 'public, max-age=60');
      return res.status(200).send(
        renderMovieShareHtml({
          movie: data.movie,
          showtimes: data.showtimes,
          shareUrl,
          spaUrl,
          webOrigin: safeWebOrigin || origin,
        }),
      );
    } catch (err) {
      if (err?.status === 504) {
        res.set('Cache-Control', 'no-store');
        return res.status(504).send(
          renderNotFoundShareHtml({
            title: 'Tạm thời quá tải',
            message: err.message,
            spaUrl: fallbackSpaUrl,
          }),
        );
      }
      return next(err);
    }
  });

  router.get('/tickets/:code', async (req, res, next) => {
    const code = String(req.params.code ?? '').trim();
    const fallbackSpaUrl = buildSpaUrl(safeWebOrigin, '/booking-lookup');

    res.set('Content-Type', 'text/html; charset=utf-8');
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'no-store');

    if (!BOOKING_CODE_REGEX.test(code)) {
      return res.status(404).send(
        renderNotFoundShareHtml({
          title: 'Không tìm thấy vé chia sẻ',
          message: 'Mã đặt chỗ không hợp lệ hoặc không tồn tại.',
          spaUrl: fallbackSpaUrl,
        }),
      );
    }

    try {
      const ticket = await shareService.getTicketShareData(code);
      if (!ticket) {
        return res.status(404).send(
          renderNotFoundShareHtml({
            title: 'Không tìm thấy vé chia sẻ',
            message: 'Không tìm thấy thông tin vé tương ứng với mã đặt chỗ này.',
            spaUrl: fallbackSpaUrl,
          }),
        );
      }

      const origin = buildRequestOrigin(req);
      const shareUrl = origin ? `${origin}/share/tickets/${encodeURIComponent(ticket.bookingCode)}` : '';
      const spaUrl = ticket.movieSlug
        ? buildSpaUrl(safeWebOrigin, `/movies/${encodeURIComponent(ticket.movieSlug)}`)
        : fallbackSpaUrl;

      return res.status(200).send(
        renderTicketShareHtml({
          ticket,
          shareUrl,
          spaUrl,
        }),
      );
    } catch (err) {
      if (err?.status === 504) {
        return res.status(504).send(
          renderNotFoundShareHtml({
            title: 'Tạm thời quá tải',
            message: err.message,
            spaUrl: fallbackSpaUrl,
          }),
        );
      }
      return next(err);
    }
  });

  return router;
}
