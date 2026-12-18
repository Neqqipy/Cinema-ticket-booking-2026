import { getLogger } from '@cinema/observability';
import { HttpError } from '../../http/errors.js';
import { DEFAULT_BCRYPT_ROUNDS, generateToken, hashPassword, hashToken } from './crypto.js';
import { toUserDto } from './user.dto.js';

/** Hạn dùng của liên kết xác thực email. */
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

/** Cột trả về từ bảng `users` (không bao giờ đọc `password_hash` ra tầng HTTP). */
const USER_COLUMNS = ['id', 'email', 'full_name', 'phone', 'role', 'cinema_id', 'email_verified_at', 'created_at'];

const PG_UNIQUE_VIOLATION = '23505';

const emailTaken = () => new HttpError(409, 'EMAIL_ALREADY_EXISTS', 'Email này đã được đăng ký');
const invalidVerification = () =>
  new HttpError(400, 'EMAIL_VERIFICATION_INVALID', 'Liên kết xác thực không hợp lệ, đã dùng hoặc đã hết hạn');

/**
 * Nghiệp vụ Đăng ký và Xác thực email.
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {{ sendEmailVerification: Function }} deps.notificationClient
 * @param {string} deps.webAppUrl Origin của SPA, dùng dựng liên kết `/verify-email?token=...`
 * @param {number} [deps.bcryptRounds]
 * @param {import('pino').Logger} [deps.logger] Logger dự phòng khi gọi ngoài request
 * @param {() => Date} [deps.now] Đồng hồ (thay thế trong test)
 */
export function createAuthService({
  db,
  notificationClient,
  webAppUrl,
  bcryptRounds = DEFAULT_BCRYPT_ROUNDS,
  logger,
  now = () => new Date(),
}) {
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
      // Tài khoản đã tạo xong; lỗi gửi mail không được làm hỏng đăng ký (gửi lại mail ở task sau).
      getLogger(logger)?.warn({ err, userId: user.id }, 'Không gửi được email xác thực');
    }
  }

  return {
    /** Tạo tài khoản `customer` chưa xác thực email và gửi liên kết xác thực. */
    async register({ email, password, fullName, phone }) {
      const existing = await db('users').where({ email }).first('id');
      if (existing) throw emailTaken();

      const passwordHash = await hashPassword(password, bcryptRounds);
      const token = generateToken();

      let user;
      try {
        user = await db.transaction(async (trx) => {
          const [created] = await trx('users')
            .insert({ email, password_hash: passwordHash, full_name: fullName, phone: phone ?? null })
            .returning(USER_COLUMNS);
          await trx('email_verifications').insert({
            user_id: created.id,
            token_hash: hashToken(token),
            expires_at: new Date(now().getTime() + EMAIL_VERIFICATION_TTL_MS),
          });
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
  };
}
