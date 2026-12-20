import { decodeJwt, decodeProtectedHeader, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { ACCESS_TOKEN_TTL_SECONDS, createAccessTokenService } from '../src/modules/auth/tokens.js';

const SECRET = 'test_only_access_secret_at_least_32_bytes_long';
const OPTIONS = { secret: SECRET, issuer: 'cinema-core-api', audience: 'cinema-web-client' };
const USER = { id: '6f1c2a4e-1d2b-4c3d-9e8f-001122334455', role: 'manager', cinema_id: null };

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Đồng hồ điều khiển được để kiểm chứng hạn token mà không cần chờ thật. */
function buildTokens(overrides = {}) {
  const clock = { now: new Date('2026-12-21T08:00:00Z') };
  const tokens = createAccessTokenService({ ...OPTIONS, now: () => clock.now, ...overrides });
  return { tokens, clock };
}

const expectRejected = (promise, code) => expect(promise).rejects.toMatchObject({ status: 401, code });

describe('Access Token (jose, HS256)', () => {
  it('ký token HS256 hạn 15 phút với iss, aud, sub, jti và quyền, không chứa dữ liệu cá nhân', async () => {
    const { tokens } = buildTokens();
    const token = await tokens.sign({ ...USER, email: 'an@example.com', password_hash: 'x' });

    expect(decodeProtectedHeader(token)).toEqual({ alg: 'HS256', typ: 'JWT' });
    const payload = decodeJwt(token);
    expect(payload).toMatchObject({
      sub: USER.id,
      iss: 'cinema-core-api',
      aud: 'cinema-web-client',
      role: 'manager',
      cinemaId: null,
    });
    expect(payload.exp - payload.iat).toBe(ACCESS_TOKEN_TTL_SECONDS);
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(payload.jti).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(payload)).not.toMatch(/email|password/);
  });

  it('kiểm chứng token hợp lệ và trả { userId, role, cinemaId }', async () => {
    const { tokens } = buildTokens();
    const token = await tokens.sign(USER);

    await expect(tokens.verify(token)).resolves.toEqual({ userId: USER.id, role: 'manager', cinemaId: null });
  });

  it('401 ACCESS_TOKEN_EXPIRED khi quá 15 phút', async () => {
    const { tokens, clock } = buildTokens();
    const token = await tokens.sign(USER);

    clock.now = new Date(clock.now.getTime() + (ACCESS_TOKEN_TTL_SECONDS - 1) * 1000);
    await expect(tokens.verify(token)).resolves.toMatchObject({ userId: USER.id });

    clock.now = new Date(clock.now.getTime() + 1000);
    await expectRejected(tokens.verify(token), 'ACCESS_TOKEN_EXPIRED');
  });

  it('401 với token alg: none (không có chữ ký)', async () => {
    const { tokens, clock } = buildTokens();
    const iat = Math.floor(clock.now.getTime() / 1000);
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({
      sub: USER.id,
      role: 'admin',
      iss: OPTIONS.issuer,
      aud: OPTIONS.audience,
      iat,
      exp: iat + 900,
    })}.`;

    await expectRejected(tokens.verify(unsigned), 'ACCESS_TOKEN_INVALID');
  });

  it('401 khi đổi thuật toán ngoài whitelist (HS512 dù cùng khóa)', async () => {
    const { tokens } = buildTokens();
    const token = await new SignJWT({ role: 'admin' })
      .setProtectedHeader({ alg: 'HS512' })
      .setSubject(USER.id)
      .setIssuer(OPTIONS.issuer)
      .setAudience(OPTIONS.audience)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode(SECRET));

    await expectRejected(tokens.verify(token), 'ACCESS_TOKEN_INVALID');
  });

  it('401 khi chữ ký sai khóa hoặc payload bị sửa', async () => {
    const { tokens } = buildTokens();
    const { tokens: otherKey } = buildTokens({ secret: 'another_secret_that_is_also_32_bytes_long!!' });
    await expectRejected(tokens.verify(await otherKey.sign(USER)), 'ACCESS_TOKEN_INVALID');

    const [header, , signature] = (await tokens.sign(USER)).split('.');
    const forged = `${header}.${base64url({ ...decodeJwt(await tokens.sign(USER)), role: 'admin' })}.${signature}`;
    await expectRejected(tokens.verify(forged), 'ACCESS_TOKEN_INVALID');
  });

  it('401 khi sai iss hoặc aud', async () => {
    const { tokens } = buildTokens();
    const { tokens: wrongIssuer } = buildTokens({ issuer: 'payment-service' });
    const { tokens: wrongAudience } = buildTokens({ audience: 'notification-service' });

    await expectRejected(tokens.verify(await wrongIssuer.sign(USER)), 'ACCESS_TOKEN_INVALID');
    await expectRejected(tokens.verify(await wrongAudience.sign(USER)), 'ACCESS_TOKEN_INVALID');
  });

  it('401 với chuỗi không phải JWT', async () => {
    const { tokens } = buildTokens();

    await expectRejected(tokens.verify('khong-phai-jwt'), 'ACCESS_TOKEN_INVALID');
  });

  it('từ chối khởi tạo khi khóa ký ngắn hơn 32 byte', () => {
    expect(() => createAccessTokenService({ ...OPTIONS, secret: 'qua-ngan' })).toThrow(/32 byte/);
  });
});
