import { generateKeyPairSync } from 'node:crypto';
import { SignJWT, UnsecuredJWT, decodeJwt, decodeProtectedHeader } from 'jose';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  S2S_AUDIENCES,
  S2S_ISSUER,
  S2S_SCOPES,
  createServiceAuthenticator,
  createServiceCredentials,
  isValidApiKey,
  s2sEnvFields,
} from '../src/s2s.js';

const API_KEY = 'k'.repeat(32);
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const audience = S2S_AUDIENCES.PAYMENT;
const scope = S2S_SCOPES.PAYMENT_READ;
const T0 = 1_798_000_000;
const at = (seconds) => () => new Date((T0 + seconds) * 1000);

const credentials = createServiceCredentials({ apiKey: API_KEY, privateKey, now: at(0) });
const receiver = (now = at(0)) => createServiceAuthenticator({ apiKey: API_KEY, publicKey, audience, now });

/** Tự ký token với claims tùy ý để thử các trường hợp bất thường. */
const forge = async ({ key = privateKey, alg = 'EdDSA', iss = S2S_ISSUER, ...claims } = {}) => ({
  'x-api-key': API_KEY,
  authorization: `Bearer ${await new SignJWT({ iss, aud: audience, scope, iat: T0, exp: T0 + 60, ...claims })
    .setProtectedHeader({ alg })
    .sign(key)}`,
});

const expectRejected = (headers, code, { now, required = scope } = {}) =>
  expect(receiver(now).authenticate(headers, required)).rejects.toMatchObject({ name: 'ServiceAuthError', code });

describe('Service Token Ed25519', () => {
  it('ký EdDSA với đủ iss, aud, scope, jti và hạn đúng 60 giây; bên nhận chấp nhận', async () => {
    const headers = await credentials.headers({ audience, scope });
    const token = headers.authorization.replace('Bearer ', '');
    const claims = decodeJwt(token);

    expect(decodeProtectedHeader(token).alg).toBe('EdDSA');
    expect(claims).toMatchObject({ iss: 'cinema-api', aud: 'cinema-payment', scope: 'payment:read' });
    expect(claims.exp - claims.iat).toBe(60);
    expect(claims.jti).toBeTruthy();
    await expect(receiver().authenticate(headers, scope)).resolves.toMatchObject({ scope });
  });

  it('còn hiệu lực ở giây 59, bị từ chối ở giây 60', async () => {
    const headers = await credentials.headers({ audience, scope });
    await expect(receiver(at(59)).authenticate(headers, scope)).resolves.toBeTruthy();
    await expectRejected(headers, 'SERVICE_TOKEN_EXPIRED', { now: at(60) });
  });

  it('từ chối token cấp cho dịch vụ khác (sai aud)', async () => {
    const headers = await credentials.headers({ audience: S2S_AUDIENCES.NOTIFICATION, scope });
    await expectRejected(headers, 'SERVICE_TOKEN_INVALID');
  });

  it('từ chối token thiếu scope cần thiết, không khớp theo tiền tố', async () => {
    const headers = await credentials.headers({ audience, scope });
    await expectRejected(headers, 'SERVICE_TOKEN_SCOPE_INVALID', { required: S2S_SCOPES.PAYMENT_REFUND });
    await expectRejected(await forge({ scope: 'payment:readonly' }), 'SERVICE_TOKEN_SCOPE_INVALID');
  });

  it('từ chối token sai issuer hoặc ký bằng khóa khác', async () => {
    await expectRejected(await forge({ iss: 'ke-tan-cong' }), 'SERVICE_TOKEN_INVALID');
    const other = generateKeyPairSync('ed25519').privateKey;
    await expectRejected(await forge({ key: other }), 'SERVICE_TOKEN_INVALID');
  });

  it('từ chối alg none và đổi thuật toán sang HS256 ký bằng khóa công khai', async () => {
    const unsigned = new UnsecuredJWT({ iss: S2S_ISSUER, aud: audience, scope, iat: T0, exp: T0 + 60 }).encode();
    await expectRejected({ 'x-api-key': API_KEY, authorization: `Bearer ${unsigned}` }, 'SERVICE_TOKEN_INVALID');

    const publicBytes = publicKey.export({ type: 'spki', format: 'der' });
    await expectRejected(await forge({ alg: 'HS256', key: publicBytes }), 'SERVICE_TOKEN_INVALID');
  });

  it('từ chối token sống quá 60 giây, phát hành ở tương lai hoặc thiếu exp', async () => {
    await expectRejected(await forge({ exp: T0 + 3600 }), 'SERVICE_TOKEN_INVALID');
    await expectRejected(await forge({ iat: T0 + 30, exp: T0 + 90 }), 'SERVICE_TOKEN_INVALID');
    await expectRejected(await forge({ exp: undefined }), 'SERVICE_TOKEN_INVALID');
  });

  it('chấp nhận đồng hồ bên gọi nhanh hơn vài giây', async () => {
    await expect(receiver().authenticate(await forge({ iat: T0 + 3, exp: T0 + 63 }), scope)).resolves.toBeTruthy();
  });

  it('từ chối khi thiếu token dù API key đúng', async () => {
    await expectRejected({ 'x-api-key': API_KEY }, 'SERVICE_TOKEN_MISSING');
    await expectRejected({ 'x-api-key': API_KEY, authorization: 'Basic abc' }, 'SERVICE_TOKEN_MISSING');
  });
});

describe('API key', () => {
  it('từ chối API key sai hoặc thiếu dù token hợp lệ', async () => {
    const headers = await credentials.headers({ audience, scope });
    await expectRejected({ ...headers, 'x-api-key': 'x'.repeat(32) }, 'API_KEY_INVALID');
    await expectRejected({ authorization: headers.authorization }, 'API_KEY_INVALID');
  });

  it('isValidApiKey so sánh được chuỗi khác độ dài và không bao giờ chấp nhận khóa rỗng', () => {
    expect(isValidApiKey(API_KEY, API_KEY)).toBe(true);
    expect(isValidApiKey('ngan', API_KEY)).toBe(false);
    expect(isValidApiKey(`${API_KEY}x`, API_KEY)).toBe(false);
    expect(isValidApiKey('', '')).toBe(false);
    expect(isValidApiKey(undefined, API_KEY)).toBe(false);
  });
});

describe('s2sEnvFields', () => {
  const base64 = (key, type) => key.export({ type, format: 'der' }).toString('base64');

  it('nhận cặp khóa Ed25519 dạng base64 và trả KeyObject dùng được', () => {
    expect(s2sEnvFields.privateKey().parse(base64(privateKey, 'pkcs8')).type).toBe('private');
    expect(s2sEnvFields.publicKey().parse(base64(publicKey, 'spki')).type).toBe('public');
  });

  it('từ chối chuỗi rác, khóa sai loại và API key ngắn; thông báo không lộ giá trị', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const schema = z.object({ key: s2sEnvFields.privateKey() });
    for (const value of ['khong-phai-khoa', base64(publicKey, 'spki'), base64(rsa.privateKey, 'pkcs8')]) {
      const result = schema.safeParse({ key: value });
      expect(result.success).toBe(false);
      expect(result.error.issues[0].message).toBe('Phải là khóa riêng Ed25519 (PKCS#8 DER, base64)');
    }
    expect(s2sEnvFields.publicKey().safeParse(base64(rsa.publicKey, 'spki')).success).toBe(false);
    expect(s2sEnvFields.apiKey().safeParse('x'.repeat(31)).success).toBe(false);
  });
});
