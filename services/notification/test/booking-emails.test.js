import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { ticketRows } from '../src/templates/booking-details.js';
import { formatShowtime } from '../src/templates/format.js';
import { bookingBody, confirmationBody, decodeQr, internalClient, qrPayload, serviceAuth, ticket } from './helpers.js';

const BASE = '/api/v1/notifications';
const XSS = '<img src=x onerror="alert(1)">';

/** Gửi một request qua app với mailer giả và trả về cả phản hồi lẫn thư đã dựng. */
async function post(path, body, send = vi.fn(async () => ({ messageId: '<m-1@cinemavn.demo>' }))) {
  const api = await internalClient(createApp({ mailer: { send }, serviceAuth }));
  const res = await api.post(`${BASE}${path}`).send(body);
  return { res, send, mail: send.mock.lastCall?.[0] };
}

/** `Intl` chèn khoảng trắng không ngắt giữa số và ký hiệu tiền. */
const normalize = (text) => text.replace(/\u00a0/g, ' ');

describe('formatShowtime', () => {
  it('hiển thị theo giờ Việt Nam, kể cả khi sang ngày mới so với UTC', () => {
    expect(formatShowtime('2026-12-26T12:30:00.000Z')).toBe('19:30, Thứ Bảy, 26/12/2026');
    expect(formatShowtime('2026-12-31T17:05:00Z')).toBe('00:05, Thứ Sáu, 01/01/2027');
  });
});

describe('ticketRows', () => {
  it('không lỗi và bỏ dòng Combo khi ticket thiếu concessions', () => {
    const { concessions: _concessions, ...withoutConcessions } = ticket;
    const labels = ticketRows(withoutConcessions).map(([label]) => label);
    expect(labels).toEqual(['Phim', 'Rạp', 'Phòng chiếu', 'Giờ chiếu', 'Ghế']);
  });
});

describe('POST /booking-confirmation', () => {
  it('gửi vé đủ thông tin, ảnh QR đính kèm inline quét ra đúng payload đã ký', async () => {
    const { res, mail } = await post('/booking-confirmation', confirmationBody);

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ data: { messageId: '<m-1@cinemavn.demo>' } });
    expect(mail.to).toBe('khach@example.com');
    expect(mail.subject).toBe('Vé điện tử CinemaVN - Mã đặt chỗ CVN-ABCD2345');
    for (const content of [mail.html, mail.text].map(normalize)) {
      for (const expected of [
        'Nguyễn Văn An',
        'CVN-ABCD2345',
        'Mai',
        'CinemaVN Nguyễn Văn Cừ - 227 Nguyễn Văn Cừ, Quận 5',
        'Phòng 1',
        '19:30, Thứ Bảy, 26/12/2026',
        'A1, A2',
        '2 x Combo Solo',
        '279.000 ₫',
      ]) {
        expect(content).toContain(expected);
      }
    }
    expect(mail.html).toContain('src="cid:ticket-qr"');
    expect(mail.html).not.toContain('data:image');
    expect(mail.attachments).toHaveLength(1);
    expect(mail.attachments[0]).toMatchObject({
      cid: 'ticket-qr',
      contentType: 'image/png',
      contentDisposition: 'inline',
    });
    expect(decodeQr(mail.attachments[0].content)).toBe(qrPayload);
  });

  it('vẫn gửi mã đặt chỗ, tổng tiền và QR khi bên gọi không truyền chi tiết vé', async () => {
    const { res, mail } = await post('/booking-confirmation', { ...confirmationBody, ticket: undefined });

    expect(res.status).toBe(202);
    expect(normalize(mail.text)).toContain('Tổng tiền: 279.000 ₫');
    expect(mail.text).not.toMatch(/Phim|undefined/);
    expect(mail.attachments).toHaveLength(1);
  });

  it('escape mọi chuỗi tự do chống XSS', async () => {
    const { mail } = await post('/booking-confirmation', {
      ...confirmationBody,
      customerName: XSS,
      ticket: {
        ...ticket,
        movieTitle: XSS,
        cinemaName: XSS,
        cinemaAddress: XSS,
        auditoriumName: XSS,
        concessions: [{ name: XSS, quantity: 1 }],
      },
    });

    expect(mail.html).not.toContain('<img src=x');
    expect(mail.html.match(/&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/g)).toHaveLength(6);
  });

  it('trả 422 và không gửi khi QR chưa ký hoặc của đơn khác', async () => {
    for (const payload of ['CVN-ABCD2345', `CVN-KHAC2345.${'a'.repeat(64)}`]) {
      const { res, send } = await post('/booking-confirmation', { ...confirmationBody, qrPayload: payload });
      expect(res.status).toBe(422);
      expect(res.body.error.details.map((d) => d.field)).toEqual(['qrPayload']);
      expect(send).not.toHaveBeenCalled();
    }
  });

  it('vé lớn nhất hợp lệ vẫn nằm trong giới hạn body 16 KB', async () => {
    const { res } = await post('/booking-confirmation', {
      ...confirmationBody,
      ticket: {
        ...ticket,
        movieTitle: 'ế'.repeat(200),
        cinemaAddress: 'ế'.repeat(500),
        seats: Array.from({ length: 20 }, (_, i) => `AB${i + 1}`),
        concessions: Array.from({ length: 20 }, () => ({ name: 'ế'.repeat(150), quantity: 20 })),
      },
    });

    expect(res.status).toBe(202);
  });

  it('trả 502 khi máy chủ mail lỗi', async () => {
    const { res } = await post(
      '/booking-confirmation',
      confirmationBody,
      vi.fn(async () => Promise.reject(new Error('ECONNREFUSED'))),
    );

    expect([res.status, res.body.error.code]).toEqual([502, 'MAIL_DELIVERY_FAILED']);
  });
});

