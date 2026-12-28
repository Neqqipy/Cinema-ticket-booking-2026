import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ErrorResponseSchema, HealthResponseSchema } from '@cinema/shared-schemas';
import { createApp } from '../src/app.js';
import { AuthSessionResponseSchema } from '../src/modules/auth/auth.openapi.js';
import { generateOpenApiDocument } from '../src/openapi/document.js';

describe('OpenAPI 3.1 & Swagger UI (api)', () => {
  const app = createApp();

  it('sinh đặc tả OpenAPI 3.1.0 từ schema Zod với /health, ErrorResponse và bearerAuth', () => {
    const doc = generateOpenApiDocument();

    expect(doc.openapi).toBe('3.1.0');
    expect(doc.info.title).toBe('Cinema Ticket Booking — Core API');
    expect(doc.paths?.['/health']?.get?.operationId).toBe('getHealth');
    expect(doc.paths?.['/health']?.get?.security).toEqual([]);
    expect(doc.paths?.['/health']?.get?.responses).not.toHaveProperty('429');
    expect(doc.components?.schemas).toHaveProperty('HealthResponse');
    expect(doc.components?.schemas).toHaveProperty('ErrorResponse');
    expect(doc.components?.schemas).toHaveProperty('Showtime');
    expect(doc.components?.schemas).toHaveProperty('ShowtimeListResponse');
    expect(doc.paths?.['/api/v1/showtimes']?.get?.operationId).toBe('listShowtimes');
    expect(doc.paths?.['/api/v1/showtimes']?.get?.security).toEqual([]);
    expect(doc.paths?.['/api/v1/showtimes/{id}']?.get?.operationId).toBe('getShowtime');
    expect(doc.paths?.['/api/v1/showtimes/{id}']?.get?.security).toEqual([]);
    expect(doc.paths?.['/api/v1/showtimes']?.post?.operationId).toBe('createShowtime');
    expect(doc.paths?.['/api/v1/showtimes']?.post?.responses).toHaveProperty('401');
    expect(doc.paths?.['/api/v1/showtimes']?.post?.responses).toHaveProperty('403');
    expect(doc.paths?.['/api/v1/showtimes/{id}']?.patch?.operationId).toBe('updateShowtime');
    expect(doc.paths?.['/api/v1/showtimes/{id}']?.patch?.responses).toHaveProperty('401');
    expect(doc.paths?.['/api/v1/showtimes/{id}']?.patch?.responses).toHaveProperty('403');
    expect(doc.paths?.['/api/v1/showtimes/{id}']?.delete?.operationId).toBe('deleteShowtime');
    expect(doc.paths?.['/api/v1/showtimes/{id}']?.delete?.responses).toHaveProperty('401');
    expect(doc.paths?.['/api/v1/showtimes/{id}']?.delete?.responses).toHaveProperty('403');
    expect(doc.components?.schemas).toHaveProperty('TransitionShowtimeStatusRequest');
    expect(doc.components?.schemas).toHaveProperty('ShowtimeBooking');
    expect(doc.components?.schemas).toHaveProperty('ShowtimeBookingListResponse');
    expect(doc.paths?.['/api/v1/showtimes/{id}/status']?.patch?.operationId).toBe('transitionShowtimeStatus');
    expect(doc.paths?.['/api/v1/showtimes/{id}/status']?.patch?.responses).toHaveProperty('422');
    expect(doc.paths?.['/api/v1/showtimes/bookings']?.get?.operationId).toBe('listShowtimeBookings');
    expect(doc.paths?.['/api/v1/showtimes/bookings']?.get?.responses).toHaveProperty('401');
    expect(doc.paths?.['/api/v1/showtimes/{id}/bookings']?.get?.operationId).toBe('listBookingsByShowtime');
    expect(doc.paths?.['/api/v1/showtimes/{id}/bookings']?.get?.responses).toHaveProperty('404');
    expect(doc.paths?.['/api/v1/showtimes/{id}/seats']?.get?.operationId).toBe('getShowtimeSeats');
    expect(doc.paths?.['/api/v1/holds']?.post?.operationId).toBe('createSeatHold');
    expect(doc.paths?.['/api/v1/holds']?.post?.responses).toHaveProperty('409');
    expect(doc.paths?.['/api/v1/holds']?.post?.responses).toHaveProperty('429');
    expect(doc.paths?.['/api/v1/holds/{holdToken}']?.delete?.operationId).toBe('releaseSeatHold');
    expect(doc.paths?.['/api/v1/bookings']?.post?.operationId).toBe('createBooking');
    expect(doc.paths?.['/api/v1/bookings']?.post?.security).toEqual([{}, { bearerAuth: [] }]);
    expect(doc.paths?.['/api/v1/bookings']?.post?.responses).toHaveProperty('201');
    expect(doc.paths?.['/api/v1/bookings']?.post?.responses).toHaveProperty('409');
    expect(doc.paths?.['/api/v1/bookings']?.post?.responses).toHaveProperty('502');
    expect(doc.paths?.['/api/v1/bookings']?.post?.responses).toHaveProperty('503');
    expect(doc.paths?.['/api/v1/webhooks/payment']?.post?.operationId).toBe('receivePaymentWebhook');
    expect(doc.paths?.['/api/v1/webhooks/payment']?.post?.responses).toHaveProperty('401');
    expect(doc.components?.securitySchemes).toHaveProperty('bearerAuth');
    expect(doc.security).toEqual([{ bearerAuth: [] }]);
  });

  it('GET /api-docs không có dấu / cuối chuyển hướng sang /api-docs/', async () => {
    const res = await request(app).get('/api-docs');

    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/api-docs/');
  });

  it('GET /api-docs/ hiển thị Swagger UI HTML', async () => {
    const res = await request(app).get('/api-docs/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('swagger-ui');
    expect(res.text).toContain('Cinema Core API');
  });

  it('không mở endpoint raw JSON spec riêng (/api-docs.json trả 404 JSON chuẩn)', async () => {
    const res = await request(app).get('/api-docs.json');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  describe('Contract test: response runtime khớp với OpenAPI Zod schemas', () => {
    function buildAppWithMockAuth(overrides = {}) {
      return createApp({
        authService: {
          register: vi.fn(async () => ({ id: 'u-1' })),
          verifyEmail: vi.fn(async () => ({ id: 'u-1' })),
          ...overrides,
        },
      });
    }

    it('POST /api/v1/auth/login (200) khớp AuthSessionResponseSchema', async () => {
      const mockApp = buildAppWithMockAuth({
        login: vi.fn(async () => ({
          user: {
            id: '6f1c2a4e-1d2b-4c3d-9e8f-001122334455',
            email: 'an@example.com',
            fullName: 'Nguyễn An',
            phone: null,
            role: 'customer',
            cinemaId: null,
            emailVerified: true,
            emailVerifiedAt: new Date('2026-12-20T00:00:00Z'),
            createdAt: new Date('2026-12-19T00:00:00Z'),
            avatarUrl: null,
          },
          accessToken: 'header.payload.signature',
          expiresIn: 900,
          refreshToken: 'a'.repeat(43),
          refreshTokenExpiresAt: new Date('2026-12-28T00:00:00Z'),
        })),
      });

      const res = await request(mockApp).post('/api/v1/auth/login').send({ email: 'an@example.com', password: 'x' });

      expect(res.status).toBe(200);
      expect(() => AuthSessionResponseSchema.parse(res.body)).not.toThrow();
    });

    it('đặc tả có đủ 6 route nhóm Auth, /me yêu cầu bearerAuth', () => {
      const doc = generateOpenApiDocument();
      for (const path of ['register', 'verify-email', 'login', 'refresh', 'logout']) {
        expect(doc.paths?.[`/api/v1/auth/${path}`]?.post?.tags).toEqual(['Auth']);
      }
      expect(doc.paths?.['/api/v1/auth/me']?.get?.security).toBeUndefined();
      expect(doc.paths?.['/api/v1/auth/login']?.post?.security).toEqual([]);
    });

    it('GET /health (200) khớp HealthResponseSchema', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(HealthResponseSchema.parse(res.body)).toEqual({ status: 'ok', service: 'api' });
    });

    it('404 NOT_FOUND khớp ErrorResponseSchema (không có details, requestId khớp header)', async () => {
      const res = await request(app).get('/khong-ton-tai').set('x-request-id', 'trace-openapi-404');

      expect(res.status).toBe(404);
      const parsed = ErrorResponseSchema.parse(res.body);
      expect(parsed.error.code).toBe('NOT_FOUND');
      expect(parsed.error.details).toBeUndefined();
      expect(parsed.error.requestId).toBe('trace-openapi-404');
    });

    it('400 INVALID_JSON khớp ErrorResponseSchema khi body JSON sai cú pháp', async () => {
      const mockApp = buildAppWithMockAuth();
      const res = await request(mockApp)
        .post('/api/v1/auth/register')
        .set('content-type', 'application/json')
        .send('{"email":');

      expect(res.status).toBe(400);
      const parsed = ErrorResponseSchema.parse(res.body);
      expect(parsed.error.code).toBe('INVALID_JSON');
      expect(parsed.error.requestId).toBe(res.headers['x-request-id']);
    });

    it('422 VALIDATION_ERROR khớp ErrorResponseSchema kèm mảng details { field, message }', async () => {
      const mockApp = buildAppWithMockAuth();
      const res = await request(mockApp)
        .post('/api/v1/auth/register')
        .send({ email: 'sai-dinh-dang', password: '123', fullName: 'A' });

      expect(res.status).toBe(422);
      const parsed = ErrorResponseSchema.parse(res.body);
      expect(parsed.error.code).toBe('VALIDATION_ERROR');
      expect(parsed.error.details?.length).toBeGreaterThan(0);
      expect(parsed.error.requestId).toBe(res.headers['x-request-id']);
    });

    it('500 INTERNAL_ERROR khớp ErrorResponseSchema và không lộ stack trace hay lỗi SQL', async () => {
      const mockApp = buildAppWithMockAuth({
        register: vi
          .fn()
          .mockRejectedValue(new Error('duplicate key value violates unique constraint "uq_users_email"')),
      });
      const res = await request(mockApp)
        .post('/api/v1/auth/register')
        .send({ email: 'an@example.com', password: 'MatKhau123', fullName: 'Nguyễn An' });

      expect(res.status).toBe(500);
      const parsed = ErrorResponseSchema.parse(res.body);
      expect(parsed.error.code).toBe('INTERNAL_ERROR');
      expect(parsed.error.details).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toMatch(/duplicate|constraint|at\s/);
    });
  });
});
