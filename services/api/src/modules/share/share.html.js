const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';

const HTML_ESCAPE_MAP = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

const BOOKING_STATUS_LABELS = Object.freeze({
  confirmed: 'Đã xác nhận',
  pending_payment: 'Chờ thanh toán',
  cancelled: 'Đã hủy',
  expired: 'Đã hết hạn',
});

const MOVIE_STATUS_LABELS = Object.freeze({
  now_showing: 'Đang chiếu',
  coming_soon: 'Sắp chiếu',
  ended: 'Ngừng chiếu',
});

/**
 * Escape toàn bộ ký tự đặc biệt HTML (`&`, `<`, `>`, `"`, `'`) để chống XSS
 * khi nội suy dữ liệu động vào nội dung HTML hoặc thuộc tính thẻ `<meta>`.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

function hasControlChars(str) {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Kiểm chứng URL dùng cho thẻ `<meta property="og:image">`, `<img src>` và `<a href>`.
 * Chỉ chấp nhận `http://`, `https://` hợp lệ hoặc đường dẫn nội bộ bắt đầu bằng `/`
 * (từ chối `//`, `javascript:`, `data:`, ký tự điều khiển).
 */
export function sanitizeShareUrl(rawUrl, { baseOrigin = '', requireAbsoluteHttp = false } = {}) {
  if (typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || hasControlChars(trimmed)) {
    return null;
  }

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
      return null;
    }
    if (requireAbsoluteHttp) {
      const safeOrigin = sanitizeShareUrl(baseOrigin, { requireAbsoluteHttp: true });
      if (!safeOrigin) {
        return null;
      }
      return `${safeOrigin.replace(/\/+$/, '')}${trimmed}`;
    }
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatVnDateTime(isoDateTime) {
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const time = new Intl.DateTimeFormat('vi-VN', {
    timeZone: VIETNAM_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  const day = new Intl.DateTimeFormat('vi-VN', {
    timeZone: VIETNAM_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
  return `${time} · ${day}`;
}

const SHARED_STYLES = `
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #09090b;
    color: #f4f4f5;
    line-height: 1.5;
  }
  .wrap { max-width: 920px; margin: 0 auto; padding: 28px 16px 48px; }
  .brand { display: inline-flex; align-items: center; gap: 8px; font-weight: 800; font-size: 18px; color: #f4f4f5; text-decoration: none; margin-bottom: 20px; }
  .brand-dot { width: 10px; height: 10px; border-radius: 999px; background: #e11d48; display: inline-block; }
  .card { background: #141115; border: 1px solid #27272a; border-radius: 18px; padding: 24px; }
  .hero { display: grid; grid-template-columns: 220px 1fr; gap: 24px; align-items: start; }
  @media (max-width: 680px) { .hero { grid-template-columns: 1fr; } .poster { max-width: 220px; margin: 0 auto; } }
  .poster { width: 100%; aspect-ratio: 2 / 3; border-radius: 12px; overflow: hidden; background: linear-gradient(135deg, #4c0519, #0f172a); display: flex; align-items: center; justify-content: center; border: 1px solid #27272a; }
  .poster img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .poster-fallback { font-size: 13px; color: #a1a1aa; text-align: center; padding: 12px; }
  .badges { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
  .badge { font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: #27272a; color: #e4e4e7; }
  .badge-primary { background: #e11d48; color: #ffffff; }
  .badge-warn { background: rgba(245, 158, 11, 0.16); color: #fbbf24; }
  h1 { margin: 0 0 8px; font-size: 28px; line-height: 1.2; letter-spacing: -0.02em; }
  .meta { color: #a1a1aa; font-size: 14px; margin: 0 0 12px; }
  .desc { color: #d4d4d8; font-size: 15px; margin: 0 0 20px; }
  .cta { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border-radius: 10px; background: #e11d48; color: #ffffff; font-weight: 700; text-decoration: none; font-size: 14px; }
  .cta:hover { background: #be123c; }
  .section-title { margin: 28px 0 12px; font-size: 17px; font-weight: 800; }
  .showtime-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
  .showtime-item { background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 12px 14px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .showtime-time { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 800; color: #fbbf24; font-size: 14px; white-space: nowrap; }
  .ticket-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; margin-top: 16px; }
  .ticket-cell { background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 12px 14px; }
  .ticket-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #a1a1aa; margin-bottom: 4px; }
  .ticket-value { font-size: 15px; font-weight: 700; color: #f4f4f5; }
  footer { margin-top: 28px; font-size: 12px; color: #71717a; text-align: center; }
`;

export function renderMovieShareHtml({ movie, showtimes = [], shareUrl = '', spaUrl = '/', webOrigin = '' }) {
  const title = movie.title ?? 'Phim tại CineVN';
  const genresText =
    Array.isArray(movie.genres) && movie.genres.length > 0 ? movie.genres.map((g) => g.name).join(', ') : '';
  const description =
    movie.description?.trim() ||
    `Đặt vé xem phim ${title} tại hệ thống rạp CineVN (${movie.durationMinutes} phút · ${movie.ageRating}).`;
  const statusLabel = MOVIE_STATUS_LABELS[movie.status] ?? movie.status ?? 'Đang chiếu';

  const safeShareUrl = sanitizeShareUrl(shareUrl, { requireAbsoluteHttp: true });
  const safeSpaUrl = sanitizeShareUrl(spaUrl) ?? '/';
  const safeOgImage = sanitizeShareUrl(movie.posterUrl, { baseOrigin: webOrigin, requireAbsoluteHttp: true });
  const safeImgSrc = sanitizeShareUrl(movie.posterUrl, { baseOrigin: webOrigin });

  const pageTitle = `${title} — Đặt vé tại CineVN`;

  const ogImageTags = safeOgImage
    ? `
  <meta property="og:image" content="${escapeHtml(safeOgImage)}" />
  <meta name="twitter:image" content="${escapeHtml(safeOgImage)}" />`
    : '';

  const canonicalTags = safeShareUrl
    ? `
  <link rel="canonical" href="${escapeHtml(safeShareUrl)}" />
  <meta property="og:url" content="${escapeHtml(safeShareUrl)}" />`
    : '';

  const showtimesHtml =
    showtimes.length > 0
      ? `<h2 class="section-title">Suất chiếu sắp tới (Asia/Ho_Chi_Minh)</h2>
        <div class="showtime-grid">
          ${showtimes
            .map(
              (st) => `<div class="showtime-item">
                <div>
                  <div style="font-weight:700;font-size:14px">${escapeHtml(st.cinemaName || 'Hệ thống rạp CineVN')}</div>
                  <div style="color:#a1a1aa;font-size:12px">${escapeHtml(st.auditoriumName ? `${st.auditoriumName} · ` : '')}${escapeHtml(st.format || '2D')}</div>
                </div>
                <div class="showtime-time">${escapeHtml(formatVnDateTime(st.startsAt))}</div>
              </div>`,
            )
            .join('')}
        </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}" />${canonicalTags}
  <meta property="og:type" content="video.movie" />
  <meta property="og:site_name" content="CineVN" />
  <meta property="og:locale" content="vi_VN" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />${ogImageTags}
  <meta name="twitter:card" content="${safeOgImage ? 'summary_large_image' : 'summary'}" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <main class="wrap">
    <a class="brand" href="${escapeHtml(safeSpaUrl)}"><span class="brand-dot" aria-hidden="true"></span>CineVN Cinema</a>
    <article class="card">
      <div class="hero">
        <div class="poster">
          ${
            safeImgSrc
              ? `<img src="${escapeHtml(safeImgSrc)}" alt="Poster phim ${escapeHtml(title)}" width="400" height="600" />`
              : `<div class="poster-fallback">Poster phim<br />${escapeHtml(title)}</div>`
          }
        </div>
        <div>
          <div class="badges">
            <span class="badge badge-primary">${escapeHtml(movie.ageRating || 'P')}</span>
            <span class="badge badge-warn">${escapeHtml(statusLabel)}</span>
            <span class="badge">${escapeHtml(movie.durationMinutes)} phút</span>
          </div>
          <h1>${escapeHtml(title)}</h1>
          <p class="meta">
            ${movie.director ? `Đạo diễn: <strong>${escapeHtml(movie.director)}</strong>` : ''}
            ${movie.director && genresText ? ' · ' : ''}
            ${genresText ? `Thể loại: <strong>${escapeHtml(genresText)}</strong>` : ''}
          </p>
          <p class="desc">${escapeHtml(description)}</p>
          <a class="cta" href="${escapeHtml(safeSpaUrl)}">Đặt vé ngay trên CineVN</a>
        </div>
      </div>
      ${showtimesHtml}
    </article>
    <footer>Trang chia sẻ được kết xuất từ máy chủ (SSR) · Múi giờ Asia/Ho_Chi_Minh (UTC+7)</footer>
  </main>
</body>
</html>`;
}

export function renderTicketShareHtml({ ticket, shareUrl = '', spaUrl = '/' }) {
  const movieTitle = ticket.movieTitle ?? 'Vé xem phim CineVN';
  const statusLabel = BOOKING_STATUS_LABELS[ticket.status] ?? ticket.status ?? 'Đang xử lý';
  const startsAtLabel = formatVnDateTime(ticket.startsAt);
  const seatsLabel = Array.isArray(ticket.seats) && ticket.seats.length > 0 ? ticket.seats.join(', ') : 'Đang cập nhật';
  const ogTitle = `Vé xem phim ${movieTitle} (${ticket.bookingCode})`;
  const ogDesc = `Suất chiếu ${startsAtLabel} tại ${ticket.cinemaName || 'CineVN'} · Trạng thái: ${statusLabel}.`;

  const safeShareUrl = sanitizeShareUrl(shareUrl, { requireAbsoluteHttp: true });
  const safeSpaUrl = sanitizeShareUrl(spaUrl) ?? '/';
  const canonicalTags = safeShareUrl
    ? `
  <link rel="canonical" href="${escapeHtml(safeShareUrl)}" />
  <meta property="og:url" content="${escapeHtml(safeShareUrl)}" />`
    : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(ogTitle)}</title>
  <meta name="description" content="${escapeHtml(ogDesc)}" />${canonicalTags}
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="CineVN" />
  <meta property="og:locale" content="vi_VN" />
  <meta property="og:title" content="${escapeHtml(ogTitle)}" />
  <meta property="og:description" content="${escapeHtml(ogDesc)}" />
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <main class="wrap">
    <a class="brand" href="${escapeHtml(safeSpaUrl)}"><span class="brand-dot" aria-hidden="true"></span>CineVN Cinema</a>
    <article class="card">
      <div class="badges">
        <span class="badge badge-primary">Mã vé: ${escapeHtml(ticket.bookingCode)}</span>
        <span class="badge badge-warn">${escapeHtml(statusLabel)}</span>
        ${ticket.format ? `<span class="badge">${escapeHtml(ticket.format)}</span>` : ''}
      </div>
      <h1>${escapeHtml(movieTitle)}</h1>
      <p class="meta">Thông tin chia sẻ suất chiếu (đã ẩn toàn bộ dữ liệu cá nhân của khách hàng).</p>
      <div class="ticket-grid">
        <div class="ticket-cell">
          <div class="ticket-label">Cụm rạp</div>
          <div class="ticket-value">${escapeHtml(ticket.cinemaName || 'Hệ thống rạp CineVN')}</div>
        </div>
        <div class="ticket-cell">
          <div class="ticket-label">Phòng chiếu</div>
          <div class="ticket-value">${escapeHtml(ticket.auditoriumName || 'Đang cập nhật')}</div>
        </div>
        <div class="ticket-cell">
          <div class="ticket-label">Suất chiếu (UTC+7)</div>
          <div class="ticket-value">${escapeHtml(startsAtLabel)}</div>
        </div>
        <div class="ticket-cell">
          <div class="ticket-label">Vị trí ghế</div>
          <div class="ticket-value">${escapeHtml(seatsLabel)}</div>
        </div>
      </div>
      <div style="margin-top:20px">
        <a class="cta" href="${escapeHtml(safeSpaUrl)}">Mở ứng dụng CineVN</a>
      </div>
    </article>
    <footer>Trang chia sẻ vé SSR · Không lưu bộ nhớ đệm · Múi giờ Asia/Ho_Chi_Minh (UTC+7)</footer>
  </main>
</body>
</html>`;
}

export function renderNotFoundShareHtml({
  title = 'Không tìm thấy nội dung chia sẻ',
  message = 'Đường dẫn chia sẻ không tồn tại hoặc đã bị gỡ bỏ.',
  spaUrl = '/',
} = {}) {
  const safeSpaUrl = sanitizeShareUrl(spaUrl) ?? '/';
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)} — CineVN</title>
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <main class="wrap">
    <a class="brand" href="${escapeHtml(safeSpaUrl)}"><span class="brand-dot" aria-hidden="true"></span>CineVN Cinema</a>
    <article class="card">
      <h1>${escapeHtml(title)}</h1>
      <p class="desc">${escapeHtml(message)}</p>
      <a class="cta" href="${escapeHtml(safeSpaUrl)}">Về trang chủ CineVN</a>
    </article>
  </main>
</body>
</html>`;
}
