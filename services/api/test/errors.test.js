import { describe, expect, it, vi } from 'vitest';
import { errorHandler, HttpError } from '../src/http/errors.js';

describe('errorHandler', () => {
  it('giao lỗi cho handler mặc định của Express khi response đã gửi header', () => {
    const err = new HttpError(409, 'EMAIL_ALREADY_EXISTS', 'Email này đã được đăng ký');
    const res = { headersSent: true, status: vi.fn(), json: vi.fn() };
    const next = vi.fn();

    errorHandler(err, {}, res, next);

    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});
