import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/http/errors.js';

/** Kiểm thử tầng HTTP (validate, mã lỗi, định dạng lỗi) với service giả, không cần CSDL. */
function buildApp(overrides = {}) {
  const authService = {
    register: vi.fn(async (input) => ({ id: 'u-1', email: input.email, role: 'customer' })),
    verifyEmail: vi.fn(async () => ({ id: 'u-1', emailVerified: true })),
    ...overrides,
  };
  return { app: createApp({ authService }), authService };
}

const validBody = { email: 'An@Example.com', password: 'MatKhau123', fullName: 'Nguyễn An' };

describe('Auth routes (tầng HTTP)', () => {
  it('chuyển body đã chuẩn hóa cho service, bỏ trường lạ', async () => {
    const { app, authService } = buildApp();

    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...validBody, role: 'admin', passwordHash: 'x' });

    expect(res.status).toBe(201);
    expect(authService.register).toHaveBeenCalledWith({
      email: 'an@example.com',
      password: 'MatKhau123',
      fullName: 'Nguyễn An',
    });
  });

  it('422 kèm lỗi từng trường và requestId, không gọi service', async () => {
    const { app, authService } = buildApp();

    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('x-request-id', 'trace-422')
      .send({ email: 'sai', password: '12345678', fullName: 'A', phone: '123' });

    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', requestId: 'trace-422' });
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['email', 'password', 'fullName', 'phone']));
    expect(authService.register).not.toHaveBeenCalled();
  });

  it('422 khi body rỗng hoặc không phải JSON object', async () => {
    const { app } = buildApp();

    const res = await request(app).post('/api/v1/auth/register').send([]);

    expect(res.status).toBe(422);
  });

  it('400 INVALID_JSON khi body sai cú pháp JSON', async () => {
    const { app } = buildApp();

    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('content-type', 'application/json')
      .send('{"email":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('trả đúng mã lỗi nghiệp vụ do service ném ra', async () => {
    const { app } = buildApp({
      register: vi.fn().mockRejectedValue(new HttpError(409, 'EMAIL_ALREADY_EXISTS', 'Email này đã được đăng ký')),
    });

    const res = await request(app).post('/api/v1/auth/register').send(validBody);

    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'EMAIL_ALREADY_EXISTS', message: 'Email này đã được đăng ký' });
  });

  it('500 không lộ thông báo lỗi thô hay stack trace', async () => {
    const { app } = buildApp({
      register: vi.fn().mockRejectedValue(new Error('duplicate key value violates unique constraint "uq_users_email"')),
    });

    const res = await request(app).post('/api/v1/auth/register').send(validBody);

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/duplicate|constraint|at\s/);
  });

  it('verify-email chuyển token đã trim cho service', async () => {
    const { app, authService } = buildApp();

    const res = await request(app).post('/api/v1/auth/verify-email').send({ token: '  abc  ' });

    expect(res.status).toBe(200);
    expect(authService.verifyEmail).toHaveBeenCalledWith('abc');
  });
});
