import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ErrorResponseSchema, PaginationQuerySchema, z } from '@cinema/shared-schemas';
import { createApp } from '../src/app.js';
import { Errors } from '../src/errors/app-error.js';
import { errorHandler, notFoundHandler } from '../src/middlewares/error-handler.js';
import { validate } from '../src/middlewares/validate.js';

function createTestErrorApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100b' }));

  app.post(
    '/validate-test',
    validate({
      query: PaginationQuerySchema,
      body: z.object({
        email: z.email('Email không hợp lệ'),
        seats: z.number().int().min(1, 'Phải chọn ít nhất 1 ghế'),
      }),
    }),
    (req, res) => {
      res.json({ ok: true, validated: req.validated });
    },
  );

  app.get('/req-id-test', (req, _res, next) => {
    req.id = 'pino-req-999';
    next(Errors.forbidden('Không có quyền truy cập rạp khác'));
  });

  app.get('/req-id-number-test', (req, _res, next) => {
    req.id = 42;
    next(Errors.conflict('Ghế đã được giữ bởi phiên khác'));
  });

  app.get('/sql-error', (_req, _res, next) => {
    const pgErr = new Error('duplicate key value violates unique constraint "users_email_key"');
    pgErr.code = '23505';
    pgErr.detail = 'Key (email)=(secret@example.com) already exists.';
    pgErr.table = 'users';
    next(pgErr);
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe('Error handling & validate middleware (api)', () => {
  const mainApp = createApp();
  const testApp = createTestErrorApp();

  it('trả 404 JSON chuẩn hóa với details=[] và requestId fallback khi không có header', async () => {
    const res = await request(mainApp).get('/khong-ton-tai');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    const parsed = ErrorResponseSchema.parse(res.body);
    expect(parsed.error.code).toBe('NOT_FOUND');
    expect(parsed.error.details).toEqual([]);
    expect(parsed.error.requestId.length).toBeGreaterThan(0);
  });

  it('giữ nguyên x-request-id từ header và ưu tiên req.id (tương thích Task #3)', async () => {
    const fromHeader = await request(mainApp).get('/khong-ton-tai').set('x-request-id', 'trace-abc-123');
    expect(fromHeader.status).toBe(404);
    expect(fromHeader.body.error.requestId).toBe('trace-abc-123');

    const fromReqId = await request(testApp).get('/req-id-test').set('x-request-id', 'header-ignored');
    expect(fromReqId.status).toBe(403);
    expect(fromReqId.body.error.code).toBe('FORBIDDEN');
    expect(fromReqId.body.error.requestId).toBe('pino-req-999');

    const fromNumericReqId = await request(testApp).get('/req-id-number-test');
    expect(fromNumericReqId.status).toBe(409);
    const parsed = ErrorResponseSchema.parse(fromNumericReqId.body);
    expect(parsed.error.code).toBe('CONFLICT');
    expect(parsed.error.requestId).toBe('42');
  });

  it('trả 400 BAD_REQUEST khi JSON body sai cú pháp', async () => {
    const res = await request(testApp)
      .post('/validate-test')
      .set('content-type', 'application/json')
      .send('{"email": invalid-json}');

    expect(res.status).toBe(400);
    const parsed = ErrorResponseSchema.parse(res.body);
    expect(parsed.error.code).toBe('BAD_REQUEST');
    expect(parsed.error.details).toEqual([]);
  });

  it('trả 413 PAYLOAD_TOO_LARGE khi body vượt giới hạn', async () => {
    const res = await request(testApp)
      .post('/validate-test')
      .send({ email: 'a@b.com', seats: 1, padding: 'x'.repeat(200) });

    expect(res.status).toBe(413);
    const parsed = ErrorResponseSchema.parse(res.body);
    expect(parsed.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('validate(schema) trả 422 VALIDATION_ERROR kèm details { path, message } khi sai và cho qua khi hợp lệ', async () => {
    const invalid = await request(testApp).post('/validate-test?pageSize=500').send({ email: 'sai', seats: 0 });

    expect(invalid.status).toBe(422);
    const parsed = ErrorResponseSchema.parse(invalid.body);
    expect(parsed.error.code).toBe('VALIDATION_ERROR');
    expect(parsed.error.details.length).toBeGreaterThanOrEqual(3);
    expect(parsed.error.details.map((d) => d.path)).toEqual(
      expect.arrayContaining(['query.pageSize', 'body.email', 'body.seats']),
    );

    const valid = await request(testApp)
      .post('/validate-test?page=2&pageSize=10')
      .send({ email: 'khach@example.com', seats: 2 });

    expect(valid.status).toBe(200);
    expect(valid.body.validated).toEqual({
      query: { page: 2, pageSize: 10 },
      body: { email: 'khach@example.com', seats: 2 },
    });
  });

  it('trả 500 INTERNAL_SERVER_ERROR và không lộ stack trace hay thông báo lỗi PostgreSQL thô', async () => {
    const res = await request(testApp).get('/sql-error');

    expect(res.status).toBe(500);
    const parsed = ErrorResponseSchema.parse(res.body);
    expect(parsed.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(parsed.error.details).toEqual([]);

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('duplicate key');
    expect(serialized).not.toContain('users_email_key');
    expect(serialized).not.toContain('23505');
    expect(serialized).not.toContain('secret@example.com');
    expect(serialized).not.toContain('at ');
  });
});
