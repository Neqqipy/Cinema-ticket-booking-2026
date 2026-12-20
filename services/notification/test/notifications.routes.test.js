import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';

const PATH = '/api/v1/notifications/email-verification';

/** Kiểm thử tầng HTTP (validate, mã lỗi, định dạng lỗi) với mailer giả, không cần SMTP. */
function buildApp(send = vi.fn(async () => ({ messageId: '<m-1@cinemavn.demo>' }))) {
  const mailer = { send };
  return { app: createApp({ mailer }), mailer };
}

const validBody = {
  to: 'An@Example.com',
  fullName: '  Nguyễn An ',
  verifyUrl: 'http://localhost:5173/verify-email?token=abc',
};

describe('POST /api/v1/notifications/email-verification', () => {
  it('dựng email từ body đã chuẩn hóa, gửi qua mailer và trả 202 kèm messageId', async () => {
    const { app, mailer } = buildApp();

    const res = await request(app)
      .post(PATH)
      .set('x-request-id', 'trace-api-001')
      .send({ ...validBody, html: '<b>bị bỏ qua</b>' });

    expect(res.status).toBe(202);
    expect(res.headers['x-request-id']).toBe('trace-api-001');
    expect(res.body).toEqual({ data: { messageId: '<m-1@cinemavn.demo>' } });
    expect(mailer.send).toHaveBeenCalledOnce();
    const message = mailer.send.mock.lastCall[0];
    expect(message.to).toBe('an@example.com');
    expect(message.subject).toBe('Xác thực địa chỉ email tài khoản CinemaVN');
    expect(message.html).toContain('Xin chào <strong>Nguyễn An</strong>');
    expect(message.html).not.toContain('bị bỏ qua');
    expect(message.text).toContain(validBody.verifyUrl);
  });

  it('trả 422 VALIDATION_ERROR kèm lỗi từng trường và không gửi mail', async () => {
    const { app, mailer } = buildApp();

    const res = await request(app)
      .post(PATH)
      .send({ to: 'khong-phai-email', fullName: 'A', verifyUrl: 'javascript:alert(1)' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toEqual(['to', 'fullName', 'verifyUrl']);
    expect(res.body.error.requestId).toEqual(res.headers['x-request-id']);
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('trả 400 INVALID_JSON khi body sai cú pháp', async () => {
    const { app } = buildApp();

    const res = await request(app).post(PATH).set('content-type', 'application/json').send('{"to":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('trả 413 PAYLOAD_TOO_LARGE khi body vượt 16kb', async () => {
    const { app } = buildApp();

    const res = await request(app)
      .post(PATH)
      .send({ ...validBody, fullName: 'a'.repeat(20 * 1024) });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('trả 502 MAIL_DELIVERY_FAILED khi SMTP lỗi, không lộ lỗi thô cho bên gọi', async () => {
    const { app } = buildApp(vi.fn(async () => Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:1025'))));

    const res = await request(app).post(PATH).send(validBody);

    expect(res.status).toBe(502);
    expect(res.body.error).toMatchObject({
      code: 'MAIL_DELIVERY_FAILED',
      message: 'Không gửi được email, vui lòng thử lại sau',
    });
    expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
  });

  it('không gắn route gửi mail khi app dựng không có mailer', async () => {
    const res = await request(createApp()).post(PATH).send(validBody);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
