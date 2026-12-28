import { z } from 'zod';

/** Vai trò tài khoản lưu trong cột `users.role` (khách vãng lai `guest` không có tài khoản). */
export const USER_ROLES = ['customer', 'staff', 'manager', 'admin'];

export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt chỉ dùng 72 byte đầu của mật khẩu, phần dư bị bỏ qua nên phải chặn từ đầu vào. */
export const PASSWORD_MAX_BYTES = 72;

const byteLength = (value) => new TextEncoder().encode(value).length;

/** Email đã cắt khoảng trắng và chuyển chữ thường để so trùng không phân biệt hoa thường. */
export const emailSchema = z
  .string({ error: 'Email là bắt buộc' })
  .trim()
  .toLowerCase()
  .max(254, 'Email tối đa 254 ký tự')
  .pipe(z.email('Email không hợp lệ'));

export const passwordSchema = z
  .string({ error: 'Mật khẩu là bắt buộc' })
  .min(PASSWORD_MIN_LENGTH, `Mật khẩu tối thiểu ${PASSWORD_MIN_LENGTH} ký tự`)
  .refine((value) => byteLength(value) <= PASSWORD_MAX_BYTES, `Mật khẩu tối đa ${PASSWORD_MAX_BYTES} byte`)
  .regex(/\p{L}/u, 'Mật khẩu phải có ít nhất 1 chữ cái')
  .regex(/\d/, 'Mật khẩu phải có ít nhất 1 chữ số');

export const fullNameSchema = z
  .string({ error: 'Họ tên là bắt buộc' })
  .trim()
  .min(2, 'Họ tên tối thiểu 2 ký tự')
  .max(100, 'Họ tên tối đa 100 ký tự');

/**
 * Mã quốc gia (`+84`, `0084`, hoặc `84` khi phần sau đủ một số điện thoại), có thể bị lặp hoặc theo sau bởi số 0.
 * Chỉ coi `84` thứ hai là lặp khi sau nó còn đủ một số điện thoại, vì 084 cũng là đầu số di động thật.
 */
const COUNTRY_CODE_PATTERN = /^(?:\+84|0084|84(?=\d{9,10}$))(?:\+?84(?=\d{9,10}$))?0?(\d+)$/;

/** Bỏ khoảng trắng, dấu chấm, gạch nối, ngoặc và đổi mã quốc gia về số 0 đầu: `+84 789 441 629` thành `0789441629`. */
export function normalizePhone(value) {
  const compact = value.replace(/[\s.()-]/g, '');
  const match = COUNTRY_CODE_PATTERN.exec(compact);
  return match ? `0${match[1]}` : compact;
}

/** Số điện thoại Việt Nam, nhận cả dạng có dấu cách hoặc `+84`; kết quả luôn là `0` theo sau 9–10 chữ số. */
export const phoneSchema = z
  .string({ error: 'Số điện thoại phải là chuỗi ký tự' })
  .overwrite(normalizePhone)
  .refine((value) => /^0\d{9,10}$/.test(value), 'Số điện thoại không hợp lệ');

/**
 * Body của `POST /api/v1/auth/register`. Trường lạ (ví dụ `role`) bị loại bỏ,
 * nên người dùng không thể tự cấp quyền khi đăng ký.
 */
export const registerBodySchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: fullNameSchema,
  // Ô tùy chọn để trống trên form (react-hook-form gửi "") được coi như không nhập.
  phone: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    phoneSchema.optional(),
  ),
});

/**
 * Body của `POST /api/v1/auth/login`. Mật khẩu chỉ kiểm tra có nhập và không vượt giới hạn byte
 * của bcrypt; không áp quy tắc độ mạnh ở đây để không tiết lộ chính sách mật khẩu khi đăng nhập sai.
 */
export const loginBodySchema = z.object({
  email: emailSchema,
  password: z
    .string({ error: 'Mật khẩu là bắt buộc' })
    .min(1, 'Mật khẩu là bắt buộc')
    .refine((value) => byteLength(value) <= PASSWORD_MAX_BYTES, `Mật khẩu tối đa ${PASSWORD_MAX_BYTES} byte`),
});