describe('POST /booking-cancelled', () => {
  const body = { ...bookingBody, refundAmountVnd: 279000, refunded: true, ticket };

  it('xác nhận hủy kèm thông tin vé và số tiền hoàn, không đính kèm QR', async () => {
    const { res, mail } = await post('/booking-cancelled', body);

    expect(res.status).toBe(202);
    expect(mail.subject).toBe('Xác nhận hủy vé CinemaVN - Mã đặt chỗ CVN-ABCD2345');
    expect(normalize(mail.html)).toContain('279.000 ₫');
    expect(mail.text).toContain('Ghế: A1, A2');
    expect(mail.text).toContain('đã được hoàn');
    expect(mail.attachments).toBeUndefined();
  });

  it('không báo đã hoàn khi còn chờ xử lý hoặc không có tiền để hoàn', async () => {
    const pending = await post('/booking-cancelled', { ...body, refunded: false });
    const free = await post('/booking-cancelled', { ...body, refundAmountVnd: 0, refunded: false });

    expect(pending.mail.text).toContain('đang được xử lý');
    expect(free.mail.text).toContain('không có khoản tiền nào cần hoàn lại');
    expect(`${pending.mail.text}${free.mail.text}`).not.toContain('đã được hoàn');
  });
});

describe('POST /booking-refunded', () => {
  const body = { ...bookingBody, amountVnd: 95000, reason: 'LATE_PAYMENT_BOOKING_EXPIRED', refunded: true };

  it('giải thích lý do bằng tiếng Việt, không lộ mã nội bộ, kể cả mã chưa biết', async () => {
    const cases = [
      ['LATE_PAYMENT_BOOKING_EXPIRED', 'thời gian giữ ghế đã hết'],
      ['LATE_PAYMENT_BOOKING_CANCELLED', 'đơn đặt vé đã bị hủy'],
      ['MA_LY_DO_MOI', 'không còn hiệu lực'],
    ];
    for (const [reason, expected] of cases) {
      const { res, mail } = await post('/booking-refunded', { ...body, reason });
      expect(res.status).toBe(202);
      expect(normalize(mail.text)).toContain('Số tiền hoàn: 95.000 ₫');
      expect(mail.text).toContain(expected);
      expect(mail.html + mail.text).not.toContain(reason);
    }
  });

  it('không báo đã hoàn khi gọi hoàn tiền thất bại', async () => {
    const { mail } = await post('/booking-refunded', { ...body, refunded: false });

    expect(mail.text).toContain('đang được xử lý');
    expect(mail.text).not.toContain('đã được hoàn');
  });
});

describe('xác thực liên dịch vụ', () => {
  it.each(['/booking-confirmation', '/booking-cancelled', '/booking-refunded'])(
    '%s trả 401 khi sai scope',
    async (path) => {
      const send = vi.fn();
      const api = await internalClient(createApp({ mailer: { send }, serviceAuth }), { scope: 'payment:read' });

      const res = await api.post(`${BASE}${path}`).send(confirmationBody);

      expect([res.status, res.body.error.code]).toEqual([401, 'SERVICE_TOKEN_SCOPE_INVALID']);
      expect(send).not.toHaveBeenCalled();
    },
  );
});
