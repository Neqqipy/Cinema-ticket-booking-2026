import { DEFAULT_BCRYPT_ROUNDS, hashPassword } from '../../modules/auth/crypto.js';

/** Mật khẩu chung của mọi tài khoản demo (ghi trong README gốc). Chỉ dùng cho môi trường demo. */
export const DEMO_PASSWORD = 'CinemaVN@2026';

/**
 * 5 tài khoản demo đã xác thực email, đủ 4 vai trò có tài khoản (khách vãng lai không cần tài khoản).
 * `cinema_id` của manager/staff sẽ được gắn với cụm rạp Nguyễn Văn Cừ khi có seed `cinemas` (issue #6).
 */
export const DEMO_USERS = [
  { email: 'admin@cinemavn.demo', full_name: 'Quản trị viên CinemaVN', role: 'admin', phone: '0901000001' },
  { email: 'manager.nvc@cinemavn.demo', full_name: 'Trần Minh Quản', role: 'manager', phone: '0901000002' },
  { email: 'staff.nvc@cinemavn.demo', full_name: 'Lê Thu Soát', role: 'staff', phone: '0901000003' },
  { email: 'customer01@cinemavn.demo', full_name: 'Nguyễn Văn An', role: 'customer', phone: '0901000004' },
  { email: 'customer02@cinemavn.demo', full_name: 'Phạm Thị Bình', role: 'customer', phone: '0901000005' },
];

/**
 * Idempotent: chạy lại mỗi lần container khởi động (DB_SEED_ON_START) không tạo trùng
 * và không ghi đè tài khoản đã có. Chỉ băm mật khẩu cho tài khoản còn thiếu để không tốn
 * CPU bcrypt mỗi lần khởi động; `onConflict` vẫn giữ an toàn khi hai tiến trình seed chạy cùng lúc.
 *
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const existing = new Set(
    await knex('users')
      .whereIn(
        'email',
        DEMO_USERS.map((user) => user.email),
      )
      .pluck('email'),
  );
  const missing = DEMO_USERS.filter((user) => !existing.has(user.email));
  if (missing.length === 0) return;

  const rounds = Number(process.env.BCRYPT_ROUNDS) || DEFAULT_BCRYPT_ROUNDS;
  const verifiedAt = new Date();
  const rows = await Promise.all(
    missing.map(async (user) => ({
      ...user,
      password_hash: await hashPassword(DEMO_PASSWORD, rounds),
      email_verified_at: verifiedAt,
    })),
  );
  await knex('users').insert(rows).onConflict('email').ignore();
}
