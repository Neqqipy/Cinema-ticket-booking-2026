import { setTimeout as delay } from 'node:timers/promises';

export const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

/** Lý do dừng do bộ lọc nội dung: không có câu trả lời dùng được, gọi lại cũng không khác. */
const BLOCKED_FINISH_REASONS = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION']);

/** Lỗi khi gọi Gemini. `kind` cho service biết nên báo khách thế nào; message chỉ dùng để ghi log. */
export class GeminiError extends Error {
  /**
   * @param {'timeout' | 'busy' | 'blocked' | 'failed'} kind
   * @param {string} message
   */
  constructor(kind, message) {
    super(message);
    this.name = 'GeminiError';
    this.kind = kind;
  }
}

/**
 * Client gọi Gemini API (`models.generateContent`). API key chỉ nằm ở header phía server, không đưa vào URL
 * hay message lỗi để không lọt vào log.
 *
 * @param {object} options
 * @param {string} options.apiKey
 * @param {string} options.model Cần Gemini 3 trở lên vì dùng `thinkingLevel`
 * @param {number} [options.timeoutMs] Tổng thời gian chờ, tính cả lần gọi lại
 * @param {number} [options.retryDelayMs] Thời gian nghỉ trước khi gọi lại một lần khi Gemini trả 503
 * @param {typeof fetch} [options.fetch] Thay thế trong test
 */
export function createGeminiClient({
  apiKey,
  model,
  timeoutMs = 20_000,
  retryDelayMs = 1000,
  fetch = globalThis.fetch,
}) {
  const url = `${GEMINI_API_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`;

  return {
    /**
     * @param {object} input
     * @param {string} input.systemInstruction
     * @param {Array<{ role: 'user' | 'model', parts: Array<{ text: string }> }>} input.contents
     * @returns {Promise<string>} Câu trả lời dạng văn bản
     */
    async generateText({ systemInstruction, contents }) {
      const signal = AbortSignal.timeout(timeoutMs);
      const request = {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          // Token suy luận cũng tính vào maxOutputTokens nên để dư so với độ dài câu trả lời mong muốn.
          generationConfig: { maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: 'LOW' } },
        }),
        signal,
      };

      let res;
      let body;
      try {
        res = await fetch(url, request);
        if (res.status === 503) {
          // Gemini hay quá tải trong chốc lát. Không gọi lại khi 429 vì chỉ tốn thêm hạn mức.
          await res.body?.cancel();
          await delay(retryDelayMs, undefined, { signal });
          res = await fetch(url, request);
        }
        body = await res.json().catch((err) => {
          if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw err;
          return null;
        });
      } catch (err) {
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
          throw new GeminiError('timeout', `Gemini không phản hồi trong ${timeoutMs} ms`);
        }
        throw new GeminiError('failed', `Không kết nối được Gemini (${err?.cause?.code ?? err?.name ?? 'unknown'})`);
      }

      if (!res.ok) {
        const kind = res.status === 429 || res.status === 503 ? 'busy' : 'failed';
        throw new GeminiError(kind, `Gemini trả HTTP ${res.status} (${body?.error?.status ?? 'unknown'})`);
      }

      const candidate = body?.candidates?.[0];
      const blockReason = body?.promptFeedback?.blockReason;
      if (blockReason || BLOCKED_FINISH_REASONS.has(candidate?.finishReason)) {
        throw new GeminiError('blocked', `Gemini chặn nội dung (${blockReason ?? candidate.finishReason})`);
      }

      const text = (candidate?.content?.parts ?? [])
        .filter((part) => !part.thought && typeof part.text === 'string')
        .map((part) => part.text)
        .join('')
        .trim();
      if (!text) {
        throw new GeminiError(
          'failed',
          `Gemini không trả văn bản (${candidate?.finishReason ?? 'không có candidate'})`,
        );
      }
      return candidate.finishReason === 'MAX_TOKENS' ? `${text}...` : text;
    },
  };
}
