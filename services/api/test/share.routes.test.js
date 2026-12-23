import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { escapeHtml, sanitizeShareUrl } from '../src/modules/share/share.html.js';
import { createShareService } from '../src/modules/share/share.service.js';

const SAMPLE_MOVIE = {
  id: '55555555-5555-4555-8555-555555555501',
  title: 'Dune: Hành Tinh Cát 2',
  slug: 'dune-2',
  description: 'Hành trình trở lại hành tinh cát Arrakis.',
  director: 'Denis Villeneuve',
  durationMinutes: 166,
  ageRating: 'T16',
  posterUrl: '/images/posters/dune-2.jpg',
  status: 'now_showing',
  genres: [{ id: 'g-1', name: 'Khoa học viễn tưởng', slug: 'khoa-hoc-vien-tuong' }],
};

const SAMPLE_SHOWTIMES = [
  {
    id: 'st-1',
    startsAt: '2026-12-25T12:30:00.000Z',
    format: 'IMAX',
    cinemaName: 'CineVN Landmark 81',
    auditoriumName: 'Phòng 03',
  },
];

const SAMPLE_TICKET = {
  bookingCode: 'CINE-2026-AB12',
  status: 'confirmed',
  startsAt: '2026-12-25T12:30:00.000Z',
  format: 'IMAX',
  movieTitle: 'Dune: Hành Tinh Cát 2',
  movieSlug: 'dune-2',
  cinemaName: 'CineVN Landmark 81',
  auditoriumName: 'Phòng 03',
  seats: ['E5', 'E6'],
};

describe('SSR Share helpers & routes (/share/movies/:slug, /share/tickets/:code)', () => {
  it('escapeHtml chuyển đổi đầy đủ ký tự đặc biệt HTML chống XSS', () => {
    expect(escapeHtml(`<script>alert("xss" & '1')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;',
    );
  });

  it('sanitizeShareUrl chỉ chấp nhận http(s) hoặc đường dẫn nội bộ hợp lệ và chặn javascript:/data://', () => {
    expect(sanitizeShareUrl('https://cdn.cinevn.vn/poster.jpg', { requireAbsoluteHttp: true })).toBe(
      'https://cdn.cinevn.vn/poster.jpg',
    );
    expect(
      sanitizeShareUrl('/images/posters/dune-2.jpg', {
        baseOrigin: 'https://cinevn.vn',
        requireAbsoluteHttp: true,
      }),
    ).toBe('https://cinevn.vn/images/posters/dune-2.jpg');
    expect(sanitizeShareUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeShareUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeShareUrl('//evil.example/poster.jpg')).toBeNull();
  });

  it('GET /share/movies/:slug trả về HTML SSR đầy đủ thẻ OpenGraph og:title, og:description, og:image', async () => {
    const shareService = {
      getMovieShareData: vi.fn().mockResolvedValue({ movie: SAMPLE_MOVIE, showtimes: SAMPLE_SHOWTIMES }),
      getTicketShareData: vi.fn(),
    };
    const app = createApp({ shareService, webAppUrl: 'https://cinevn.vn' });

    const res = await request(app).get('/share/movies/dune-2');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toContain('max-age=60');
    expect(res.text).toContain('<!DOCTYPE html>');
    expect(res.text).toContain('<meta property="og:title" content="Dune: Hành Tinh Cát 2" />');
    expect(res.text).toContain('<meta property="og:image" content="https://cinevn.vn/images/posters/dune-2.jpg" />');
    expect(res.text).toContain('CineVN Landmark 81');
    expect(res.text).toContain('19:30 · 25/12/2026');
    expect(res.text).toContain('href="https://cinevn.vn/movies/dune-2"');
  });

  it('chống XSS: escape toàn bộ <script> trong title/description/director và loại bỏ posterUrl javascript:', async () => {
    const xssMovie = {
      ...SAMPLE_MOVIE,
      title: 'Phim <script>alert("xss")</script>',
      description: 'Mô tả "><img src=x onerror=alert(1)>',
      director: `Đạo diễn '<b>hack</b>'`,
      posterUrl: 'javascript:alert(document.cookie)',
    };
    const shareService = {
      getMovieShareData: vi.fn().mockResolvedValue({ movie: xssMovie, showtimes: [] }),
      getTicketShareData: vi.fn(),
    };
    const app = createApp({ shareService, webAppUrl: 'https://cinevn.vn' });

    const res = await request(app).get('/share/movies/xss-test');

    expect(res.status).toBe(200);
    expect(res.text).not.toContain('<script>alert');
    expect(res.text).not.toContain('javascript:alert');
    expect(res.text).not.toContain('<meta property="og:image"');
    expect(res.text).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(res.text).toContain('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;');
  });

  it('GET /share/movies/:slug trả về 404 HTML thân thiện khi không tìm thấy phim', async () => {
    const shareService = {
      getMovieShareData: vi.fn().mockResolvedValue(null),
      getTicketShareData: vi.fn(),
    };
    const app = createApp({ shareService, webAppUrl: 'https://cinevn.vn' });

    const res = await request(app).get('/share/movies/khong-ton-tai');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Không tìm thấy phim');
    expect(res.text).toContain('noindex, nofollow');
  });

  it('GET /share/tickets/:code trả về HTML SSR kèm Cache-Control: no-store và không lộ PII', async () => {
    const shareService = {
      getMovieShareData: vi.fn(),
      getTicketShareData: vi.fn().mockResolvedValue(SAMPLE_TICKET),
    };
    const app = createApp({ shareService, webAppUrl: 'https://cinevn.vn' });

    const res = await request(app).get('/share/tickets/CINE-2026-AB12');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).toContain('CINE-2026-AB12');
    expect(res.text).toContain('Dune: Hành Tinh Cát 2');
    expect(res.text).toContain('E5, E6');
    expect(res.text).toContain('Đã xác nhận');
    expect(res.text).toContain('noindex, nofollow');
  });

  it('trả về 504 HTML an toàn khi tác vụ tải dữ liệu SSR vượt quá ngưỡng timeout (AbortSignal.timeout)', async () => {
    const slowMoviesService = {
      getByIdOrSlug: () => new Promise(() => {}),
    };
    const shareService = createShareService({
      db: null,
      moviesService: slowMoviesService,
      timeoutMs: 30,
    });
    const app = createApp({ shareService, webAppUrl: 'https://cinevn.vn' });

    const res = await request(app).get('/share/movies/slow-movie');

    expect(res.status).toBe(504);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).toContain('Quá thời gian tải dữ liệu trang chia sẻ');
  });
});
