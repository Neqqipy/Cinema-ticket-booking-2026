import { AssistantChatBodySchema, AssistantChatResponseSchema, ErrorResponseSchema } from '@cinema/shared-schemas';

const jsonContent = (schema) => ({ 'application/json': { schema } });

/**
 * Đăng ký đặc tả OpenAPI 3.1 cho trợ lý ảo (Issue #119).
 *
 * @param {import('@cinema/shared-schemas').OpenAPIRegistry} registry
 */
export function registerAssistantOpenApi(registry) {
  registry.registerPath({
    method: 'post',
    path: '/api/v1/assistant/chat',
    operationId: 'chatWithAssistant',
    tags: ['Assistant'],
    security: [],
    summary: 'Hỏi trợ lý ảo về phim, suất chiếu, giá vé và chính sách đặt/hủy vé',
    description:
      'Server nạp dữ liệu công khai (phim, suất chiếu 7 ngày tới, giá vé, bắp nước, cụm rạp) làm ngữ cảnh rồi gọi Gemini. Không lưu hội thoại: client gửi kèm tối đa 10 lượt gần nhất trong `history`.',
    request: { body: { required: true, content: jsonContent(AssistantChatBodySchema) } },
    responses: {
      200: { description: 'Câu trả lời dạng văn bản thường', content: jsonContent(AssistantChatResponseSchema) },
      422: { description: 'Câu hỏi trống, quá dài hoặc sai định dạng', content: jsonContent(ErrorResponseSchema) },
      429: { description: 'Hỏi quá nhanh', content: jsonContent(ErrorResponseSchema) },
      502: { description: 'Dịch vụ LLM lỗi', content: jsonContent(ErrorResponseSchema) },
      503: { description: 'Dịch vụ LLM quá tải hoặc chưa được cấu hình', content: jsonContent(ErrorResponseSchema) },
      504: { description: 'Dịch vụ LLM không phản hồi kịp', content: jsonContent(ErrorResponseSchema) },
    },
  });
}
