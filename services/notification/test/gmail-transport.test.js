import { describe, expect, it, vi } from 'vitest';
import { GMAIL_SEND_URL, GOOGLE_TOKEN_URL, createGmailTransport } from '../src/mail/gmail-transport.js';
import { createMailer } from '../src/mail/mailer.js';

const json = (status, body) => new Response(JSON.stringify(body), { status });
const mail = { to: 'an@example.com', subject: 'Xác thực email', html: '<p>Chào Nguyễn An</p>', text: 'Chào Nguyễn An' };

/** Google giả: mỗi lần xin token trả `token-1`, `token-2`...; `onSend` quyết định phản hồi gửi thư. */
function setup({ onToken, onSend = () => json(200, { id: 'gmail-1' }), ...options } = {}) {
  let tokens = 0;
  const calls = { token: [], send: [] };
  const fetchImpl = vi.fn(async (url, init) => {
    if (url === GOOGLE_TOKEN_URL) {
      calls.token.push(init);
      tokens += 1;
      return onToken ? onToken(init) : json(200, { access_token: `token-${tokens}`, expires_in: 3600 });
    }
    expect(url).toBe(GMAIL_SEND_URL);
    calls.send.push(init);
    return onSend(init, calls.send.length);
  });
  const transport = createGmailTransport({
    clientId: 'client-id',
    clientSecret: 'bi-mat-client',
    refreshToken: 'bi-mat-refresh',
    fetchImpl,
    ...options,
  });
  return { calls, mailer: createMailer({ from: 'CinemaVN Ticket <web@gmail.com>', transport }) };
}

describe('createGmailTransport', () => {
  it('đổi refresh token lấy access token rồi gửi thư MIME base64url', async () => {
    const { calls, mailer } = setup();

    const { messageId } = await mailer.send(mail);

    expect(Object.fromEntries(calls.token[0].body)).toEqual({
      client_id: 'client-id',
      client_secret: 'bi-mat-client',
      refresh_token: 'bi-mat-refresh',
      grant_type: 'refresh_token',
    });
    expect(calls.send[0].headers.authorization).toBe('Bearer token-1');
    const { raw } = JSON.parse(calls.send[0].body);
    expect(raw).toMatch(/^[\w-]+$/);
    const mime = Buffer.from(raw, 'base64url').toString('utf8');
    expect(mime).toContain('From: CinemaVN Ticket <web@gmail.com>\r\n');
    expect(mime).toContain('To: an@example.com\r\n');
    expect(mime).toMatch(/Subject: =\?UTF-8\?/);
    expect(mime).toContain('multipart/alternative');
    expect(mime).toContain(`Message-ID: ${messageId}`);
  });

  it('dùng lại access token còn hạn, xin token mới khi sắp hết hạn', async () => {
    let time = 0;
    const { calls, mailer } = setup({ now: () => time });

    await mailer.send(mail);
    time = 3_539_000;
    await mailer.send(mail);
    expect(calls.token).toHaveLength(1);

    time = 3_541_000;
    await mailer.send(mail);
    expect(calls.token).toHaveLength(2);
    expect(calls.send[2].headers.authorization).toBe('Bearer token-2');
  });

  it('nhiều thư gửi cùng lúc chỉ xin token một lần', async () => {
    const { calls, mailer } = setup();

    await Promise.all([mailer.send(mail), mailer.send(mail), mailer.send(mail)]);

    expect(calls.token).toHaveLength(1);
    expect(calls.send).toHaveLength(3);
  });

  it('gặp 401 thì lấy token mới và thử lại đúng một lần', async () => {
    const ok = setup({ onSend: (_init, count) => (count === 1 ? json(401, {}) : json(200, { id: 'g' })) });
    await expect(ok.mailer.send(mail)).resolves.toHaveProperty('messageId');
    expect(ok.calls.send.map((c) => c.headers.authorization)).toEqual(['Bearer token-1', 'Bearer token-2']);

    const bad = setup({ onSend: () => json(401, { error: { status: 'UNAUTHENTICATED' } }) });
    await expect(bad.mailer.send(mail)).rejects.toMatchObject({ status: 401, reason: 'UNAUTHENTICATED' });
    expect(bad.calls.send).toHaveLength(2);
  });

  it('refresh token hỏng: báo invalid_grant, không gửi thư, không lộ khóa bí mật, lần sau xin lại', async () => {
    let broken = true;
    const { calls, mailer } = setup({
      onToken: () =>
        broken ? json(400, { error: 'invalid_grant' }) : json(200, { access_token: 'token-moi', expires_in: 3600 }),
    });

    const error = await mailer.send(mail).catch((err) => err);
    expect(error).toMatchObject({ name: 'GmailApiError', status: 400, reason: 'invalid_grant' });
    expect(`${error.stack}${JSON.stringify(error)}`).not.toContain('bi-mat');
    expect(calls.send).toHaveLength(0);

    broken = false;
    await expect(mailer.send(mail)).resolves.toHaveProperty('messageId');
  });

  it('không thử lại khi Gmail lỗi khác 401, kể cả body không phải JSON', async () => {
    const denied = setup({ onSend: () => json(403, { error: { status: 'PERMISSION_DENIED' } }) });
    await expect(denied.mailer.send(mail)).rejects.toMatchObject({ status: 403, reason: 'PERMISSION_DENIED' });
    expect(denied.calls.send).toHaveLength(1);

    const html = setup({ onSend: () => new Response('<html>', { status: 502 }) });
    await expect(html.mailer.send(mail)).rejects.toMatchObject({ status: 502, reason: 'không rõ' });
    expect(html.calls.send).toHaveLength(1);
  });

  it('hủy request khi Google không trả lời trong timeoutMs', async () => {
    const { mailer } = setup({
      timeoutMs: 20,
      onSend: (init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason));
        }),
    });

    await expect(mailer.send(mail)).rejects.toMatchObject({ name: 'TimeoutError' });
  });
});
