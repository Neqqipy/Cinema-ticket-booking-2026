import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('createApp (payment)', () => {
  const app = createApp();

  it('GET /health trả 200 kèm trạng thái và tên dịch vụ', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ status: 'ok', service: 'payment' });
  });

  it('không lộ header x-powered-by', async () => {
    const res = await request(app).get('/health');

    expect(res.headers).not.toHaveProperty('x-powered-by');
  });

  it('trả 404 JSON lỗi chuẩn cho đường dẫn không tồn tại', async () => {
    const res = await request(app).get('/khong-ton-tai');

    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: res.headers['x-request-id'] });
    expect(res.headers).not.toHaveProperty('x-powered-by');
  });

  it('trả x-request-id: sinh mới khi thiếu, dùng lại khi client gửi lên', async () => {
    const generated = await request(app).get('/health');
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

    const reused = await request(app).get('/health').set('x-request-id', 'trace-web-001');
    expect(reused.headers['x-request-id']).toBe('trace-web-001');
  });

  it('GET /health/db trả 200 khi CSDL phản hồi, 503 không lộ lỗi gốc khi mất kết nối, 404 khi không cấu hình', async () => {
    const healthy = await request(createApp({ checkDatabase: async () => {} })).get('/health/db');
    expect(healthy.status).toBe(200);
    expect(healthy.body).toEqual({ status: 'ok', service: 'payment' });

    const broken = createApp({
      checkDatabase: async () => {
        throw new Error('connect ECONNREFUSED 10.0.0.1:5432');
      },
    });
    const res = await request(broken).get('/health/db');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');

    expect((await request(app).get('/health/db')).status).toBe(404);
  });

  it('ẩn /openapi.json khi tắt exposeOpenApi (production)', async () => {
    expect((await request(app).get('/openapi.json')).status).toBe(200);
    expect((await request(createApp({ exposeOpenApi: false })).get('/openapi.json')).status).toBe(404);
  });
});
