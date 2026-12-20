import { z } from './openapi.js';
import { USER_ROLES } from './auth.js';
import { PaginationMetaSchema, PaginationQuerySchema, SLUG_REGEX } from './common.js';

export const CINEMA_SORT_FIELDS = Object.freeze([
  'name',
  '-name',
  'city',
  '-city',
  'createdAt',
  '-createdAt',
  'updatedAt',
  '-updatedAt',
]);

export const ADMIN_USER_SORT_FIELDS = Object.freeze([
  'email',
  '-email',
  'fullName',
  '-fullName',
  'role',
  '-role',
  'createdAt',
  '-createdAt',
]);

const booleanQuerySchema = z.preprocess((val) => {
  if (val === 'true' || val === true) return true;
  if (val === 'false' || val === false) return false;
  return val;
}, z.boolean());

export const CinemaSchema = z
  .object({
    id: z.uuid().openapi({ example: '11111111-1111-4111-8111-111111111101' }),
    name: z.string().min(1).max(150).openapi({ example: 'CinemaVN Landmark 81' }),
    slug: z.string().regex(SLUG_REGEX).max(150).openapi({ example: 'cinemavn-landmark-81' }),
    address: z.string().min(1).openapi({ example: '720A Điện Biên Phủ, Bình Thạnh, TP. Hồ Chí Minh' }),
    city: z.string().min(1).max(100).openapi({ example: 'TP. Hồ Chí Minh' }),
    isActive: z.boolean().openapi({ example: true }),
    createdAt: z.union([z.string(), z.date()]).openapi({ example: '2026-12-20T10:00:00.000Z' }),
    updatedAt: z.union([z.string(), z.date()]).openapi({ example: '2026-12-20T10:00:00.000Z' }),
  })
  .openapi('Cinema');

export const CreateCinemaBodySchema = z
  .object({
    name: z.string().trim().min(2, 'Tên cụm rạp tối thiểu 2 ký tự').max(150, 'Tên cụm rạp tối đa 150 ký tự').openapi({
      example: 'CinemaVN Landmark 81',
    }),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'Slug tối thiểu 2 ký tự')
      .max(150, 'Slug tối đa 150 ký tự')
      .regex(SLUG_REGEX, 'Slug chỉ gồm chữ thường, chữ số và dấu gạch ngang')
      .openapi({ example: 'cinemavn-landmark-81' }),
    address: z.string().trim().min(5, 'Địa chỉ tối thiểu 5 ký tự').max(500, 'Địa chỉ tối đa 500 ký tự').openapi({
      example: '720A Điện Biên Phủ, Bình Thạnh, TP. Hồ Chí Minh',
    }),
    city: z.string().trim().min(2, 'Thành phố tối thiểu 2 ký tự').max(100, 'Thành phố tối đa 100 ký tự').openapi({
      example: 'TP. Hồ Chí Minh',
    }),
    isActive: z.boolean().default(true).openapi({ example: true }),
  })
  .openapi('CreateCinemaBody');

export const UpdateCinemaBodySchema = CreateCinemaBodySchema.extend({
  isActive: z.boolean().openapi({ example: false }),
})
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật',
  })
  .openapi('UpdateCinemaBody');

export const ListCinemasQuerySchema = PaginationQuerySchema.extend({
  city: z.string().trim().min(1).max(100).optional().openapi({
    example: 'TP. Hồ Chí Minh',
    description: 'Lọc theo tên thành phố',
  }),
  isActive: booleanQuerySchema.optional().openapi({
    example: true,
    description: 'Lọc theo trạng thái hoạt động',
  }),
  q: z.string().trim().min(1).max(150).optional().openapi({
    example: 'Landmark',
    description: 'Tìm kiếm theo tên hoặc địa chỉ cụm rạp',
  }),
  sort: z
    .enum(CINEMA_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ. Chỉ chấp nhận: ${CINEMA_SORT_FIELDS.join(', ')}`,
    })
    .default('-createdAt')
    .openapi({ example: '-createdAt', description: 'Sắp xếp theo cột trong danh sách whitelist' }),
}).openapi('ListCinemasQuery');

export const CinemaListResponseSchema = z
  .object({
    data: z.array(CinemaSchema),
    meta: PaginationMetaSchema,
  })
  .openapi('CinemaListResponse');

export const CinemaSingleResponseSchema = z
  .object({
    data: CinemaSchema,
  })
  .openapi('CinemaSingleResponse');

export const AdminUserDtoSchema = z
  .object({
    id: z.uuid().openapi({ example: '550e8400-e29b-41d4-a716-446655440000' }),
    email: z.email().openapi({ example: 'admin@cinemavn.vn' }),
    fullName: z.string().openapi({ example: 'Quản trị hệ thống' }),
    phone: z.string().nullable().openapi({ example: '0901000001' }),
    role: z.enum(USER_ROLES).openapi({ example: 'admin' }),
    cinemaId: z.uuid().nullable().openapi({ example: null }),
    emailVerified: z.boolean().openapi({ example: true }),
    emailVerifiedAt: z.union([z.string(), z.date()]).nullable().openapi({ example: '2026-12-20T10:00:00.000Z' }),
    createdAt: z.union([z.string(), z.date()]).openapi({ example: '2026-12-20T10:00:00.000Z' }),
  })
  .openapi('AdminUserDto');

export const ListAdminUsersQuerySchema = PaginationQuerySchema.extend({
  role: z.enum(USER_ROLES, { error: 'Vai trò không hợp lệ' }).optional().openapi({
    example: 'manager',
    description: 'Lọc theo vai trò tài khoản',
  }),
  cinemaId: z.uuid('cinemaId không đúng định dạng UUID').optional().openapi({
    example: '11111111-1111-4111-8111-111111111101',
    description: 'Lọc theo cụm rạp phụ trách',
  }),
  emailVerified: booleanQuerySchema.optional().openapi({
    example: true,
    description: 'Lọc theo trạng thái xác thực email',
  }),
  q: z.string().trim().min(1).max(150).optional().openapi({
    example: 'nguyen',
    description: 'Tìm theo email hoặc họ tên',
  }),
  sort: z
    .enum(ADMIN_USER_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ. Chỉ chấp nhận: ${ADMIN_USER_SORT_FIELDS.join(', ')}`,
    })
    .default('-createdAt')
    .openapi({ example: '-createdAt', description: 'Sắp xếp theo cột trong danh sách whitelist' }),
}).openapi('ListAdminUsersQuery');

export const UpdateAdminUserBodySchema = z
  .object({
    fullName: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(100, 'Họ tên tối đa 100 ký tự').optional(),
    phone: z
      .string()
      .trim()
      .regex(/^[0-9+() -]{8,20}$/, 'Số điện thoại không hợp lệ')
      .nullable()
      .optional(),
    role: z.enum(USER_ROLES, { error: 'Vai trò không hợp lệ' }).optional(),
    cinemaId: z.uuid('cinemaId không đúng định dạng UUID').nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật',
  })
  .openapi('UpdateAdminUserBody');

export const AdminUserListResponseSchema = z
  .object({
    data: z.array(AdminUserDtoSchema),
    meta: PaginationMetaSchema,
  })
  .openapi('AdminUserListResponse');

export const AdminUserSingleResponseSchema = z
  .object({
    data: AdminUserDtoSchema,
  })
  .openapi('AdminUserSingleResponse');
