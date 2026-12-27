import { randomUUID } from 'node:crypto';
import { getLogger } from '@cinema/observability';
import { HttpError } from '../../http/errors.js';
import { DEFAULT_BCRYPT_ROUNDS, generateToken, hashPassword, hashToken, verifyPassword } from './crypto.js';
import { toUserDto } from './user.dto.js';

/** Hạn dùng của liên kết xác thực email. */
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

/** Hạn của mỗi refresh token: 7 ngày, tính lại sau mỗi lần xoay vòng. */
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Cột trả về từ bảng `users` (không bao giờ đọc `password_hash` ra tầng HTTP). */
const USER_COLUMNS = ['id', 'email', 'full_name', 'phone', 'role', 'cinema_id', 'email_verified_at', 'created_at'];

const PG_UNIQUE_VIOLATION = '23505';

/** Không gian khóa advisory của họ refresh token (khóa 2 số: không gian, hashtext(family_id)). */
const REFRESH_FAMILY_LOCK_SPACE = 14;

const emailTaken = () => new HttpError(409, 'EMAIL_ALREADY_EXISTS', 'Email này đã được đăng ký');
const invalidVerification = () =>
  new HttpError(400, 'EMAIL_VERIFICATION_INVALID', 'Liên kết xác thực không hợp lệ, đã dùng hoặc đã hết hạn');
