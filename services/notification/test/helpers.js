import { generateKeyPairSync } from 'node:crypto';
import {
  S2S_AUDIENCES,
  S2S_SCOPES,
  createServiceAuthenticator,
  createServiceCredentials,
} from '@cinema/shared-schemas/s2s';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import request from 'supertest';

const apiKey = 'test-internal-api-key-at-least-32-bytes';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');

export const credentials = createServiceCredentials({ apiKey, privateKey });
export const serviceAuth = createServiceAuthenticator({ apiKey, publicKey, audience: S2S_AUDIENCES.NOTIFICATION });

/** Client đóng vai Core API: mọi request kèm sẵn API key và Service Token hợp lệ. */
export async function internalClient(
  app,
  { audience = S2S_AUDIENCES.NOTIFICATION, scope = S2S_SCOPES.NOTIFICATION_SEND } = {},
) {
  return request.agent(app).set(await credentials.headers({ audience, scope }));
}

export const bookingBody = {
  to: 'khach@example.com',
  customerName: 'Nguyễn Văn An',
  bookingCode: 'CVN-ABCD2345',
};

export const ticket = {
  movieTitle: 'Mai',
  cinemaName: 'CinemaVN Nguyễn Văn Cừ',
  cinemaAddress: '227 Nguyễn Văn Cừ, Quận 5',
  auditoriumName: 'Phòng 1',
  // 19:30 ngày 26/12 giờ Việt Nam
  startsAt: '2026-12-26T12:30:00.000Z',
  seats: ['A1', 'A2'],
  concessions: [{ name: 'Combo Solo', quantity: 2 }],
};

/** Payload dạng JSON giống hệt `signQrTicket` của Core API khi ký kèm suất chiếu. */
export const qrPayload = JSON.stringify({
  bookingCode: bookingBody.bookingCode,
  showtimeId: '55555555-5555-4555-8555-555555555501',
  sig: 'a1b2c3d4'.repeat(8),
});

export const confirmationBody = { ...bookingBody, totalAmountVnd: 279000, qrPayload, ticket };

/** Đọc ngược nội dung mã QR từ ảnh PNG, như máy quét của nhân viên rạp. */
export function decodeQr(png) {
  const { data, width, height } = PNG.sync.read(Buffer.from(png));
  return jsQR(new Uint8ClampedArray(data), width, height)?.data;
}
