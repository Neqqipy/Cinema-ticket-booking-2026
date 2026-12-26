import { describe, expect, it } from 'vitest';
import { REDACTED, createLogger, sanitizeUrl } from '../src/logger.js';
import { createCapturingLogger } from './helpers.js';

describe('createLogger', () => {
  it('ghi JSON một dòng có service, level dạng chữ và time ISO 8601', () => {
    const { logger, lines } = createCapturingLogger('api');
    logger.info({ bookingId: 42 }, 'đặt vé thành công');

    const [line] = lines();
    expect(line).toMatchObject({ service: 'api', level: 'info', bookingId: 42, msg: 'đặt vé thành công' });
    expect(new Date(line.time).toISOString()).toBe(line.time);
  });

  it('bắt buộc truyền tên dịch vụ', () => {
    expect(() => createLogger()).toThrow(TypeError);
  });

  it('che authorization, cookie, x-api-key, set-cookie trong header request/response', () => {
    const { logger, lines } = createCapturingLogger();
    logger.info({
      req: {
        headers: { authorization: 'Bearer jwt.secret', cookie: 'rt=refresh-secret', 'x-api-key': 'internal-key' },
      },
      res: { headers: { 'set-cookie': ['rt=refresh-secret; HttpOnly'] } },
    });

    const [line] = lines();
    expect(line.req.headers).toEqual({ authorization: REDACTED, cookie: REDACTED, 'x-api-key': REDACTED });
    expect(line.res.headers['set-cookie']).toBe(REDACTED);
  });

  it('che password, token, accessToken, refreshToken ở gốc và trong object lồng nhau', () => {
    const { logger, raw, lines } = createCapturingLogger();
    logger.info({
      password: 'p1',
      token: 't1',
      body: { email: 'a@b.vn', password: 'p2' },
      result: { session: { accessToken: 'a3', refreshToken: 'r3' } },
      err: { config: { headers: { Authorization: 'Bearer deep', 'X-Api-Key': 'k4' } } },
    });

    const [line] = lines();
    expect(line).toMatchObject({ password: REDACTED, token: REDACTED, body: { email: 'a@b.vn', password: REDACTED } });
    expect(line.result.session).toEqual({ accessToken: REDACTED, refreshToken: REDACTED });
    expect(line.err.config.headers).toEqual({ Authorization: REDACTED, 'X-Api-Key': REDACTED });
    for (const secret of ['p1', 't1', 'p2', 'a3', 'r3', 'Bearer deep', 'k4']) {
      expect(raw[0]).not.toContain(secret);
    }
  });

  it('không ghi gì khi level là silent', () => {
    const { logger, raw } = createCapturingLogger('svc', 'silent');
    logger.error('không xuất hiện');
    expect(raw).toHaveLength(0);
  });
});

describe('sanitizeUrl', () => {
  it.each([
    ['/health', '/health'],
    ['/movies?page=2&q=abc', '/movies?page=2&q=abc'],
    ['/verify?token=abc123', `/verify?token=${REDACTED}`],
    ['/cb?a=1&Access_Token=xyz&b=2', `/cb?a=1&Access_Token=${REDACTED}&b=2`],
    ['/x?pass%77ord=s3cret', `/x?pass%77ord=${REDACTED}`],
    ['/x?api_key', `/x?api_key=${REDACTED}`],
    ['/bookings?holdToken=abc123', `/bookings?holdToken=${REDACTED}`],
    ['/api/v1/holds/abc123?showtimeId=1', `/api/v1/holds/${REDACTED}?showtimeId=1`],
    ['/api/v1/holds', '/api/v1/holds'],
  ])('%s → %s', (input, expected) => {
    expect(sanitizeUrl(input)).toBe(expected);
  });

  it('giữ nguyên giá trị không phải chuỗi', () => {
    expect(sanitizeUrl(undefined)).toBeUndefined();
  });
});
