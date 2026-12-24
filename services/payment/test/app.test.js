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

  it('ẩn /openapi.json khi tắt exposeOpenApi (production)', async () => {
    expect((await request(app).get('/openapi.json')).status).toBe(200);
    expect((await request(createApp({ exposeOpenApi: false })).get('/openapi.json')).status).toBe(404);
  });
});
