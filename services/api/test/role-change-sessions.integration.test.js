import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDb } from '../src/db/knex.js';
import { createAdminUsersService } from '../src/modules/admin-users/admin-users.service.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';
import { hashPassword } from '../src/modules/auth/crypto.js';
import { createAccessTokenService } from '../src/modules/auth/tokens.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;
const PASSWORD = 'MatKhau123';

describe.skipIf(!DB_URL)('Thu hồi phiên khi Admin đổi quyền (Issue #39, PostgreSQL 17)', () => {
  let db;
  let adminUsers;
  let auth;
  let user;

  beforeAll(async () => {
    db = createDb(DB_URL);
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    adminUsers = createAdminUsersService({ db });
    auth = createAuthService({
      db,
      notificationClient: { sendEmailVerification: vi.fn() },
      webAppUrl: 'http://localhost:5173',
      accessTokens: createAccessTokenService({
        secret: 'test_only_access_secret_at_least_32_bytes_long',
        issuer: 'cinema-core-api',
        audience: 'cinema-web-client',
      }),
      bcryptRounds: 4,
    });
  });

  beforeEach(async () => {
    await db('users').del();
    [user] = await db('users')
      .insert({
        email: 'an@example.com',
        password_hash: await hashPassword(PASSWORD, 4),
        full_name: 'Nguyễn Văn An',
        email_verified_at: new Date(),
      })
      .returning(['id', 'email']);
  });

  afterAll(async () => {
    await db?.destroy();
  });

  const login = () => auth.login({ email: user.email, password: PASSWORD });
  const activeTokens = async () => {
    const [{ count }] = await db('refresh_tokens').where({ user_id: user.id }).whereNull('revoked_at').count();
    return Number(count);
  };

  it('đổi role thu hồi mọi phiên của đúng người đó; đăng nhập lại nhận quyền mới', async () => {
    const [other] = await db('users')
      .insert({ email: 'binh@example.com', password_hash: 'x', full_name: 'Bình' })
      .returning('id');
    await db('refresh_tokens').insert({
      user_id: other.id,
      token_hash: 'f'.repeat(64),
      family_id: '99999999-9999-4999-8999-999999999999',
      expires_at: new Date(Date.now() + 60_000),
    });
    const first = await login();
    await login();
    expect(await activeTokens()).toBe(2);

    await adminUsers.update(user.id, { role: 'admin' });

    expect(await activeTokens()).toBe(0);
    await expect(auth.refresh(first.refreshToken)).rejects.toMatchObject({ status: 401 });
    expect((await login()).user.role).toBe('admin');
    const kept = await db('refresh_tokens').where({ user_id: other.id }).first('revoked_at');
    expect(kept.revoked_at).toBeNull();
  });

  it('đổi cinemaId cũng thu hồi phiên', async () => {
    const [cinema] = await db('cinemas')
      .insert({ name: 'Rạp thử', slug: 'rap-thu', address: '1 Lê Lợi', city: 'TP. Hồ Chí Minh' })
      .returning('id');
    await login();
    await adminUsers.update(user.id, { cinemaId: cinema.id });
    expect(await activeTokens()).toBe(0);
    await db('users').update({ cinema_id: null });
    await db('cinemas').where({ id: cinema.id }).del();
  });

  it('sửa họ tên hoặc gửi lại đúng role cũ thì giữ nguyên phiên', async () => {
    const session = await login();
    await adminUsers.update(user.id, { fullName: 'Tên Mới', role: 'customer' });
    await expect(auth.refresh(session.refreshToken)).resolves.toMatchObject({ user: { role: 'customer' } });
  });

  it('làm mới phiên song song với đổi role: không deadlock, không sót token còn hiệu lực', async () => {
    for (let round = 0; round < 15; round += 1) {
      const session = await login();
      const role = round % 2 ? 'customer' : 'admin';
      const [refreshed, updated] = await Promise.allSettled([
        auth.refresh(session.refreshToken),
        adminUsers.update(user.id, { role }),
      ]);
      expect(updated.status).toBe('fulfilled');
      if (refreshed.status === 'rejected') expect(refreshed.reason).toMatchObject({ status: 401 });
      expect(await activeTokens()).toBe(0);
    }
  });
});
