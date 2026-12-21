import {
  ConcessionListResponseSchema,
  ConcessionSingleResponseSchema,
  CreateConcessionBodySchema,
  CreatePricingRuleBodySchema,
  ErrorResponseSchema,
  ListConcessionsQuerySchema,
  ListPricingRulesQuerySchema,
  PricingIdParamSchema,
  PricingRuleListResponseSchema,
  PricingRuleSingleResponseSchema,
  UpdateConcessionBodySchema,
  UpdatePricingRuleBodySchema,
} from '@cinema/shared-schemas';

const jsonContent = (schema) => ({ 'application/json': { schema } });

/**
 * Đăng ký đặc tả OpenAPI 3.1 cho Bảng giá vé (`pricing_rules`) và Combo bắp nước (`concessions`) (Issue #20).
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerPricingOpenApi(registry) {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/pricing-rules',
    operationId: 'listPricingRules',
    tags: ['Pricing Rules'],
    security: [],
    summary: 'Lấy danh sách quy tắc bảng giá vé',
    request: { query: ListPricingRulesQuerySchema },
    responses: {
      200: { description: 'Danh sách quy tắc giá vé', content: jsonContent(PricingRuleListResponseSchema) },
      422: { description: 'Tham số truy vấn không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/pricing-rules/{id}',
    operationId: 'getPricingRuleById',
    tags: ['Pricing Rules'],
    security: [],
    summary: 'Lấy chi tiết quy tắc giá vé',
    request: { params: PricingIdParamSchema },
    responses: {
      200: { description: 'Chi tiết quy tắc giá vé', content: jsonContent(PricingRuleSingleResponseSchema) },
      404: { description: 'Không tìm thấy quy tắc giá vé', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/pricing-rules',
    operationId: 'createPricingRule',
    tags: ['Pricing Rules'],
    summary: 'Tạo quy tắc giá vé mới (Admin)',
    request: { body: { content: jsonContent(CreatePricingRuleBodySchema) } },
    responses: {
      201: { description: 'Tạo quy tắc giá thành công', content: jsonContent(PricingRuleSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      409: {
        description: 'Trùng tổ hợp khóa khung giờ hoặc chồng lấp khoảng thời gian [startTime, endTime)',
        content: jsonContent(ErrorResponseSchema),
      },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/pricing-rules/{id}',
    operationId: 'updatePricingRule',
    tags: ['Pricing Rules'],
    summary: 'Cập nhật quy tắc giá vé (Admin)',
    request: {
      params: PricingIdParamSchema,
      body: { content: jsonContent(UpdatePricingRuleBodySchema) },
    },
    responses: {
      200: { description: 'Cập nhật quy tắc giá thành công', content: jsonContent(PricingRuleSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy quy tắc giá vé', content: jsonContent(ErrorResponseSchema) },
      409: {
        description: 'Trùng tổ hợp khóa khung giờ hoặc chồng lấp khoảng thời gian [startTime, endTime)',
        content: jsonContent(ErrorResponseSchema),
      },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/pricing-rules/{id}',
    operationId: 'deletePricingRule',
    tags: ['Pricing Rules'],
    summary: 'Xóa quy tắc giá vé (Admin)',
    request: { params: PricingIdParamSchema },
    responses: {
      204: { description: 'Xóa quy tắc giá thành công' },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy quy tắc giá vé', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/concessions',
    operationId: 'listConcessions',
    tags: ['Concessions'],
    security: [],
    summary: 'Lấy danh sách sản phẩm / combo bắp nước',
    request: { query: ListConcessionsQuerySchema },
    responses: {
      200: { description: 'Danh sách combo bắp nước', content: jsonContent(ConcessionListResponseSchema) },
      422: { description: 'Tham số truy vấn không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/concessions/{id}',
    operationId: 'getConcessionById',
    tags: ['Concessions'],
    security: [],
    summary: 'Lấy chi tiết sản phẩm / combo bắp nước',
    request: { params: PricingIdParamSchema },
    responses: {
      200: { description: 'Chi tiết combo bắp nước', content: jsonContent(ConcessionSingleResponseSchema) },
      404: { description: 'Không tìm thấy combo bắp nước', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/concessions',
    operationId: 'createConcession',
    tags: ['Concessions'],
    summary: 'Tạo sản phẩm / combo bắp nước mới (Admin)',
    request: { body: { content: jsonContent(CreateConcessionBodySchema) } },
    responses: {
      201: { description: 'Tạo combo thành công', content: jsonContent(ConcessionSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Trùng mã combo (code)', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/v1/concessions/{id}',
    operationId: 'updateConcession',
    tags: ['Concessions'],
    summary: 'Cập nhật sản phẩm / combo bắp nước (Admin)',
    request: {
      params: PricingIdParamSchema,
      body: { content: jsonContent(UpdateConcessionBodySchema) },
    },
    responses: {
      200: { description: 'Cập nhật combo thành công', content: jsonContent(ConcessionSingleResponseSchema) },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy combo bắp nước', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Trùng mã combo (code)', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'Dữ liệu đầu vào không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/concessions/{id}',
    operationId: 'deleteConcession',
    tags: ['Concessions'],
    summary: 'Xóa sản phẩm / combo bắp nước (Admin)',
    request: { params: PricingIdParamSchema },
    responses: {
      204: { description: 'Xóa combo thành công' },
      401: { description: 'Chưa đăng nhập', content: jsonContent(ErrorResponseSchema) },
      403: { description: 'Không có quyền quản trị', content: jsonContent(ErrorResponseSchema) },
      404: { description: 'Không tìm thấy combo bắp nước', content: jsonContent(ErrorResponseSchema) },
      409: { description: 'Combo đang có lịch sử đơn đặt vé liên kết', content: jsonContent(ErrorResponseSchema) },
      422: { description: 'UUID không hợp lệ', content: jsonContent(ErrorResponseSchema) },
    },
  });
}
