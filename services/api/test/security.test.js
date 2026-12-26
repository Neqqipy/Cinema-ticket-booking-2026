import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createOriginMatcher, parseOriginList } from '../src/http/origins.js';
import { BoundedMemoryStore } from '../src/http/rate-limit.js';
import { createAuthRouter } from '../src/modules/auth/auth.routes.js';

/** Kiểm thử bảo mật mục 3.1 ở tầng HTTP (Issue #39), không cần CSDL. */

const WEB = 'https://cinema.example.com';
const PREVIEW = 'https://cinema-*-team.vercel.app';
const COOKIE = `refresh_token=${'a'.repeat(43)}`;
const LOGIN = { email: 'an@example.com', password: 'MatKhau123' };

const session = () => ({
  user: { id: 'u-1' },
  accessToken: 'jwt',
  expiresIn: 900,
  refreshToken: 'b'.repeat(43),
  refreshTokenExpiresAt: new Date('2026-12-28T08:00:00Z'),
});

function buildApp(options = {}) {
  const authService = {
    register: vi.fn(async () => ({ id: 'u-1' })),
    verifyEmail: vi.fn(async () => ({ id: 'u-1' })),
    login: vi.fn(async () => session()),
    refresh: vi.fn(async () => session()),
    logout: vi.fn(async () => {}),
  };
  return { app: createApp({ authService, corsOrigins: [WEB, PREVIEW], ...options }), authService };
}

const statuses = async (count, send) => {
  const result = [];
  for (let i = 0; i < count; i += 1) result.push((await send(i)).status);
  return result;
};

describe('Header bảo mật (helmet)', () => {
  it('gắn CSP chặn mọi tài nguyên, HSTS, nosniff và chống nhúng iframe cho API, kể cả phản hồi lỗi', async () => {
    const { app } = buildApp();
    for (const path of ['/health', '/khong-ton-tai']) {
      const { headers } = await request(app).get(path);
      expect(headers['content-security-policy']).toContain("default-src 'none'");
      expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(headers['strict-transport-security']).toMatch(/max-age=31536000/);
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['x-frame-options']).toBe('DENY');
      expect(headers).not.toHaveProperty('x-powered-by');
    }
  });

  it('Swagger UI có CSP riêng: script chỉ từ cùng origin, không cho script nội tuyến', async () => {
    const res = await request(buildApp().app).get('/api-docs/');
    expect(res.status).toBe(200);
    expect(res.headers['content-security-policy']).toContain("script-src 'self';");
    // Nếu thư viện chuyển sang script nội tuyến thì CSP trên sẽ làm hỏng trang.
    expect(res.text).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>/);
  });

  it('trang chia sẻ SSR cho phép style nội tuyến và ảnh poster, không cho script', async () => {
    const app = createApp({ shareService: { getMovieShareData: async () => null } });
    const csp = (await request(app).get('/share/movies/x')).headers['content-security-policy'];
    expect(csp).toContain("style-src 'unsafe-inline'");
    expect(csp).toContain("img-src 'self' https: http:");
    expect(csp).not.toContain('script-src');
  });
});

