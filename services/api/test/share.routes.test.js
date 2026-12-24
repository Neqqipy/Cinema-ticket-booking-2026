import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDb } from '../src/db/knex.js';
import { createMoviesService } from '../src/modules/catalog/movies.service.js';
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

describe('SSR Share helpers & route (/share/movies/:slug)', () => {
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
    };
    const app = createApp({ shareService, webAppUrl: 'https://cinevn.vn' });

    const res = await request(app).get('/share/movies/khong-ton-tai');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Không tìm thấy phim');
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

describe.skipIf(!process.env.TEST_CORE_DATABASE_URL)('SSR Share integration (PostgreSQL 17)', () => {
  let db;
  let app;
  let testMovieId;
  const testSlug = `ssr-xss-check-${Date.now()}`;

  beforeAll(async () => {
    db = createDb(process.env.TEST_CORE_DATABASE_URL, { pool: { min: 0, max: 2 } });
    await db.migrate.latest();

    const [inserted] = await db('movies')
      .insert({
        title: 'Phim kiểm thử <script>alert(1)</script> "SSR"',
        slug: testSlug,
        description: 'Mô tả tích hợp PostgreSQL 17',
        director: 'Đạo diễn kiểm thử',
        duration_minutes: 120,
        age_rating: 'T13',
        poster_url: '/images/posters/test-ssr.jpg',
        status: 'now_showing',
      })
      .returning(['id']);
    testMovieId = inserted.id;

    const moviesService = createMoviesService({ db });
    const shareService = createShareService({ db, moviesService });
    app = createApp({ shareService, webAppUrl: 'https://cinevn.vn' });
  });

  afterAll(async () => {
    if (testMovieId) {
      await db('movies').where({ id: testMovieId }).del();
    }
    if (db) {
      await db.destroy();
    }
  });

  it('truy vấn thật PostgreSQL 17 và render HTML SSR đã escape XSS đầy đủ', async () => {
    const res = await request(app).get(`/share/movies/${testSlug}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain(
      '<meta property="og:title" content="Phim kiểm thử &lt;script&gt;alert(1)&lt;/script&gt; &quot;SSR&quot;" />',
    );
    expect(res.text).toContain('<meta property="og:image" content="https://cinevn.vn/images/posters/test-ssr.jpg" />');
  });
});
