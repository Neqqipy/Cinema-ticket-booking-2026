import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('createApp (notification)', () => {
  const app = createApp();

  it('GET /health trả 200 kèm trạng thái và tên dịch vụ', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ status: 'ok', service: 'notification' });
  });

  it('không lộ header x-powered-by', async () => {
    const res = await request(app).get('/health');

    expect(res.headers).not.toHaveProperty('x-powered-by');
  });

  it('trả 404 cho đường dẫn không tồn tại', async () => {
    const res = await request(app).get('/khong-ton-tai');

    expect(res.status).toBe(404);
    expect(res.headers).not.toHaveProperty('x-powered-by');
  });
});