describe('CORS', () => {
  it('phản chiếu origin trong whitelist kèm credentials, trả lời preflight', async () => {
    const { app } = buildApp();
    const res = await request(app).get('/health').set('Origin', WEB);
    expect(res.headers['access-control-allow-origin']).toBe(WEB);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers.vary).toMatch(/Origin/);

    const preflight = await request(app)
      .options('/api/v1/holds')
      .set({ Origin: WEB, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'x-hold-token' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-headers']).toMatch(/X-Hold-Token/);
  });

  it('nhận Vercel Preview khớp mẫu', async () => {
    const origin = 'https://cinema-git-feature-39-team.vercel.app';
    const res = await request(buildApp().app).get('/health').set('Origin', origin);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
  });

  it.each([
    'https://evil.example',
    'https://cinema.example.com.evil.example',
    'http://cinema.example.com',
    'https://cinema-x-team.vercel.app.evil.example',
    'https://cinema-evil.example/-team.vercel.app',
    'https://cinema-x-other.vercel.app',
    'null',
  ])('không trả header CORS cho origin lạ %s', async (origin) => {
    const res = await request(buildApp().app).get('/health').set('Origin', origin);
    expect(res.headers).not.toHaveProperty('access-control-allow-origin');
  });
});

describe('parseOriginList', () => {
  it('tách nhiều origin, bỏ khoảng trắng và mục trùng', () => {
    expect(parseOriginList(` ${WEB}, http://localhost:5173,${WEB},${PREVIEW}`)).toEqual([
      WEB,
      'http://localhost:5173',
      PREVIEW,
    ]);
  });

  it.each([
    '*',
    ',',
    'https://*.vercel.app',
    'https://*-team.vercel.app',
    'https://cinema-*.app',
    'http://cinema-*-team.vercel.app',
    'https://a-*-b-*-c.vercel.app',
    'https://cinema.example.com/',
    'https://cinema.example.com/path',
    'cinema.example.com',
    'javascript:alert(1)',
  ])('từ chối %s', (value) => {
    expect(() => parseOriginList(value)).toThrow();
  });

  it('dấu chấm trong mẫu không khớp ký tự khác', () => {
    expect(createOriginMatcher([PREVIEW])('https://cinema-x-teamXvercel.app')).toBe(false);
  });
});

describe('Kiểm tra Origin trên endpoint dùng cookie (chống CSRF)', () => {
  it.each(['/api/v1/auth/refresh', '/api/v1/auth/logout'])(
    '%s trả 403 với origin lạ, không gọi service',
    async (path) => {
      const { app, authService } = buildApp();
      for (const headers of [
        { Origin: 'https://evil.example' },
        { Origin: 'null' },
        { 'Sec-Fetch-Site': 'cross-site' },
      ]) {
        const res = await request(app).post(path).set('Cookie', COOKIE).set(headers);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
        // Không xóa cookie: trang lạ không được phép làm người dùng bị đăng xuất.
        expect(res.headers).not.toHaveProperty('set-cookie');
      }
      expect(authService.refresh).not.toHaveBeenCalled();
      expect(authService.logout).not.toHaveBeenCalled();
    },
  );

  it('cho qua SPA, Vercel Preview, trang cùng host và client không phải trình duyệt', async () => {
    const { app } = buildApp();
    const refresh = (headers) => request(app).post('/api/v1/auth/refresh').set('Cookie', COOKIE).set(headers);
    expect((await refresh({ Origin: WEB })).status).toBe(200);
    expect((await refresh({ Origin: 'https://cinema-abc-team.vercel.app' })).status).toBe(200);
    expect((await refresh({ Origin: 'http://api.local:3000', Host: 'api.local:3000' })).status).toBe(200);
    expect((await refresh({})).status).toBe(200);
  });

  it('createAuthRouter từ chối khởi tạo khi thiếu lớp kiểm tra Origin', () => {
    expect(() => createAuthRouter({ authService: {} })).toThrow(/trustedOrigin/);
  });
});

describe('Rate limit và giới hạn body', () => {
  it('spam đăng nhập trả 429 kèm Retry-After, không gọi thêm service', async () => {
    const { app, authService } = buildApp();
    const login = () => request(app).post('/api/v1/auth/login').send(LOGIN);

    expect(await statuses(10, login)).toEqual(Array(10).fill(200));
    const blocked = await login();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('LOGIN_RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(authService.login).toHaveBeenCalledTimes(10);
  });

  it('đổi IP liên tục vẫn bị chặn theo email đăng nhập, email khác không bị ảnh hưởng', async () => {
    const { app } = buildApp({ trustProxy: 1, authRateLimits: { loginEmail: { max: 3 } } });
    const login = (i, email = LOGIN.email) =>
      request(app)
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', `203.0.113.${i}`)
        .send({ ...LOGIN, email });

    expect(await statuses(4, (i) => login(i, i % 2 ? 'AN@example.com' : LOGIN.email))).toEqual([200, 200, 200, 429]);
    expect((await login(9, 'binh@example.com')).status).toBe(200);
  });

  it.each([
    ['/api/v1/auth/register', 'register', 'REGISTER_RATE_LIMITED'],
    ['/api/v1/auth/verify-email', 'verifyEmail', 'VERIFY_EMAIL_RATE_LIMITED'],
    ['/api/v1/auth/refresh', 'refresh', 'REFRESH_RATE_LIMITED'],
  ])('%s có giới hạn riêng', async (path, name, code) => {
    const { app } = buildApp({ authRateLimits: { [name]: { max: 1 } } });
    await request(app).post(path).send({});
    const res = await request(app).post(path).send({});
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe(code);
  });

  it('giới hạn toàn cục áp dụng mọi route, trừ /health và webhook; SPA vẫn đọc được lỗi 429', async () => {
    const { app } = buildApp({
      rateLimitMax: 2,
      paymentWebhookService: { handlePaymentWebhook: async () => ({}) },
    });
    expect(await statuses(3, () => request(app).get('/khong-ton-tai'))).toEqual([404, 404, 429]);
    expect(await statuses(3, () => request(app).get('/health'))).toEqual([200, 200, 200]);
    expect((await request(app).post('/api/v1/webhooks/payment').send({})).status).toBe(200);

    const blocked = await request(app).get('/khong-ton-tai').set('Origin', WEB);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.headers['access-control-allow-origin']).toBe(WEB);
    expect(blocked.headers['access-control-expose-headers']).toMatch(/Retry-After/);
  });

  it('body lớn hơn 100kb trả 413', async () => {
    const { app, authService } = buildApp();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ ...LOGIN, padding: 'x'.repeat(101 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(authService.login).not.toHaveBeenCalled();
  });
});

describe('BoundedMemoryStore', () => {
  function buildStore(maxBuckets) {
    const clock = { ms: 0 };
    const store = new BoundedMemoryStore({ maxBuckets, now: () => clock.ms });
    store.init({ windowMs: 1000 });
    return { store, clock };
  }

  it('đếm trong cửa sổ, hết cửa sổ thì đếm lại từ đầu', () => {
    const { store, clock } = buildStore(10);
    expect(store.increment('a').totalHits).toBe(1);
    clock.ms = 999;
    expect(store.increment('a')).toEqual({ totalHits: 2, resetTime: new Date(1000) });
    clock.ms = 1000;
    expect(store.increment('a')).toEqual({ totalHits: 1, resetTime: new Date(2000) });
  });

  it('không vượt trần maxBuckets: loại bucket cũ nhất, giữ các bucket mới', () => {
    const { store } = buildStore(2);
    for (const key of ['a', 'b', 'b', 'c']) store.increment(key);
    expect([...store.buckets.keys()]).toEqual(['b', 'c']);
    expect(store.increment('b').totalHits).toBe(3);
  });

  it('dọn bucket hết hạn mà không quét các bucket còn hiệu lực', () => {
    const { store, clock } = buildStore(5000);
    store.increment('old');
    clock.ms = 500;
    for (let i = 0; i < 3000; i += 1) store.increment(`k${i}`);
    clock.ms = 1000;
    let visited = 0;
    const original = store.buckets[Symbol.iterator].bind(store.buckets);
    store.buckets[Symbol.iterator] = function* iterate() {
      for (const entry of original()) {
        visited += 1;
        yield entry;
      }
    };
    store.increment('k0');
    expect(store.buckets.has('old')).toBe(false);
    expect(visited).toBe(2);
  });

  it('từ chối maxBuckets không hợp lệ', () => {
    expect(() => new BoundedMemoryStore({ maxBuckets: 0 })).toThrow(TypeError);
  });
});
