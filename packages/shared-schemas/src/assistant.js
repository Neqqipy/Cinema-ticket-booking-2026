import { z } from './openapi.js';

/** Độ dài tối đa của một câu hỏi khách gửi cho trợ lý ảo. */
export const ASSISTANT_MESSAGE_MAX_LENGTH = 500;
/** Độ dài tối đa của một lượt chat cũ gửi kèm (câu trả lời của trợ lý dài hơn câu hỏi). */
export const ASSISTANT_HISTORY_CONTENT_MAX_LENGTH = 4000;
/** Số lượt chat cũ tối đa gửi kèm để giữ ngữ cảnh hội thoại. */
export const ASSISTANT_HISTORY_MAX_ITEMS = 10;
/** Giới hạn tần suất mặc định của `POST /api/v1/assistant/chat` (10 câu hỏi / 60 giây / IP). */
export const ASSISTANT_RATE_LIMIT_MAX = 10;
export const ASSISTANT_RATE_LIMIT_WINDOW_MS = 60_000;

export const ASSISTANT_ROLES = Object.freeze(['user', 'assistant']);

export const AssistantHistoryItemSchema = z
  .object({
    role: z.enum(ASSISTANT_ROLES, { error: 'Vai trò phải là user hoặc assistant' }).openapi({ example: 'user' }),
    content: z
      .string({ error: 'Nội dung phải là chuỗi ký tự' })
      .trim()
      .min(1, 'Nội dung không được để trống')
      .max(ASSISTANT_HISTORY_CONTENT_MAX_LENGTH, `Nội dung tối đa ${ASSISTANT_HISTORY_CONTENT_MAX_LENGTH} ký tự`)
      .openapi({ example: 'Hôm nay có phim gì?' }),
  })
  .openapi('AssistantHistoryItem');

/** Body của `POST /api/v1/assistant/chat`. Server không lưu hội thoại nên client gửi kèm các lượt gần nhất. */
export const AssistantChatBodySchema = z
  .object({
    message: z
      .string({ error: 'Câu hỏi là bắt buộc' })
      .trim()
      .min(1, 'Vui lòng nhập câu hỏi')
      .max(ASSISTANT_MESSAGE_MAX_LENGTH, `Câu hỏi tối đa ${ASSISTANT_MESSAGE_MAX_LENGTH} ký tự`)
      .openapi({ example: 'Tối nay còn suất phim nào không?' }),
    history: z
      .array(AssistantHistoryItemSchema)
      .max(ASSISTANT_HISTORY_MAX_ITEMS, `Tối đa ${ASSISTANT_HISTORY_MAX_ITEMS} lượt chat gần nhất`)
      .default([]),
  })
  .openapi('AssistantChatBody');

export const AssistantChatResponseSchema = z
  .object({
    data: z.object({
      reply: z.string().openapi({ example: 'Tối nay CineVN còn 2 suất chiếu...' }),
    }),
  })
  .openapi('AssistantChatResponse');
