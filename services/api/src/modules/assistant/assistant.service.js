import { getLogger } from '@cinema/observability';
import { ASSISTANT_HISTORY_CONTENT_MAX_LENGTH } from '@cinema/shared-schemas/assistant';
import { GeminiError } from '../../clients/gemini-client.js';
import { HttpError } from '../../http/errors.js';
import { buildSystemInstruction } from './assistant.prompt.js';

/** Dữ liệu phim/suất chiếu đổi chậm, nhớ đệm ngắn để nhiều câu hỏi liên tiếp không truy vấn lại CSDL. */
const DEFAULT_CONTEXT_TTL_MS = 60_000;

export const BLOCKED_REPLY =
  'Mình chưa trả lời được câu này. Bạn có thể hỏi mình về phim đang chiếu, suất chiếu, giá vé hoặc cách đặt và hủy vé nhé.';

const UPSTREAM_ERRORS = {
  timeout: [504, 'ASSISTANT_TIMEOUT', 'Trợ lý trả lời hơi lâu, bạn vui lòng thử lại nhé'],
  busy: [503, 'ASSISTANT_BUSY', 'Trợ lý đang bận, bạn vui lòng thử lại sau ít phút nhé'],
  failed: [502, 'ASSISTANT_FAILED', 'Trợ lý đang gặp sự cố, bạn vui lòng thử lại sau nhé'],
};

/**
 * Đổi lịch sử chat sang định dạng Gemini: mở đầu bằng lượt của khách, `user` và `model` xen kẽ nhau.
 * Các lượt liền nhau cùng vai trò được gộp thành một.
 */
function toGeminiContents(history, message) {
  const contents = [];
  for (const item of [...history, { role: 'user', content: message }]) {
    const role = item.role === 'assistant' ? 'model' : 'user';
    const previous = contents.at(-1);
    if (!previous && role === 'model') continue;
    if (previous?.role === role) {
      previous.parts.push({ text: item.content });
    } else {
      contents.push({ role, parts: [{ text: item.content }] });
    }
  }
  return contents;
}

/** Client gửi lại câu trả lời trong `history`, nên không được dài hơn giới hạn của schema. */
function limitReply(text) {
  if (text.length <= ASSISTANT_HISTORY_CONTENT_MAX_LENGTH) return text;
  return `${text.slice(0, ASSISTANT_HISTORY_CONTENT_MAX_LENGTH - 3)}...`;
}

/**
 * Trợ lý ảo trả lời câu hỏi về phim, suất chiếu, giá vé và chính sách (Issue #119).
 * Không lưu hội thoại và không ghi nội dung chat vào log.
 *
 * @param {object} deps
 * @param {(now: Date) => Promise<object>} deps.loadContext
 * @param {ReturnType<import('../../clients/gemini-client.js').createGeminiClient> | null} deps.llmClient
 *   `null` khi chưa cấu hình GEMINI_API_KEY: endpoint trả 503, phần còn lại của API chạy bình thường.
 * @param {{ seatHoldMinutes: number, maxSeats: number, cancelMinMinutes: number }} deps.policy
 * @param {import('pino').Logger} [deps.logger]
 * @param {() => Date} [deps.now]
 * @param {number} [deps.contextTtlMs]
 */
export function createAssistantService({
  loadContext,
  llmClient,
  policy,
  logger,
  now = () => new Date(),
  contextTtlMs = DEFAULT_CONTEXT_TTL_MS,
}) {
  let cached = null;

  function getContext(currentTime) {
    if (cached && currentTime.getTime() - cached.loadedAt < contextTtlMs) return cached.promise;
    const entry = { loadedAt: currentTime.getTime(), promise: loadContext(currentTime) };
    cached = entry;
    // Lỗi CSDL không được giữ lại trong bộ nhớ đệm.
    entry.promise.catch(() => {
      if (cached === entry) cached = null;
    });
    return entry.promise;
  }

  return {
    /** @param {{ message: string, history?: Array<{ role: 'user' | 'assistant', content: string }> }} input */
    async chat({ message, history = [] }) {
      if (!llmClient) {
        throw new HttpError(
          503,
          'ASSISTANT_NOT_CONFIGURED',
          'Trợ lý hiện chưa sẵn sàng, bạn vui lòng quay lại sau nhé',
        );
      }

      const currentTime = now();
      const context = await getContext(currentTime);

      try {
        const text = await llmClient.generateText({
          systemInstruction: buildSystemInstruction({ context, now: currentTime, policy }),
          contents: toGeminiContents(history, message),
        });
        // Giao diện hiển thị văn bản thường nên bỏ dấu in đậm nếu mô hình vẫn dùng Markdown.
        return { reply: limitReply(text.replaceAll('**', '')) };
      } catch (err) {
        if (!(err instanceof GeminiError)) throw err;
        getLogger(logger)?.warn(
          { kind: err.kind, reason: err.message },
          'Trợ lý ảo không nhận được câu trả lời từ Gemini',
        );
        if (err.kind === 'blocked') return { reply: BLOCKED_REPLY };
        throw new HttpError(...UPSTREAM_ERRORS[err.kind]);
      }
    },
  };
}
