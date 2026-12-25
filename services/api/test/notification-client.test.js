import { describe, expect, it, vi } from 'vitest';
import { EMAIL_VERIFICATION_PATH, createNotificationClient } from '../src/clients/notification-client.js';

describe('createNotificationClient', () => {
  const credentials = { headers: vi.fn(async () => ({ 'x-api-key': 'k', authorization: 'Bearer t' })) };
  const payload = {
    to: 'an@example.com',
    fullName: 'Nguyễn An',
    verifyUrl: 'http://localhost:5173/verify-email?token=t',
  };

  it('POST JSON tới endpoint gửi email xác thực của Notification Service', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    const client = createNotificationClient({ baseUrl: 'http://notification:3002', credentials, fetch });

    await client.sendEmailVerification(payload);

    const [url, init] = fetch.mock.lastCall;
    expect(String(url)).toBe(`http://notification:3002${EMAIL_VERIFICATION_PATH}`);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'content-type': 'application/json', 'x-api-key': 'k', authorization: 'Bearer t' });
    expect(credentials.headers).toHaveBeenCalledWith({ audience: 'cinema-notification', scope: 'notification:send' });
    expect(JSON.parse(init.body)).toEqual(payload);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('ném lỗi khi Notification Service trả mã khác 2xx', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    const client = createNotificationClient({ baseUrl: 'http://notification:3002', credentials, fetch });

    await expect(client.sendEmailVerification(payload)).rejects.toThrow('HTTP 503');
  });
});