/** Body của `POST /api/v1/auth/google`: mã ủy quyền OAuth 2.0 trả về từ Google Identity Services. */
export const googleLoginBodySchema = z.object({
  code: z
    .string({ error: 'Mã xác thực Google là bắt buộc' })
    .trim()
    .min(1, 'Mã xác thực Google là bắt buộc')
    .max(2048, 'Mã xác thực Google không hợp lệ'),
});

/** Body của `POST /api/v1/auth/resend-verification`: email của tài khoản cần gửi lại liên kết xác thực. */
export const resendVerificationBodySchema = z.object({ email: emailSchema });

/**
 * Body của `PATCH /api/v1/auth/me`. Chỉ nhận họ tên và số điện thoại; trường lạ (`role`, `email`, `cinemaId`) bị loại bỏ.
 * Số điện thoại để trống hoặc `null` nghĩa là xóa số đang lưu.
 */
export const updateProfileBodySchema = z
  .object({
    fullName: fullNameSchema.optional(),
    phone: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
      phoneSchema.nullable().optional(),
    ),
  })
  .refine((body) => body.fullName !== undefined || body.phone !== undefined, 'Cần ít nhất một trường để cập nhật');

/** Độ dài tối đa của data URL ảnh đại diện, nằm dưới giới hạn body JSON 100kb của Core API. */
export const AVATAR_MAX_LENGTH = 80_000;

/** Phần đầu (base64) của file ảnh thật, để không nhận dữ liệu khác được gắn nhãn là ảnh. */
const AVATAR_SIGNATURES = { jpeg: /^\/9j\//, png: /^iVBORw0KGgo/, webp: /^UklGR.{6}XRUJQ/ };

function isAvatarDataUrl(value) {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  return match !== null && AVATAR_SIGNATURES[match[1]].test(match[2]);
}

/** Body của `PUT /api/v1/auth/me/avatar`: ảnh JPEG, PNG hoặc WebP đã thu nhỏ, dạng data URL base64. */
export const updateAvatarBodySchema = z.object({
  image: z
    .string({ error: 'Vui lòng chọn ảnh' })
    .max(AVATAR_MAX_LENGTH, 'Ảnh quá lớn')
    .refine(isAvatarDataUrl, 'Chỉ nhận ảnh JPG, PNG hoặc WebP'),
});

const currentPasswordSchema = loginBodySchema.shape.password;
const googleCodeSchema = googleLoginBodySchema.shape.code;

/** Body của `PUT /api/v1/auth/me/password`. Tài khoản chưa có mật khẩu xác nhận bằng `googleCode`. */
export const changePasswordBodySchema = z
  .object({
    currentPassword: currentPasswordSchema.optional(),
    googleCode: googleCodeSchema.optional(),
    newPassword: passwordSchema,
  })
  .refine((body) => body.currentPassword !== undefined || body.googleCode !== undefined, {
    path: ['currentPassword'],
    message: 'Vui lòng nhập mật khẩu hiện tại',
  });

/** Body của `DELETE /api/v1/auth/me`: phải xác nhận lại bằng mật khẩu hoặc Google. */
export const deleteAccountBodySchema = z
  .object({ password: currentPasswordSchema.optional(), googleCode: googleCodeSchema.optional() })
  .refine((body) => body.password !== undefined || body.googleCode !== undefined, {
    path: ['password'],
    message: 'Vui lòng nhập mật khẩu',
  });

/** Refresh token gốc trong cookie: 32 byte ngẫu nhiên mã hóa base64url (đúng 43 ký tự). */
export const refreshTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Refresh token không hợp lệ');

/** Body của `POST /api/v1/auth/verify-email`: token gốc nhận được trong email. */
export const verifyEmailBodySchema = z.object({
  token: z
    .string({ error: 'Mã xác thực là bắt buộc' })
    .trim()
    .min(1, 'Mã xác thực là bắt buộc')
    .max(256, 'Mã xác thực không hợp lệ'),
});
