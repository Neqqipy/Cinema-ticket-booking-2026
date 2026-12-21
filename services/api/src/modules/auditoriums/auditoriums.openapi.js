import {
  AuditoriumIdParamSchema,
  AuditoriumListResponseSchema,
  AuditoriumSingleResponseSchema,
  CreateAuditoriumBodySchema,
  ErrorResponseSchema,
  ListAuditoriumsQuerySchema,
  ReplaceSeatLayoutBodySchema,
  SeatMatrixResponseSchema,
  SeatParamSchema,
  SeatSingleResponseSchema,
  UpdateAuditoriumBodySchema,
  UpdateSeatBodySchema,
} from '@cinema/shared-schemas';

const jsonContent = (schema) => ({ 'application/json': { schema } });

/**
 * Đăng ký đặc tả OpenAPI 3.1 cho Phòng chiếu và Sơ đồ ghế (Issue #15).
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerAuditoriumsOpenApi(registry) {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/auditoriums',
    operationId: 'listAuditoriums',
    tags: ['Auditoriums & Seats'],
    security: [],
    summary: 'Lấy danh sách phòng chiếu',
    request: { query: ListAuditoriumsQuerySchema },
    responses: {
      200: { description: 'Danh sách phòng chiếu', content: jsonContent(AuditoriumListResponseSchema) },
      422: { description: 'Tham số truy vấn không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auditoriums/{id}',
    operationId: 'getAuditoriumById',
    tags: ['Auditoriums & Seats'],
    security: [],
    summary: 'Lấy chi tiết phòng chiếu kèm tổng hợp số ghế',
    request: { params: AuditoriumIdParamSchema },
    responses: {
      200: { description: 'Thông tin phòng chiếu', content: jsonContent(AuditoriumSingleResponseSchema) },
      404: { description: 'Không tìm thấy phòng chiếu', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/auditoriums',
    operationId: 'createAuditorium',
    tags: ['Auditoriums & Seats'],
    summary: 'Tạo phòng chiếu mới và tùy chọn tự động sinh sơ đồ ghế (Admin)',
    request: { body: { content: jsonContent(CreateAuditoriumBodySchema) } },
    responses: {
      201: { description: 'Tạo phòng chiếu thành công', content: jsonContent(AuditoriumSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy cụm rạp', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Trùng tên phòng chiếu trong cụm rạp', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/auditoriums/{id}',
    operationId: 'updateAuditorium',
    tags: ['Auditoriums & Seats'],
    summary: 'Cập nhật thông tin phòng chiếu (Admin)',
    request: {
      params: AuditoriumIdParamSchema,
      body: { content: jsonContent(UpdateAuditoriumBodySchema) },
    },
    responses: {
      200: { description: 'Cập nhật phòng chiếu thành công', content: jsonContent(AuditoriumSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy phòng chiếu', content: jsonContent(ErrorResponseSchema) },
      409: {
        description: 'Trùng tên phòng chiếu hoặc xung đột kích thước phòng với sơ đồ ghế hiện có',
        content: jsonContent(ErrorResponseSchema),
      },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/auditoriums/{id}',
    operationId: 'deleteAuditorium',
    tags: ['Auditoriums & Seats'],
    summary: 'Xóa phòng chiếu (Admin)',
    request: { params: AuditoriumIdParamSchema },
    responses: {
      204: { description: 'Xóa phòng chiếu thành công' },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy phòng chiếu', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Phòng chiếu đang có dữ liệu liên kết', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/auditoriums/{id}/seats',
    operationId: 'getAuditoriumSeats',
    tags: ['Auditoriums & Seats'],
    security: [],
    summary: 'Lấy ma trận sơ đồ ghế của phòng chiếu',
    request: { params: AuditoriumIdParamSchema },
    responses: {
      200: { description: 'Ma trận ghế theo hàng và danh sách ghế', content: jsonContent(SeatMatrixResponseSchema) },
      404: { description: 'Không tìm thấy phòng chiếu', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'put',
    path: '/api/v1/auditoriums/{id}/seats/layout',
    operationId: 'replaceAuditoriumSeatLayout',
    tags: ['Auditoriums & Seats'],
    summary: 'Cấu hình lại toàn bộ ma trận sơ đồ ghế của phòng chiếu (Admin)',
    request: {
      params: AuditoriumIdParamSchema,
      body: { content: jsonContent(ReplaceSeatLayoutBodySchema) },
    },
    responses: {
      200: { description: 'Cập nhật ma trận ghế thành công', content: jsonContent(SeatMatrixResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy phòng chiếu', content: jsonContent(ErrorResponseSchema) },
      409: {
        description: 'Trùng vị trí hàng/cột ghế hoặc xung đột với ghế đang được giữ/đặt vé',
        content: jsonContent(ErrorResponseSchema),
      },
      422: { description: 'Cấu hình ghế hoặc nhóm ghế đôi không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/auditoriums/{id}/seats/{seatId}',
    operationId: 'updateAuditoriumSeat',
    tags: ['Auditoriums & Seats'],
    summary: 'Cập nhật trạng thái bảo trì hoặc loại của một ghế (Admin)',
    request: {
      params: SeatParamSchema,
      body: { content: jsonContent(UpdateSeatBodySchema) },
    },
    responses: {
      200: { description: 'Cập nhật ghế thành công', content: jsonContent(SeatSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy ghế', content: jsonContent(ErrorResponseSchema) },
      409: {
        description: 'Ghế đang được giữ hoặc có đơn đặt vé đang hiệu lực',
        content: jsonContent(ErrorResponseSchema),
      },
      422: {
        description: 'Dữ liệu đầu vào hoặc cấu trúc nhóm ghế đôi không hợp lệ',
        content: jsonContent(ErrorResponseSchema),
      },
    },
  });
}
