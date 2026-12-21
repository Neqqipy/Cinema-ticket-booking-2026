import {
  AdminUserListResponseSchema,
  AdminUserSingleResponseSchema,
  CinemaListResponseSchema,
  CinemaSingleResponseSchema,
  CreateCinemaBodySchema,
  ErrorResponseSchema,
  ListAdminUsersQuerySchema,
  ListCinemasQuerySchema,
  UpdateAdminUserBodySchema,
  UpdateCinemaBodySchema,
  UuidParamSchema,
} from '@cinema/shared-schemas';

const jsonContent = (schema) => ({ 'application/json': { schema } });

/**
 * Đăng ký đặc tả OpenAPI 3.1 cho các endpoint Cụm rạp và Quản lý người dùng (Issue #12).
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerCinemasAndAdminUsersOpenApi(registry) {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/cinemas',
    operationId: 'listCinemas',
    tags: ['Cinemas'],
    security: [],
    summary: 'Lấy danh sách cụm rạp',
    description:
      'Trả về danh sách cụm rạp có phân trang (tối đa 100 bản ghi/trang), lọc theo thành phố/trạng thái và sắp xếp theo whitelist.',
    request: { query: ListCinemasQuerySchema },
    responses: {
      200: { description: 'Danh sách cụm rạp', content: jsonContent(CinemaListResponseSchema) },
      422: { description: 'Tham số truy vấn không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/cinemas/{id}',
    operationId: 'getCinemaById',
    tags: ['Cinemas'],
    security: [],
    summary: 'Lấy chi tiết cụm rạp',
    request: { params: UuidParamSchema },
    responses: {
      200: { description: 'Thông tin chi tiết cụm rạp', content: jsonContent(CinemaSingleResponseSchema) },
      404: { description: 'Không tìm thấy cụm rạp', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/cinemas',
    operationId: 'createCinema',
    tags: ['Cinemas'],
    summary: 'Tạo cụm rạp mới (Admin)',
    request: { body: { content: jsonContent(CreateCinemaBodySchema) } },
    responses: {
      201: { description: 'Tạo cụm rạp thành công', content: jsonContent(CinemaSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Trùng slug cụm rạp', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/cinemas/{id}',
    operationId: 'updateCinema',
    tags: ['Cinemas'],
    summary: 'Cập nhật cụm rạp (Admin)',
    request: {
      params: UuidParamSchema,
      body: { content: jsonContent(UpdateCinemaBodySchema) },
    },
    responses: {
      200: { description: 'Cập nhật cụm rạp thành công', content: jsonContent(CinemaSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy cụm rạp', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Trùng slug cụm rạp', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/cinemas/{id}',
    operationId: 'deleteCinema',
    tags: ['Cinemas'],
    summary: 'Xóa cụm rạp (Admin)',
    request: { params: UuidParamSchema },
    responses: {
      204: { description: 'Xóa cụm rạp thành công' },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy cụm rạp', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Cụm rạp đang có phòng chiếu liên kết', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/users',
    operationId: 'listAdminUsers',
    tags: ['Admin Users'],
    summary: 'Lấy danh sách người dùng (Admin)',
    description:
      'Trả về danh sách tài khoản qua DTO an toàn (ẩn `password_hash`), hỗ trợ phân trang và lọc theo vai trò/cụm rạp/trạng thái xác thực.',
    request: { query: ListAdminUsersQuerySchema },
    responses: {
      200: { description: 'Danh sách người dùng', content: jsonContent(AdminUserListResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Tham số truy vấn không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/users/{id}',
    operationId: 'getAdminUserById',
    tags: ['Admin Users'],
    summary: 'Lấy chi tiết người dùng (Admin)',
    request: { params: UuidParamSchema },
    responses: {
      200: { description: 'Thông tin người dùng', content: jsonContent(AdminUserSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy người dùng', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/admin/users/{id}',
    operationId: 'updateAdminUser',
    tags: ['Admin Users'],
    summary: 'Cập nhật thông tin hoặc vai trò người dùng (Admin)',
    request: {
      params: UuidParamSchema,
      body: { content: jsonContent(UpdateAdminUserBodySchema) },
    },
    responses: {
      200: { description: 'Cập nhật người dùng thành công', content: jsonContent(AdminUserSingleResponseSchema) },
      400: {
        description: 'Thao tác không được phép (ví dụ tự hạ quyền Admin)',
        content: jsonContent(ErrorResponseSchema),
      },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy người dùng hoặc cụm rạp', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });
}
