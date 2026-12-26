import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { requestLogger } from '../src/http-logger.js';
import { REDACTED } from '../src/logger.js';
import { getLogger, getRequestId, resolveRequestId } from '../src/request-context.js';
import { createCapturingLogger } from './helpers.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function buildApp() {
  const capture = createCapturingLogger('api');
  const app = express();
  app.use(requestLogger({ logger: capture.logger }));
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/context', async (_req, res) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    getLogger().info('xử lý sau await');
    res.json({ requestId: getRequestId() });
  });
  app.get('/boom', () => {
    throw new Error('lỗi giả lập');
  });
  return { app, capture };
}

/** pino-http ghi log khi response `finish`, có thể muộn hơn lúc Supertest nhận xong phản hồi. */
const waitForLines = (capture, count) => vi.waitFor(() => expect(capture.raw.length).toBeGreaterThanOrEqual(count));

describe('resolveRequestId', () => {
  it('dùng lại mã hợp lệ', () => {
    expect(resolveRequestId('web-1700000000.abc:01')).toBe('web-1700000000.abc:01');
    expect(resolveRequestId(['first-id', 'second-id'])).toBe('first-id');
  });

  it.each([undefined, '', 'có dấu', 'a\nfake log line', 'x'.repeat(129)])('sinh UUID mới khi nhận %j', (value) => {
    expect(resolveRequestId(value)).toMatch(UUID);
  });
});

describe('requestLogger', () => {
  it('sinh x-request-id, trả trong header phản hồi và ghi log JSON kèm requestId', async () => {
    const { app, capture } = buildApp();
    const res = await request(app).get('/context?token=abc').set('Authorization', 'Bearer jwt.secret');

    const requestId = res.headers['x-request-id'];
    expect(requestId).toMatch(UUID);
    expect(res.body).toEqual({ requestId });

    await waitForLines(capture, 2);
    const [handlerLine, completedLine] = capture.lines();
    expect(handlerLine).toMatchObject({ service: 'api', requestId, msg: 'xử lý sau await' });
    expect(completedLine).toMatchObject({ level: 'info', requestId, res: { statusCode: 200 } });
    expect(completedLine.req).toMatchObject({ method: 'GET', url: `/context?token=${REDACTED}` });
    expect(completedLine.req.headers.authorization).toBe(REDACTED);
    expect(capture.raw.join('')).not.toMatch(/jwt\.secret|token=abc/);
  });

  it('che mã phiên giữ ghế trong header X-Hold-Token, query và đường dẫn /holds/:holdToken', async () => {
    const { app, capture } = buildApp();
    await request(app).get('/holds/hold-secret-1?holdToken=hold-secret-2').set('X-Hold-Token', 'hold-secret-3');

    await waitForLines(capture, 1);
    expect(capture.lines()[0].req.headers['x-hold-token']).toBe(REDACTED);
    expect(capture.raw.join('')).not.toContain('hold-secret');
  });

  it('dùng lại x-request-id hợp lệ do client gửi lên', async () => {
    const { app, capture } = buildApp();
    const res = await request(app).get('/context').set('x-request-id', 'trace-from-web-01');

    expect(res.headers['x-request-id']).toBe('trace-from-web-01');
    await waitForLines(capture, 2);
    expect(capture.lines().every((line) => line.requestId === 'trace-from-web-01')).toBe(true);
  });

  it('thay mã độc hại bằng UUID mới', async () => {
    const { app } = buildApp();
    const res = await request(app).get('/context').set('x-request-id', '<script>alert(1)</script>');

    expect(res.headers['x-request-id']).toMatch(UUID);
  });

  it('không ghi log tự động cho /health nhưng vẫn trả x-request-id', async () => {
    const { app, capture } = buildApp();
    const res = await request(app).get('/health');

    expect(res.headers['x-request-id']).toMatch(UUID);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(capture.raw).toHaveLength(0);
  });

  it('ghi mức warn cho 4xx và error cho 5xx', async () => {
    const { app, capture } = buildApp();
    await request(app).get('/khong-ton-tai').expect(404);
    await request(app).get('/boom').expect(500);

    await waitForLines(capture, 2);
    expect(capture.lines().map((line) => [line.level, line.res.statusCode])).toEqual([
      ['warn', 404],
      ['error', 500],
    ]);
  });

  it('bắt buộc truyền logger', () => {
    expect(() => requestLogger({})).toThrow(TypeError);
  });
});
