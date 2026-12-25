import { generateKeyPairSync } from 'node:crypto';
import { S2S_AUDIENCES, createServiceAuthenticator, createServiceCredentials } from '@cinema/shared-schemas/s2s';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp as createNotificationApp } from '../../notification/src/app.js';
import { createApp as createPaymentApp } from '../../payment/src/app.js';
import { createCheckoutTokens } from '../../payment/src/modules/payments/checkout-token.js';
import { createNotificationClient } from '../src/clients/notification-client.js';
import { createPaymentClient } from '../src/clients/payment-client.js';

/**
 * Hợp đồng S2S (#26): client thật của Core API gọi qua HTTP tới app thật của Payment và Notification
 * (chỉ thay CSDL và SMTP), để hai đầu không lệch nhau về header, `aud`, `scope`.
 */
const ID = '11111111-1111-4111-8111-111111111111';
const apiKey = 'k'.repeat(32);
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const authFor = (audience) => createServiceAuthenticator({ apiKey, publicKey, audience });
const email = { to: 'an@example.com', fullName: 'Nguyễn An', verifyUrl: 'http://localhost:5173/verify-email?token=t' };

const dto = (overrides) => ({
  id: ID,
  bookingCode: 'CVN-1',
  amountVnd: 1000,
  status: 'pending',
  checkoutUrl: `/checkout/${ID}`,
  ...overrides,
});
const paymentService = {
  createSession: vi.fn(async (input) => dto(input)),
  getById: vi.fn(async () => dto()),
  refund: vi.fn(async () => dto({ status: 'refunded' })),
};
const mailer = { send: vi.fn(async () => ({ messageId: '<m@demo>' })) };

const servers = [];
const listen = (app) =>
  new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`));
    servers.push(server);
  });

let paymentUrl;
let notificationUrl;
beforeAll(async () => {
  paymentUrl = await listen(
    createPaymentApp({
      paymentService,
      serviceAuth: authFor(S2S_AUDIENCES.PAYMENT),
      checkoutTokens: createCheckoutTokens({ secret: 'c'.repeat(32) }),
    }),
  );
  notificationUrl = await listen(createNotificationApp({ mailer, serviceAuth: authFor(S2S_AUDIENCES.NOTIFICATION) }));
});
afterAll(() => Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve)))));

describe('Core API gọi dịch vụ nội bộ', () => {
  const credentials = createServiceCredentials({ apiKey, privateKey });

  it('api -> payment: tạo phiên, xem và hoàn tiền với đúng scope', async () => {
    const client = createPaymentClient({ baseUrl: paymentUrl, credentials });

    const session = await client.createSession({ bookingCode: 'CVN-1', amountVnd: 1000 });
    expect(session.checkoutUrl).toMatch(new RegExp(`^/checkout/${ID}\\?token=`));
    expect((await fetch(new URL(session.checkoutUrl, paymentUrl))).status).toBe(200);

    await expect(client.getPayment(ID)).resolves.toMatchObject({ id: ID, status: 'pending' });
    await expect(client.refund(ID, { reason: 'Khách hủy vé' })).resolves.toMatchObject({ status: 'refunded' });
    await expect(client.refund(ID)).resolves.toMatchObject({ status: 'refunded' });
    expect(paymentService.refund).toHaveBeenNthCalledWith(1, ID, { reason: 'Khách hủy vé' });
  });

  it('api -> payment: lỗi nghiệp vụ giữ nguyên status và code', async () => {
    const client = createPaymentClient({ baseUrl: paymentUrl, credentials });
    await expect(client.createSession({ bookingCode: 'x', amountVnd: 1 })).rejects.toMatchObject({
      name: 'PaymentServiceError',
      status: 422,
      code: 'VALIDATION_ERROR',
    });
  });

  it('api -> notification: gửi được email xác thực', async () => {
    await createNotificationClient({ baseUrl: notificationUrl, credentials }).sendEmailVerification(email);
    expect(mailer.send).toHaveBeenCalledOnce();
  });

  it.each([
    ['sai API key', { apiKey: 'x'.repeat(32), privateKey }],
    ['khóa ký lạ', { apiKey, privateKey: generateKeyPairSync('ed25519').privateKey }],
    ['token quá 60 giây', { apiKey, privateKey, now: () => new Date(Date.now() - 61_000) }],
  ])('bị cả hai dịch vụ từ chối 401 khi %s', async (_name, options) => {
    const bad = createServiceCredentials(options);
    mailer.send.mockClear();

    await expect(createPaymentClient({ baseUrl: paymentUrl, credentials: bad }).getPayment(ID)).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      createNotificationClient({ baseUrl: notificationUrl, credentials: bad }).sendEmailVerification(email),
    ).rejects.toThrow('HTTP 401');
    expect(mailer.send).not.toHaveBeenCalled();
  });
});
