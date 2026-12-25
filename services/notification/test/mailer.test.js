import nodemailer from 'nodemailer';
import { describe, expect, it, vi } from 'vitest';
import { createMailer } from '../src/mail/mailer.js';

describe('createMailer', () => {
  it('gửi qua transport với người gửi MAIL_FROM và trả messageId', async () => {
    // jsonTransport của Nodemailer: dựng thư đầy đủ nhưng không mở kết nối SMTP.
    const jsonTransport = nodemailer.createTransport({ jsonTransport: true });
    const sent = [];
    const transport = {
      async sendMail(mail) {
        const info = await jsonTransport.sendMail(mail);
        sent.push(JSON.parse(info.message));
        return info;
      },
    };
    const mailer = createMailer({ from: '"CinemaVN Ticket" <no-reply@cinemavn.demo>', transport });

    const result = await mailer.send({
      to: 'an@example.com',
      subject: 'Xác thực email',
      html: '<p>Xin chào Nguyễn An</p>',
      text: 'Xin chào Nguyễn An',
    });

    expect(result.messageId).toMatch(/^<.+@.+>$/);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      from: { address: 'no-reply@cinemavn.demo', name: 'CinemaVN Ticket' },
      to: [{ address: 'an@example.com', name: '' }],
      subject: 'Xác thực email',
      html: '<p>Xin chào Nguyễn An</p>',
      text: 'Xin chào Nguyễn An',
    });
  });

  it('ném lỗi khi transport từ chối thư', async () => {
    const transport = { sendMail: async () => Promise.reject(new Error('550 mailbox unavailable')) };
    const mailer = createMailer({ from: 'no-reply@cinemavn.demo', transport });

    await expect(mailer.send({ to: 'an@example.com', subject: 's', html: 'h', text: 't' })).rejects.toThrow('550');
  });

  it('dựng transport SMTP thật từ host/port khi không truyền transport', () => {
    const mailer = createMailer({ host: 'localhost', port: 1025, from: 'no-reply@cinemavn.demo' });

    expect(() => mailer.close()).not.toThrow();
  });

  it('đăng nhập SMTP Cloud khi có user/pass và bật TLS theo secure', () => {
    const spy = vi.spyOn(nodemailer, 'createTransport');
    try {
      createMailer({ host: 'smtp-relay.brevo.com', port: 2525, user: 'u', pass: 'p', from: 'a@b.vn' }).close();
      expect(spy.mock.calls[0][0]).toMatchObject({ port: 2525, secure: false, auth: { user: 'u', pass: 'p' } });

      createMailer({ host: 'smtp.gmail.com', port: 2465, secure: true, from: 'a@b.vn' }).close();
      expect(spy.mock.calls[1][0]).toMatchObject({ secure: true });
      expect(spy.mock.calls[1][0]).not.toHaveProperty('auth');
    } finally {
      spy.mockRestore();
    }
  });
});
