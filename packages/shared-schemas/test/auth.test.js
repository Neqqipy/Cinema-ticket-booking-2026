import { describe, expect, it } from 'vitest';
import { registerBodySchema, verifyEmailBodySchema } from '../src/auth.js';

const valid = { email: 'an@example.com', password: 'MatKhau123', fullName: 'Nguyễn An' };

const fieldsOf = (result) => result.error.issues.map((issue) => issue.path.join('.'));

describe('registerBodySchema', () => {
  it('chuẩn hóa email, trim họ tên và bỏ trường lạ như role', () => {
    const data = registerBodySchema.parse({
      ...valid,
      email: '  An@Example.COM ',
      fullName: '  Nguyễn An ',
      role: 'admin',
    });

    expect(data).toEqual({ email: 'an@example.com', password: 'MatKhau123', fullName: 'Nguyễn An' });
  });

  it('nhận số điện thoại Việt Nam dạng 0… hoặc +84…', () => {
    expect(registerBodySchema.safeParse({ ...valid, phone: '0912345678' }).success).toBe(true);
    expect(registerBodySchema.safeParse({ ...valid, phone: '+84912345678' }).success).toBe(true);
    expect(fieldsOf(registerBodySchema.safeParse({ ...valid, phone: '12345' }))).toEqual(['phone']);
  });

  it.each(['', '   '])('coi số điện thoại rỗng %j như không nhập (ô trống của form)', (phone) => {
    const data = registerBodySchema.parse({ ...valid, phone });

    expect(data).toEqual(valid);
    expect(data.phone).toBeUndefined();
  });

  it.each([
    ['quá ngắn', 'Ab1'],
    ['không có chữ số', 'MatKhauDai'],
    ['không có chữ cái', '12345678'],
    ['vượt 72 byte của bcrypt', `a1${'ệ'.repeat(30)}`],
  ])('từ chối mật khẩu %s', (_label, password) => {
    expect(fieldsOf(registerBodySchema.safeParse({ ...valid, password }))).toEqual(['password']);
  });

  it('báo thiếu đủ các trường bắt buộc', () => {
    expect(fieldsOf(registerBodySchema.safeParse({}))).toEqual(['email', 'password', 'fullName']);
  });

  it('từ chối email sai định dạng', () => {
    expect(fieldsOf(registerBodySchema.safeParse({ ...valid, email: 'an@' }))).toEqual(['email']);
  });
});

describe('verifyEmailBodySchema', () => {
  it('trim token và từ chối token rỗng', () => {
    expect(verifyEmailBodySchema.parse({ token: ' abc ' })).toEqual({ token: 'abc' });
    expect(verifyEmailBodySchema.safeParse({ token: '   ' }).success).toBe(false);
  });
});
