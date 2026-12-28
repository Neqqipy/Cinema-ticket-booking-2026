import {
  ErrorResponseSchema,
  USER_ROLES,
  changePasswordBodySchema,
  deleteAccountBodySchema,
  googleLoginBodySchema,
  loginBodySchema,
  registerBodySchema,
  resendVerificationBodySchema,
  updateAvatarBodySchema,
  updateProfileBodySchema,
  verifyEmailBodySchema,
} from '@cinema/shared-schemas';
import { z } from '@cinema/shared-schemas/openapi';
import { openApiRegistry } from '../../openapi/registry.js';
import { REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH } from './auth.routes.js';

/** DTO người dùng trả về client (khớp `toUserDto`). */
export const UserSchema = z
  .object({
    id: z.uuid(),
    email: z.email().openapi({ example: 'customer01@cinemavn.demo' }),
    fullName: z.string().openapi({ example: 'Nguyễn Văn An' }),
    phone: z.string().nullable().openapi({ example: '0901000004' }),
    role: z.enum(USER_ROLES),
    cinemaId: z.uuid().nullable(),
    emailVerified: z.boolean(),
    emailVerifiedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .openapi('User');

export const UserResponseSchema = z.object({ data: UserSchema }).openapi('UserResponse');

/** Người dùng trong phiên đăng nhập (khớp `toSessionUserDto`). */
export const SessionUserSchema = UserSchema.extend({
  avatarUrl: z.string().nullable().openapi({ description: 'Data URL của ảnh đại diện' }),
}).openapi('SessionUser');

/** Tài khoản của chính người dùng (khớp `toAccountDto`). */
export const AccountSchema = SessionUserSchema.extend({
  hasPassword: z.boolean(),
  googleLinked: z.boolean(),
}).openapi('Account');

export const AccountResponseSchema = z.object({ data: AccountSchema }).openapi('AccountResponse');

export const ResendVerificationResponseSchema = z
  .object({ data: z.object({ message: z.string() }) })
  .openapi('ResendVerificationResponse');

/** Phiên đăng nhập: Access Token trong body, refresh token chỉ nằm trong cookie HttpOnly. */
export const AuthSessionResponseSchema = z
  .object({
    data: z.object({
      accessToken: z.string().openapi({ description: 'JWT HS256, giữ trong bộ nhớ (không lưu localStorage)' }),
      tokenType: z.literal('Bearer'),
      expiresIn: z.number().int().openapi({ example: 900, description: 'Số giây còn hiệu lực (15 phút)' }),
      user: SessionUserSchema,
    }),
  })
  .openapi('AuthSessionResponse');

const json = (schema) => ({ 'application/json': { schema } });
const error = (description) => ({ description, content: json(ErrorResponseSchema) });

const rateLimited = error('Gọi quá nhiều lần, thử lại sau số giây ghi trong header `Retry-After`');
const originNotAllowed = error('Header `Origin` không nằm trong whitelist (`ORIGIN_NOT_ALLOWED`)');

const setRefreshCookie = {
  'Set-Cookie': {
    description: `\`${REFRESH_COOKIE_NAME}=<token>; Path=${REFRESH_COOKIE_PATH}; HttpOnly; Secure; SameSite=Strict\` (hạn 7 ngày)`,
    schema: { type: 'string' },
  },
};
const clearRefreshCookie = {
  'Set-Cookie': {
    description: `Xóa cookie: \`${REFRESH_COOKIE_NAME}=; Path=${REFRESH_COOKIE_PATH}; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Strict\``,
    schema: { type: 'string' },
  },
};
const refreshCookieParam = {
  cookies: z.object({
    [REFRESH_COOKIE_NAME]: z.string().optional().openapi({ description: 'Refresh token do server đặt khi đăng nhập' }),
  }),
};

openApiRegistry.register('User', UserSchema);
openApiRegistry.register('AuthSessionResponse', AuthSessionResponseSchema);

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/register',
  operationId: 'register',
  tags: ['Auth'],
  security: [],
  summary: 'Đăng ký tài khoản khách hàng',
  description: 'Tạo tài khoản `customer` chưa xác thực và gửi liên kết xác thực email (hạn 24 giờ).',
  request: { body: { required: true, content: json(registerBodySchema) } },
  responses: {
    201: { description: 'Đã tạo tài khoản', content: json(UserResponseSchema) },
    409: error('Email đã được đăng ký'),
    422: error('Dữ liệu không hợp lệ'),
    429: rateLimited,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/verify-email',
  operationId: 'verifyEmail',
  tags: ['Auth'],
  security: [],
  summary: 'Xác thực email',
  request: { body: { required: true, content: json(verifyEmailBodySchema) } },
  responses: {
    200: { description: 'Email đã được xác thực', content: json(UserResponseSchema) },
    400: error('Mã xác thực sai, đã dùng hoặc đã hết hạn'),
    422: error('Thiếu mã xác thực'),
    429: rateLimited,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/resend-verification',
  operationId: 'resendEmailVerification',
  tags: ['Auth'],
  security: [],
  summary: 'Gửi lại email xác thực',
  description:
    'Gửi liên kết xác thực mới (hạn 24 giờ) nếu email thuộc một tài khoản chưa xác thực. Luôn trả cùng một phản hồi `202` để không lộ email nào đã đăng ký.',
  request: { body: { required: true, content: json(resendVerificationBodySchema) } },
  responses: {
    202: { description: 'Đã tiếp nhận yêu cầu', content: json(ResendVerificationResponseSchema) },
    422: error('Email không hợp lệ'),
    429: rateLimited,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/login',
  operationId: 'login',
  tags: ['Auth'],
  security: [],
  summary: 'Đăng nhập',
  description: 'Trả Access Token (15 phút) trong body và đặt refresh token mới (một họ token mới) vào cookie HttpOnly.',
  request: { body: { required: true, content: json(loginBodySchema) } },
  responses: {
    200: { description: 'Đăng nhập thành công', headers: setRefreshCookie, content: json(AuthSessionResponseSchema) },
    401: error('Email hoặc mật khẩu không đúng (`INVALID_CREDENTIALS`)'),
    403: error('Tài khoản chưa xác thực email (`EMAIL_NOT_VERIFIED`)'),
    422: error('Dữ liệu không hợp lệ'),
    429: rateLimited,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/google',
  operationId: 'loginWithGoogle',
  tags: ['Auth'],
  security: [],
  summary: 'Đăng nhập Google (OAuth 2.0) cho khách hàng',
  description:
    'Xác thực mã ủy quyền Google OAuth 2.0, tạo mới hoặc liên kết tài khoản `customer` (giữ nguyên mật khẩu hiện có) và cấp cặp token phiên đăng nhập. Từ chối tài khoản `admin`, `manager`, `staff`.',
  request: { body: { required: true, content: json(googleLoginBodySchema) } },
  responses: {
    200: { description: 'Đăng nhập thành công', headers: setRefreshCookie, content: json(AuthSessionResponseSchema) },
    401: error('Mã xác thực Google không hợp lệ hoặc đã hết hạn (`GOOGLE_AUTH_INVALID`)'),
    403: error(
      'Tài khoản nội bộ không được đăng nhập Google (`GOOGLE_LOGIN_ROLE_FORBIDDEN`) hoặc email Google chưa xác thực (`GOOGLE_EMAIL_NOT_VERIFIED`)',
    ),
    409: error('Email đã liên kết với một tài khoản Google khác (`GOOGLE_ACCOUNT_CONFLICT`)'),
    422: error('Dữ liệu không hợp lệ'),
    429: rateLimited,
    503: error('Đăng nhập Google chưa được cấu hình hoặc Google tạm thời không phản hồi'),
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/refresh',
  operationId: 'refreshSession',
  tags: ['Auth'],
  security: [],
  summary: 'Làm mới phiên (xoay vòng refresh token)',
  description:
    'Thu hồi refresh token hiện tại và cấp cặp token mới. Gửi lại refresh token đã thu hồi sẽ bị coi là bị đánh cắp: cả họ token bị thu hồi (`REFRESH_TOKEN_REUSED`).',
  request: refreshCookieParam,
  responses: {
    200: { description: 'Cặp token mới', headers: setRefreshCookie, content: json(AuthSessionResponseSchema) },
    401: {
      ...error('Thiếu, sai, hết hạn (`REFRESH_TOKEN_INVALID`) hoặc bị dùng lại (`REFRESH_TOKEN_REUSED`)'),
      headers: clearRefreshCookie,
    },
    403: originNotAllowed,
    429: rateLimited,
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/logout',
  operationId: 'logout',
  tags: ['Auth'],
  security: [],
  summary: 'Đăng xuất',
  description: 'Thu hồi cả họ token của phiên hiện tại và xóa cookie. Luôn trả 204, kể cả khi không có cookie.',
  request: refreshCookieParam,
  responses: {
    204: { description: 'Đã đăng xuất', headers: clearRefreshCookie },
    400: error('Body gửi kèm không phải JSON hợp lệ (`INVALID_JSON`)'),
    403: originNotAllowed,
  },
});

openApiRegistry.registerPath({
  method: 'get',
  path: '/api/v1/auth/me',
  operationId: 'getCurrentUser',
  tags: ['Auth'],
  summary: 'Hồ sơ người dùng đang đăng nhập',
  responses: {
    200: { description: 'Thông tin tài khoản', content: json(AccountResponseSchema) },
    401: error(
      'Thiếu (`AUTH_REQUIRED`), sai (`ACCESS_TOKEN_INVALID`) hoặc hết hạn (`ACCESS_TOKEN_EXPIRED`) Access Token',
    ),
  },
});

openApiRegistry.registerPath({
  method: 'patch',
  path: '/api/v1/auth/me',
  operationId: 'updateCurrentUser',
  tags: ['Auth'],
  summary: 'Cập nhật họ tên, số điện thoại của người dùng đang đăng nhập',
  description: 'Trường không gửi lên được giữ nguyên; `phone` rỗng hoặc `null` sẽ xóa số điện thoại đang lưu.',
  request: { body: { required: true, content: json(updateProfileBodySchema) } },
  responses: {
    200: { description: 'Hồ sơ sau khi cập nhật', content: json(AccountResponseSchema) },
    401: error('Thiếu, sai hoặc hết hạn Access Token'),
    422: error('Dữ liệu không hợp lệ hoặc không có trường nào để cập nhật'),
  },
});

const unauthorized = error('Thiếu, sai hoặc hết hạn Access Token');

openApiRegistry.registerPath({
  method: 'put',
  path: '/api/v1/auth/me/avatar',
  operationId: 'updateCurrentUserAvatar',
  tags: ['Auth'],
  summary: 'Đổi ảnh đại diện',
  description: 'Nhận data URL base64 của ảnh JPEG, PNG hoặc WebP, tối đa 80.000 ký tự.',
  request: { body: { required: true, content: json(updateAvatarBodySchema) } },
  responses: {
    200: { description: 'Tài khoản sau khi cập nhật', content: json(AccountResponseSchema) },
    401: unauthorized,
    422: error('Ảnh sai định dạng hoặc quá lớn'),
    429: rateLimited,
  },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/auth/me/avatar',
  operationId: 'deleteCurrentUserAvatar',
  tags: ['Auth'],
  summary: 'Xóa ảnh đại diện',
  responses: {
    200: { description: 'Tài khoản sau khi cập nhật', content: json(AccountResponseSchema) },
    401: unauthorized,
    429: rateLimited,
  },
});

openApiRegistry.registerPath({
  method: 'put',
  path: '/api/v1/auth/me/password',
  operationId: 'changeCurrentUserPassword',
  tags: ['Auth'],
  summary: 'Đổi mật khẩu hoặc đặt mật khẩu lần đầu',
  description:
    'Xác nhận bằng `currentPassword`, hoặc `googleCode` với tài khoản đã liên kết Google. Thu hồi mọi phiên khác, giữ phiên hiện tại.',
  request: { ...refreshCookieParam, body: { required: true, content: json(changePasswordBodySchema) } },
  responses: {
    200: { description: 'Đã đổi mật khẩu', content: json(AccountResponseSchema) },
    401: unauthorized,
    403: error('Origin lạ (`ORIGIN_NOT_ALLOWED`) hoặc sai tài khoản Google (`GOOGLE_REAUTH_FAILED`)'),
    409: error('Tài khoản vừa được thay đổi ở nơi khác (`ACCOUNT_CHANGED`)'),
    422: error('Mật khẩu hiện tại sai (`PASSWORD_INCORRECT`) hoặc mật khẩu mới không hợp lệ'),
    429: rateLimited,
    503: error('Không xác nhận được qua Google'),
  },
});

openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/logout-others',
  operationId: 'logoutOtherSessions',
  tags: ['Auth'],
  summary: 'Đăng xuất khỏi mọi thiết bị khác',
  request: refreshCookieParam,
  responses: {
    200: {
      description: 'Số phiên đã thu hồi',
      content: json(z.object({ data: z.object({ revokedSessions: z.number().int() }) })),
    },
    401: error(
      'Thiếu Access Token, tài khoản đã xóa, hoặc phiên hiện tại không còn hiệu lực (`REFRESH_TOKEN_INVALID`)',
    ),
    403: originNotAllowed,
  },
});

openApiRegistry.registerPath({
  method: 'delete',
  path: '/api/v1/auth/me',
  operationId: 'deleteCurrentUser',
  tags: ['Auth'],
  summary: 'Xóa tài khoản khách hàng',
  description:
    'Ẩn danh dữ liệu cá nhân, thu hồi mọi phiên và xóa cookie. Đơn đặt vé cũ được giữ và vẫn tra cứu được bằng mã đặt chỗ.',
  request: { body: { required: true, content: json(deleteAccountBodySchema) } },
  responses: {
    204: { description: 'Đã xóa tài khoản', headers: clearRefreshCookie },
    401: unauthorized,
    403: error('Origin lạ, sai tài khoản Google hoặc tài khoản nội bộ (`ACCOUNT_DELETE_FORBIDDEN`)'),
    409: error('Tài khoản vừa được thay đổi ở nơi khác (`ACCOUNT_CHANGED`)'),
    422: error('Thiếu hoặc sai mật khẩu (`PASSWORD_INCORRECT`)'),
    429: rateLimited,
    503: error('Không xác nhận được qua Google'),
  },
});
