import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHttpClient, fetchWithRequestId } from '../src/http-client.js';
import { requestLogger } from '../src/http-logger.js';
import { runWithRequestContext } from '../src/request-context.js';
import { createCapturingLogger } from './helpers.js';

/**
 * Mô phỏng tiêu chí hoàn thành của Task #3: Core API nhận request rồi gọi sang Notification;
 * log JSON ở cả 2 dịch vụ phải có chung requestId và không lộ token/mật khẩu.
 */
describe('lan truyền x-request-id giữa các dịch vụ', () => {
  const notificationLogs = createCapturingLogger('notification');
  const apiLogs = createCapturingLogger('api');
  let notificationServer;
  let apiApp;

  beforeAll(async () => {
    const notification = express();
    notification.use(requestLogger({ logger: notificationLogs.logger }));
    notification.use(express.json());
    notification.post('/internal/emails', (req, res) => {
      req.log.info({ body: req.body }, 'nhận yêu cầu gửi email');
      res.status(202).json({ queued: true });
    });
    notificationServer = await new Promise((resolve) => {
      const server = notification.listen(0, '127.0.0.1', () => resolve(server));
    });
    const notificationUrl = `http://127.0.0.1:${notificationServer.address().port}`;

    apiApp = express();
    apiApp.use(requestLogger({ logger: apiLogs.logger }));
    apiApp.post('/api/v1/auth/register', async (req, res) => {
      req.log.info('gọi Notification gửi email xác thực');
      const upstream = await fetchWithRequestId(`${notificationUrl}/internal/emails`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': 'internal-api-key-secret' },
        body: JSON.stringify({ to: 'khach@cinemavn.demo', password: 'Mat-khau-123', token: 'verify-token-xyz' }),
      });
      res.status(201).json({ notification: upstream.status });
    });
  });

  afterAll(() => new Promise((resolve) => notificationServer.close(resolve)));

  it('log của api và notification có chung requestId, không in lộ bí mật', async () => {
    const res = await request(apiApp)
      .post('/api/v1/auth/register')
      .set('x-request-id', 'e2e-trace-0001')
      .set('Authorization', 'Bearer user.jwt.secret');

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ notification: 202 });
    expect(res.headers['x-request-id']).toBe('e2e-trace-0001');

    await vi.waitFor(() => {
      expect(apiLogs.raw).toHaveLength(2);
      expect(notificationLogs.raw).toHaveLength(2);
    });

    const allLines = [...apiLogs.lines(), ...notificationLogs.lines()];
    expect(allLines.map((line) => [line.service, line.requestId])).toEqual([
      ['api', 'e2e-trace-0001'],
      ['api', 'e2e-trace-0001'],
      ['notification', 'e2e-trace-0001'],
      ['notification', 'e2e-trace-0001'],
    ]);

    const [bodyLine, completedLine] = notificationLogs.lines();
    expect(bodyLine.body).toEqual({ to: 'khach@cinemavn.demo', password: '[REDACTED]', token: '[REDACTED]' });
    expect(completedLine.req.headers['x-api-key']).toBe('[REDACTED]');

    const everything = [...apiLogs.raw, ...notificationLogs.raw].join('');
    for (const secret of ['user.jwt.secret', 'internal-api-key-secret', 'Mat-khau-123', 'verify-token-xyz']) {
      expect(everything).not.toContain(secret);
    }
  });
});

describe('createHttpClient', () => {
  const okFetch = () => vi.fn(async () => new Response(null, { status: 204 }));
  const sentHeaders = (fetchMock) => fetchMock.mock.calls[0][1].headers;

  it('không thêm header khi gọi ngoài ngữ cảnh request', async () => {
    const fetchMock = okFetch();
    await createHttpClient({ fetch: fetchMock })('http://payment/health');
    expect(sentHeaders(fetchMock).has('x-request-id')).toBe(false);
  });

  it('tự thêm x-request-id của request hiện tại và giữ các header khác', async () => {
    const fetchMock = okFetch();
    const client = createHttpClient({ fetch: fetchMock });
    await runWithRequestContext({ requestId: 'ctx-123' }, () =>
      client('http://payment/x', { headers: { accept: 'application/json' } }),
    );
    expect(sentHeaders(fetchMock).get('x-request-id')).toBe('ctx-123');
    expect(sentHeaders(fetchMock).get('accept')).toBe('application/json');
  });

  it('giữ nguyên x-request-id do người gọi tự đặt', async () => {
    const fetchMock = okFetch();
    const client = createHttpClient({ fetch: fetchMock });
    await runWithRequestContext({ requestId: 'ctx-123' }, () =>
      client('http://payment/x', { headers: { 'X-Request-Id': 'manual-id' } }),
    );
    expect(sentHeaders(fetchMock).get('x-request-id')).toBe('manual-id');
  });

  it('đọc header từ đối tượng Request khi không truyền init.headers', async () => {
    const fetchMock = okFetch();
    const client = createHttpClient({ fetch: fetchMock });
    await runWithRequestContext({ requestId: 'ctx-456' }, () =>
      client(new Request('http://payment/x', { headers: { accept: 'text/plain' } })),
    );
    expect(sentHeaders(fetchMock).get('accept')).toBe('text/plain');
    expect(sentHeaders(fetchMock).get('x-request-id')).toBe('ctx-456');
  });
});
