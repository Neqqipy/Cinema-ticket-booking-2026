import { z } from './openapi.js';

export const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const UuidParamSchema = z
  .object({
    id: z.uuid('ID không đúng định dạng UUID').openapi({
      example: '550e8400-e29b-41d4-a716-446655440000',
      description: 'Định danh UUID của tài nguyên',
    }),
  })
  .openapi('UuidParam');

export const ErrorDetailSchema = z
  .object({
    field: z.string().openapi({ example: 'email', description: 'Trường dữ liệu không hợp lệ' }),
    message: z.string().openapi({ example: 'Email không hợp lệ', description: 'Thông báo lỗi chi tiết' }),
  })
  .openapi('ErrorDetail');

export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z
        .string()
        .regex(/^[A-Z][A-Z0-9_]*$/)
        .openapi({ example: 'VALIDATION_ERROR', description: 'Mã lỗi định dạng UPPER_SNAKE_CASE' }),
      message: z
        .string()
        .openapi({ example: 'Dữ liệu gửi lên không hợp lệ', description: 'Thông báo lỗi thân thiện cho người dùng' }),
      details: z
        .array(ErrorDetailSchema)
        .optional()
        .openapi({ description: 'Danh sách chi tiết lỗi theo từng trường (chỉ có khi có lỗi chi tiết)' }),
      requestId: z.string().min(1).openapi({
        example: '550e8400-e29b-41d4-a716-446655440000',
        description: 'Mã truy vết request xuyên dịch vụ (x-request-id)',
      }),
    }),
  })
  .openapi('ErrorResponse');

export const HealthResponseSchema = z
  .object({
    status: z.literal('ok').openapi({ example: 'ok', description: 'Trạng thái hoạt động của dịch vụ' }),
    service: z.string().min(1).openapi({ example: 'api', description: 'Tên dịch vụ' }),
  })
  .openapi('HealthResponse');

export const PaginationQuerySchema = z
  .object({
    page: z.coerce
      .number()
      .int()
      .min(1)
      .default(1)
      .openapi({ example: 1, description: 'Trang hiện tại (bắt đầu từ 1)' }),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20)
      .openapi({ example: 20, description: 'Số bản ghi mỗi trang (tối đa 100)' }),
  })
  .openapi('PaginationQuery');

export const PaginationMetaSchema = z
  .object({
    page: z.number().int().min(1).openapi({ example: 1 }),
    pageSize: z.number().int().min(1).max(100).openapi({ example: 20 }),
    total: z.number().int().min(0).openapi({ example: 125 }),
    totalPages: z.number().int().min(0).openapi({ example: 7 }),
  })
  .openapi('PaginationMeta');
