import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createMailer } from '../src/mail/mailer.js';
import { bookingBody, confirmationBody, decodeQr, internalClient, qrPayload, serviceAuth, ticket } from './helpers.js';

/**
 * Gửi thư thật qua SMTP của Mailpit rồi đọc lại bằng API HTTP của Mailpit.
 * CI cấp Mailpit qua `TEST_MAILPIT_URL` (+ `TEST_SMTP_HOST`, `TEST_SMTP_PORT`).
 * Local: `docker compose up -d mailpit` rồi đặt `TEST_MAILPIT_URL=http://localhost:8025`.
 */
const MAILPIT_URL = process.env.TEST_MAILPIT_URL;
const SMTP_HOST = process.env.TEST_SMTP_HOST ?? 'localhost';
const SMTP_PORT = Number(process.env.TEST_SMTP_PORT ?? 1025);

/** Mailpit nhận thư bất đồng bộ: hỏi lại vài lần tới khi thấy thư gửi cho `to`. */
async function findMessage(to) {
  const query = new URLSearchParams({ query: `to:"${to}"` });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/search?${query}`);
    const { messages } = await res.json();
    if (messages?.length) {
      const detail = await fetch(`${MAILPIT_URL}/api/v1/message/${messages[0].ID}`);
      return { count: messages.length, message: await detail.json() };
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Không thấy email gửi tới ${to} trong Mailpit`);
}

describe.skipIf(!MAILPIT_URL)('Gửi email qua Mailpit (SMTP thật)', () => {
  const mailer = createMailer({
    host: SMTP_HOST,
    port: SMTP_PORT,
    from: '"CinemaVN Ticket" <no-reply@cinemavn.demo>',
  });
  const app = createApp({ mailer, serviceAuth });

  afterAll(() => mailer.close());

  it('email xuất hiện trong Mailpit với tiêu đề, người gửi, nội dung tiếng Việt và họ tên đã escape', async () => {
    const to = `khach.${randomUUID()}@example.com`;
    const verifyUrl = 'http://localhost:5173/verify-email?token=mailpit-test';

    const res = await (
      await internalClient(app)
    )
      .post('/api/v1/notifications/email-verification')
      .send({ to, fullName: 'Nguyễn <b>Khách</b> Mới', verifyUrl });

    expect(res.status).toBe(202);
    const { count, message } = await findMessage(to);
    expect(count).toBe(1);
    expect(message.MessageID).toBe(res.body.data.messageId.replace(/^<|>$/g, ''));
    expect(message.Subject).toBe('Xác thực địa chỉ email tài khoản CinemaVN');
    expect(message.From).toMatchObject({ Name: 'CinemaVN Ticket', Address: 'no-reply@cinemavn.demo' });
    expect(message.HTML).toContain('Xin chào <strong>Nguyễn &lt;b&gt;Khách&lt;/b&gt; Mới</strong>');
    expect(message.HTML).toContain(`href="${verifyUrl}"`);
    expect(message.Text).toContain(verifyUrl);
  });

  it('email vé có ảnh QR inline trong Mailpit, quét ra đúng payload đã ký', async () => {
    const to = `ve.${randomUUID()}@example.com`;
    const api = await internalClient(app);

    const res = await api.post('/api/v1/notifications/booking-confirmation').send({ ...confirmationBody, to });

    expect(res.status).toBe(202);
    const { message } = await findMessage(to);
    expect(message.Subject).toBe('Vé điện tử CinemaVN - Mã đặt chỗ CVN-ABCD2345');
    expect(message.HTML).toContain('cid:ticket-qr');
    expect(message.Attachments).toHaveLength(0);
    expect(message.Inline).toHaveLength(1);
    expect(message.Inline[0]).toMatchObject({ ContentID: 'ticket-qr', ContentType: 'image/png' });
    const image = await fetch(`${MAILPIT_URL}/api/v1/message/${message.ID}/part/${message.Inline[0].PartID}`);
    expect(decodeQr(await image.arrayBuffer())).toBe(qrPayload);
  });

  it('email hủy vé xuất hiện trong Mailpit', async () => {
    const to = `huy.${randomUUID()}@example.com`;
    const api = await internalClient(app);

    const res = await api
      .post('/api/v1/notifications/booking-cancelled')
      .send({ ...bookingBody, to, refundAmountVnd: 279000, refunded: true, ticket });

    expect(res.status).toBe(202);
    const { message } = await findMessage(to);
    expect(message.Subject).toBe('Xác nhận hủy vé CinemaVN - Mã đặt chỗ CVN-ABCD2345');
    expect(message.Text).toContain('Ghế: A1, A2');
  });

  it('trả 502 khi không kết nối được máy chủ SMTP', async () => {
    // Cổng 9 (discard) không có SMTP: kết nối bị từ chối ngay.
    const deadMailer = createMailer({ host: '127.0.0.1', port: 9, from: 'no-reply@cinemavn.demo' });

    const res = await (
      await internalClient(createApp({ mailer: deadMailer, serviceAuth }))
    )
      .post('/api/v1/notifications/email-verification')
      .send({ to: 'an@example.com', fullName: 'Nguyễn An', verifyUrl: 'http://localhost:5173/verify-email?token=x' });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('MAIL_DELIVERY_FAILED');
  });
});
