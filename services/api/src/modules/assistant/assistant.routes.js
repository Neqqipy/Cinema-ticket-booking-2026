import { Router } from 'express';
import {
  ASSISTANT_RATE_LIMIT_MAX,
  ASSISTANT_RATE_LIMIT_WINDOW_MS,
  AssistantChatBodySchema,
} from '@cinema/shared-schemas/assistant';
import { createRateLimiter } from '../../http/rate-limit.js';
import { validateBody } from '../../http/validate.js';

/**
 * Router trợ lý ảo `/api/v1/assistant` (Issue #119), công khai cho cả khách chưa đăng nhập.
 * Mỗi câu hỏi tốn hạn mức LLM nên có rate limit riêng theo IP, chặt hơn mức chung của API.
 *
 * @param {object} deps
 * @param {ReturnType<import('./assistant.service.js').createAssistantService>} deps.assistantService
 * @param {number} [deps.rateLimitMax]
 * @param {number} [deps.rateLimitWindowMs]
 */
export function createAssistantRouter({
  assistantService,
  rateLimitMax = ASSISTANT_RATE_LIMIT_MAX,
  rateLimitWindowMs = ASSISTANT_RATE_LIMIT_WINDOW_MS,
}) {
  const router = Router();
  const chatRateLimiter = createRateLimiter({
    max: rateLimitMax,
    windowMs: rateLimitWindowMs,
    code: 'ASSISTANT_RATE_LIMITED',
    message: 'Bạn hỏi hơi nhanh, vui lòng chờ một chút rồi thử lại nhé',
  });

  router.post('/chat', chatRateLimiter, validateBody(AssistantChatBodySchema), async (req, res) => {
    const data = await assistantService.chat(req.body);
    res.set('Cache-Control', 'no-store');
    res.json({ data });
  });

  return router;
}
