import { ApiClientError, apiRequest } from '@/lib/api-client';

/** Khớp `packages/shared-schemas/src/assistant.js`; không import để khỏi kéo Zod vào bundle trang đầu. */
export const MESSAGE_MAX_LENGTH = 500;
const HISTORY_MAX_ITEMS = 10;
const HISTORY_CONTENT_MAX_LENGTH = 4000;

/** Máy chủ gói Free có thể mất tới 60 giây để thức dậy, quá mức này thì báo lỗi thay vì chờ mãi. */
const REQUEST_TIMEOUT_MS = 75_000;

/**
 * Gửi câu hỏi cho trợ lý ảo (`POST /api/v1/assistant/chat`).
 *
 * @param {{ message: string, history: Array<{ role: 'user' | 'assistant', content: string }> }} params
 * @returns {Promise<string>}
 */
export async function askAssistant({ message, history }) {
  const response = await apiRequest('/assistant/chat', {
    method: 'POST',
    body: {
      message,
      history: history.slice(-HISTORY_MAX_ITEMS).map(({ role, content }) => ({
        role,
        content: content.slice(0, HISTORY_CONTENT_MAX_LENGTH),
      })),
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const reply = response?.data?.reply;
  if (typeof reply !== 'string' || !reply) {
    throw new ApiClientError('Trợ lý đang gặp sự cố, bạn vui lòng thử lại sau nhé', { code: 'ASSISTANT_EMPTY' });
  }
  return reply;
}
