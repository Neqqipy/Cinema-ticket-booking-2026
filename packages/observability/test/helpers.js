import { createLogger } from '../src/logger.js';

/** Logger ghi từng dòng JSON vào mảng `raw`; `lines()` trả về các dòng đã parse để kiểm tra nội dung log. */
export function createCapturingLogger(service = 'test-svc', level = 'info') {
  const raw = [];
  const destination = { write: (chunk) => raw.push(chunk) };
  const logger = createLogger({ service, level, destination });
  return {
    logger,
    raw,
    lines() {
      return raw.map((line) => JSON.parse(line));
    },
  };
}