// Sai email hay sai mật khẩu đều trả cùng một lỗi để không lộ email nào đã đăng ký.
const invalidCredentials = () => new HttpError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
const emailNotVerified = () => new HttpError(403, 'EMAIL_NOT_VERIFIED', 'Vui lòng xác thực email trước khi đăng nhập');
const invalidRefreshToken = () =>
  new HttpError(401, 'REFRESH_TOKEN_INVALID', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn, vui lòng đăng nhập lại');
const refreshTokenReused = () =>
  new HttpError(
    401,
    'REFRESH_TOKEN_REUSED',
    'Phiên đăng nhập đã bị thu hồi do phát hiện bất thường, vui lòng đăng nhập lại',
  );
const googleNotConfigured = () =>
  new HttpError(503, 'GOOGLE_AUTH_NOT_CONFIGURED', 'Đăng nhập Google hiện chưa được kích hoạt');
const googleRoleForbidden = () =>
  new HttpError(403, 'GOOGLE_LOGIN_ROLE_FORBIDDEN', 'Đăng nhập Google chỉ áp dụng cho tài khoản khách hàng');
const googleAccountConflict = () =>
  new HttpError(409, 'GOOGLE_ACCOUNT_CONFLICT', 'Email này đã liên kết với một tài khoản Google khác');

function resolveGoogleFullName(name, email) {
  const normalized = (name ?? '').replace(/\s+/g, ' ').trim();
  if (normalized.length >= 2) return normalized.slice(0, 100);
  const localPart =
    email
      .split('@')[0]
      ?.replace(/[._-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() ?? '';
  if (localPart.length >= 2) return localPart.slice(0, 100);
  return 'Khách hàng';
}

/**
 * Nghiệp vụ Đăng ký, Xác thực email, Đăng nhập, Làm mới phiên và Đăng xuất.
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {{ sendEmailVerification: Function }} deps.notificationClient
 * @param {string} deps.webAppUrl Origin của SPA, dùng dựng liên kết `/verify-email?token=...`
 * @param {ReturnType<import('./tokens.js').createAccessTokenService>} [deps.accessTokens] Bắt buộc cho đăng nhập
 * @param {{ verifyAuthorizationCode: (code: string) => Promise<{ sub: string, email: string, fullName: string }> }} [deps.googleOAuthVerifier]
 * @param {number} [deps.bcryptRounds]
 * @param {number} [deps.refreshTokenTtlMs]
 * @param {import('pino').Logger} [deps.logger] Logger dự phòng khi gọi ngoài request
 * @param {() => Date} [deps.now] Đồng hồ (thay thế trong test)
 */
export function createAuthService({
  db,
  notificationClient,
  webAppUrl,
  accessTokens,
  googleOAuthVerifier,
  bcryptRounds = DEFAULT_BCRYPT_ROUNDS,
  refreshTokenTtlMs = REFRESH_TOKEN_TTL_MS,
  logger,
  now = () => new Date(),
}) {
  // Băm giả để email không tồn tại vẫn tốn thời gian bcrypt như email có thật (chống dò email qua thời gian phản hồi).
  // Khởi tạo sẵn ngay khi tạo service để request đăng nhập đầu tiên không tốn gấp đôi thời gian;
  // nếu băm lỗi thì bỏ promise đã cache để lần sau băm lại.
  let dummyPasswordHash;
  const getDummyPasswordHash = () =>
    (dummyPasswordHash ??= hashPassword(generateToken(), bcryptRounds).catch((err) => {
      dummyPasswordHash = undefined;
      throw err;
    }));
  getDummyPasswordHash().catch((err) => getLogger(logger)?.warn({ err }, 'Không khởi tạo được hash mật khẩu giả'));

  /** Lưu bản băm của một refresh token mới trong họ `familyId`; trả token gốc để gửi qua cookie. */
  async function insertRefreshToken(trx, userId, familyId, issuedAt) {
    const token = generateToken();
    const expiresAt = new Date(issuedAt.getTime() + refreshTokenTtlMs);
    const [row] = await trx('refresh_tokens')
      .insert({ user_id: userId, token_hash: hashToken(token), family_id: familyId, expires_at: expiresAt })
      .returning(['id']);
    return { id: row.id, token, expiresAt };
  }

  /**
   * Khóa cả họ của token (advisory lock theo transaction) để `refresh` và `logout` trên cùng họ chạy lần lượt,
   * kể cả khi chúng dùng hai token khác nhau trong họ (ví dụ đăng xuất bằng token cũ trong lúc token mới đang được làm mới).
   * Khóa họ trước rồi mới khóa dòng token, cùng một thứ tự ở mọi nơi nên không gây deadlock.
   * Trả `{ familyId, userId }`, hoặc `undefined` nếu token không tồn tại.
   */
  async function lockFamilyOf(trx, tokenHash) {
    // `family_id` không bao giờ đổi nên đọc không khóa là đủ.
    const found = await trx('refresh_tokens').where({ token_hash: tokenHash }).first('family_id', 'user_id');
    if (!found) return undefined;
    await trx.raw('SELECT pg_advisory_xact_lock(?, hashtext(?))', [REFRESH_FAMILY_LOCK_SPACE, found.family_id]);
    return { familyId: found.family_id, userId: found.user_id };
  }

  /** Thu hồi mọi token còn hiệu lực trong cùng họ (một phiên đăng nhập). */
  function revokeFamily(trx, familyId, at) {
    return trx('refresh_tokens').where({ family_id: familyId }).whereNull('revoked_at').update({ revoked_at: at });
  }

  /** Kết quả trả về cho tầng HTTP sau khi đăng nhập hoặc làm mới phiên. */
  async function buildSession(user, refresh) {
    return {
      user: toUserDto(user),
      accessToken: await accessTokens.sign(user),
      expiresIn: accessTokens.ttlSeconds,
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt,
    };
  }

  /** Tạo mã xác thực email mới cho người dùng (chỉ lưu bản băm); trả mã gốc để gửi qua email. */
  async function insertEmailVerification(trx, userId) {
    const token = generateToken();
    await trx('email_verifications').insert({
      user_id: userId,
      token_hash: hashToken(token),
      expires_at: new Date(now().getTime() + EMAIL_VERIFICATION_TTL_MS),
    });
    return token;
  }

  async function sendVerificationEmail(user, token) {
    const verifyUrl = new URL('/verify-email', webAppUrl);
    verifyUrl.searchParams.set('token', token);
    try {
      await notificationClient.sendEmailVerification({
        to: user.email,
        fullName: user.full_name,
        verifyUrl: verifyUrl.href,
      });
    } catch (err) {
      // Tài khoản đã tạo xong; lỗi gửi mail không được làm hỏng đăng ký, người dùng gửi lại qua `resendVerification`.
      getLogger(logger)?.warn({ err, userId: user.id }, 'Không gửi được email xác thực');
    }
  }

  return {
    /** Tạo tài khoản `customer` chưa xác thực email và gửi liên kết xác thực. */
    async register({ email, password, fullName, phone }) {
      const existing = await db('users').where({ email }).first('id');
      if (existing) throw emailTaken();

      const passwordHash = await hashPassword(password, bcryptRounds);

      let user;
      let token;
      try {
        user = await db.transaction(async (trx) => {
          const [created] = await trx('users')
            .insert({ email, password_hash: passwordHash, full_name: fullName, phone: phone ?? null })
            .returning(USER_COLUMNS);
          token = await insertEmailVerification(trx, created.id);
          return created;
        });
      } catch (err) {
        // Hai request đăng ký cùng email chạy song song: request sau vấp UNIQUE của CSDL.
        if (err.code === PG_UNIQUE_VIOLATION && err.constraint === 'uq_users_email') throw emailTaken();
        throw err;
      }

      await sendVerificationEmail(user, token);
      return toUserDto(user);
    },

    /**
     * Gửi lại liên kết xác thực cho tài khoản chưa xác thực. Email không tồn tại hoặc đã xác thực thì bỏ qua lặng lẽ.
     * Không chờ gửi mail xong để thời gian phản hồi không tiết lộ email nào đã đăng ký. Liên kết cũ vẫn dùng được
     * tới khi hết hạn, phòng khi thư trước chỉ đến chậm; xác thực thành công sẽ vô hiệu hóa mọi mã còn lại.
     */
    async resendVerification(email) {
      const user = await db('users').where({ email }).whereNull('email_verified_at').first(USER_COLUMNS);
      if (!user) return;
      const token = await insertEmailVerification(db, user.id);
      void sendVerificationEmail(user, token);
    },

    /** Đánh dấu email đã xác thực; mã chỉ dùng được một lần và trong thời hạn. */
    async verifyEmail(token) {
      return db.transaction(async (trx) => {
        const verification = await trx('email_verifications')
          .where({ token_hash: hashToken(token) })
          .forUpdate()
          .first('id', 'user_id', 'expires_at', 'used_at');
        const current = now();
        if (!verification || verification.used_at || verification.expires_at <= current) {
          throw invalidVerification();
        }

        // Vô hiệu hóa mọi mã còn lại của người dùng này.
        await trx('email_verifications')
          .where({ user_id: verification.user_id })
          .whereNull('used_at')
          .update({ used_at: current });
        const [user] = await trx('users')
          .where({ id: verification.user_id })
          .update({ email_verified_at: trx.raw('COALESCE(email_verified_at, ?)', [current]), updated_at: current })
          .returning(USER_COLUMNS);
        return toUserDto(user);
      });
    },

    /**
     * Đăng nhập bằng email và mật khẩu. Mỗi lần đăng nhập mở một họ token mới (`family_id`).
     * Chỉ báo "chưa xác thực email" khi mật khẩu đã đúng, nên không ai dò được trạng thái tài khoản.
     */
    async login({ email, password }) {
      const user = await db('users')
        .where({ email })
        .first([...USER_COLUMNS, 'password_hash']);
      const passwordMatches = await verifyPassword(password, user?.password_hash ?? (await getDummyPasswordHash()));
      if (!user || !passwordMatches) throw invalidCredentials();
      if (!user.email_verified_at) throw emailNotVerified();

      const refresh = await insertRefreshToken(db, user.id, randomUUID(), now());
      return buildSession(user, refresh);
    },

    /**
     * Đăng nhập hoặc đăng ký khách hàng qua Google OAuth 2.0.
     * - Chặn mọi tài khoản nội bộ (`admin`, `manager`, `staff`).
     * - Khi liên kết email đã tồn tại, giữ nguyên `password_hash` hiện có.
     */
    async loginWithGoogle({ code }) {
      if (!googleOAuthVerifier) throw googleNotConfigured();
      const profile = await googleOAuthVerifier.verifyAuthorizationCode(code);
      const email = profile.email.trim().toLowerCase();
      const sub = profile.sub.trim();
      const current = now();

      const resolveAndIssue = () =>
        db.transaction(async (trx) => {
          let user = await trx('users')
            .where({ google_sub: sub })
            .forUpdate()
            .first([...USER_COLUMNS, 'google_sub']);

          if (user) {
            if (user.role !== 'customer') throw googleRoleForbidden();
          } else {
            const byEmail = await trx('users')
              .where({ email })
              .forUpdate()
              .first([...USER_COLUMNS, 'google_sub']);

            if (byEmail) {
              if (byEmail.role !== 'customer') throw googleRoleForbidden();
              if (byEmail.google_sub && byEmail.google_sub !== sub) throw googleAccountConflict();

              // Tài khoản đã xác thực email: chỉ liên kết `google_sub`, giữ nguyên `password_hash` và họ tên.
              // Tài khoản chưa xác thực email: xóa `password_hash` chưa được chứng minh chủ sở hữu,
              // vô hiệu hóa mọi mã `email_verifications` cũ, lấy tên từ Google và đánh dấu đã xác thực
              // (chống pre-hijacking: kẻ xấu đăng ký trước bằng email khách rồi đợi khách bấm link/Google).
              const updates = byEmail.email_verified_at
                ? { google_sub: sub, updated_at: current }
                : {
                    google_sub: sub,
                    password_hash: null,
                    phone: null,
                    email_verified_at: current,
                    full_name: resolveGoogleFullName(profile.fullName, email),
                    updated_at: current,
                  };

              const [linked] = await trx('users').where({ id: byEmail.id }).update(updates).returning(USER_COLUMNS);

              if (!byEmail.email_verified_at) {
                await trx('email_verifications')
                  .where({ user_id: byEmail.id })
                  .whereNull('used_at')
                  .update({ used_at: current });
              }
              user = linked;
            } else {
              const [created] = await trx('users')
                .insert({
                  email,
                  password_hash: null,
                  google_sub: sub,
                  full_name: resolveGoogleFullName(profile.fullName, email),
                  role: 'customer',
                  email_verified_at: current,
                })
                .returning(USER_COLUMNS);
              user = created;
            }
          }

          const refresh = await insertRefreshToken(trx, user.id, randomUUID(), current);
          return { user, refresh };
        });

      let outcome;
      try {
        outcome = await resolveAndIssue();
      } catch (err) {
        if (
          err.code === PG_UNIQUE_VIOLATION &&
          (err.constraint === 'uq_users_email' || err.constraint === 'uq_users_google_sub')
        ) {
          outcome = await resolveAndIssue();
        } else {
          throw err;
        }
      }

      return buildSession(outcome.user, outcome.refresh);
    },

    /**
     * Xoay vòng refresh token (BR-08): token cũ bị thu hồi và trỏ `replaced_by_id` tới token mới.
     * Token đã thu hồi mà bị gửi lại là dấu hiệu bị đánh cắp, nên thu hồi cả họ token,
     * kể cả token mới nhất mà người dùng thật đang giữ.
     */
    async refresh(rawToken) {
      const current = now();
      const tokenHash = hashToken(rawToken);
      const outcome = await db.transaction(async (trx) => {
        const family = await lockFamilyOf(trx, tokenHash);
        if (!family) return { error: 'invalid' };
        // Khóa người dùng trước dòng token, cùng thứ tự với `adminUsersService.update`: nếu Admin đang đổi quyền thì
        // chờ xong rồi đọc quyền mới và thấy token đã bị thu hồi.
        const user = await trx('users').where({ id: family.userId }).forKeyShare().first(USER_COLUMNS);
        if (!user) return { error: 'invalid' };
        // Đọc lại sau khi đã khóa họ: request chạy trước (refresh/logout) đã commit nên thấy trạng thái mới nhất.
        const token = await trx('refresh_tokens')
          .where({ token_hash: tokenHash })
          .forUpdate()
          .first('id', 'user_id', 'family_id', 'expires_at', 'revoked_at');
        if (!token) return { error: 'invalid' };
        if (token.revoked_at) {
          // Ghi nhận thu hồi rồi mới báo lỗi ngoài transaction, để lệnh UPDATE không bị rollback.
          await revokeFamily(trx, token.family_id, current);
          return { error: 'reused', userId: token.user_id, familyId: token.family_id };
        }
        if (token.expires_at <= current) return { error: 'invalid' };

        const refresh = await insertRefreshToken(trx, token.user_id, token.family_id, current);
        await trx('refresh_tokens').where({ id: token.id }).update({ revoked_at: current, replaced_by_id: refresh.id });
        return { user, refresh };
      });

      if (outcome.error === 'reused') {
        getLogger(logger)?.warn(
          { userId: outcome.userId, familyId: outcome.familyId },
          'Phát hiện refresh token bị dùng lại, đã thu hồi cả họ token',
        );
        throw refreshTokenReused();
      }
      if (outcome.error) throw invalidRefreshToken();
      return buildSession(outcome.user, outcome.refresh);
    },

    /**
     * Đăng xuất: thu hồi cả họ token của phiên hiện tại. Gọi lại nhiều lần vẫn an toàn.
     * Khóa cả họ như `refresh()`: nếu một request làm mới trong họ đang chạy (dù bằng token khác)
     * thì chờ nó commit, để lệnh thu hồi sau đó thấy cả token mới vừa được cấp và không bỏ sót.
     */
    async logout(rawToken) {
      const tokenHash = hashToken(rawToken);
      await db.transaction(async (trx) => {
        const family = await lockFamilyOf(trx, tokenHash);
        if (family) await revokeFamily(trx, family.familyId, now());
      });
    },

    /** Kiểm chứng Access Token (dùng cho middleware `authenticate`). */
    verifyAccessToken(token) {
      return accessTokens.verify(token);
    },

    /** Hồ sơ của người dùng đang đăng nhập; tài khoản đã bị xóa thì coi như phiên không còn hiệu lực. */
    async getCurrentUser(userId) {
      const user = await db('users').where({ id: userId }).first(USER_COLUMNS);
      if (!user) throw new HttpError(401, 'ACCESS_TOKEN_INVALID', 'Access token không hợp lệ');
      return toUserDto(user);
    },

    /** Cập nhật họ tên, số điện thoại của chính người dùng; trường không gửi lên thì giữ nguyên. */
    async updateProfile(userId, { fullName, phone }) {
      const changes = { updated_at: now() };
      if (fullName !== undefined) changes.full_name = fullName;
      if (phone !== undefined) changes.phone = phone;
      const [user] = await db('users').where({ id: userId }).update(changes).returning(USER_COLUMNS);
      if (!user) throw new HttpError(401, 'ACCESS_TOKEN_INVALID', 'Access token không hợp lệ');
      return toUserDto(user);
    },
  };
}
