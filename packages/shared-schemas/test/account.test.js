import { describe, expect, it } from 'vitest';
import {
  AVATAR_MAX_LENGTH,
  changePasswordBodySchema,
  deleteAccountBodySchema,
  phoneSchema,
  updateAvatarBodySchema,
  updateProfileBodySchema,
} from '../src/auth.js';
import { BookingCustomerInputSchema } from '../src/bookings.js';

const dataUrl = (type, bytes) => `data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`;
const JPEG = dataUrl('jpeg', [0xff, 0xd8, 0xff, 0xe0, 0, 16]);

describe('phoneSchema', () => {
  it.each([
    ['0789441629', '0789441629'],
    ['0789 441 629', '0789441629'],
    ['(0789) 441-629', '0789441629'],
    ['+84 789 441 629', '0789441629'],
    ['+84\u00a0789\u00a0441\u00a0629', '0789441629'],
    ['84789441629', '0789441629'],
    ['0084 789 441 629', '0789441629'],
    ['+84 0789 441 629', '0789441629'],
    ['+84 +84 789 441 629', '0789441629'],
    ['+84 84 0789441629', '0789441629'],
    // 084 là đầu số di động thật, không phải mã quốc gia bị lặp.
    ['+84 841 234 567', '0841234567'],
    ['0841234567', '0841234567'],
    ['02838123456', '02838123456'],
  ])('đổi %j thành %j', (input, expected) => {
    expect(phoneSchema.parse(input)).toBe(expected);
  });

  it.each(['12345', '--------', '+1 202 555 0123', '0789 441 62a', '+84', '789441629'])('từ chối %j', (input) => {
    expect(phoneSchema.safeParse(input).success).toBe(false);
  });

  it('áp dụng cho cả form hồ sơ và form đặt vé', () => {
    expect(updateProfileBodySchema.parse({ phone: '+84 789 441 629' })).toEqual({ phone: '0789441629' });
    expect(
      BookingCustomerInputSchema.parse({ name: 'An An', email: 'an@example.com', phone: '+84 789 441 629' }).phone,
    ).toBe('0789441629');
  });
});

describe('updateAvatarBodySchema', () => {
  it('nhận ảnh JPEG, PNG, WebP đúng chữ ký file', () => {
    const png = dataUrl('png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const webp = dataUrl(
      'webp',
      Buffer.concat([Buffer.from('RIFF'), Buffer.from([200, 1, 7, 0]), Buffer.from('WEBPVP8 ')]),
    );
    for (const image of [JPEG, png, webp]) expect(updateAvatarBodySchema.safeParse({ image }).success).toBe(true);
  });

  it.each([
    ['SVG', 'data:image/svg+xml;base64,PHN2Zz4='],
    ['nội dung không phải ảnh', dataUrl('png', Buffer.from('<script>alert(1)</script>'))],
    ['đường dẫn ngoài', 'https://example.com/a.png'],
    ['ảnh quá lớn', JPEG + 'A'.repeat(AVATAR_MAX_LENGTH)],
  ])('từ chối %s', (_label, image) => {
    expect(updateAvatarBodySchema.safeParse({ image }).success).toBe(false);
  });
});

it('đổi mật khẩu và xóa tài khoản đều bắt buộc xác nhận lại', () => {
  expect(changePasswordBodySchema.safeParse({ newPassword: 'MatKhauMoi1' }).success).toBe(false);
  expect(changePasswordBodySchema.safeParse({ googleCode: 'c', newPassword: 'MatKhauMoi1' }).success).toBe(true);
  expect(changePasswordBodySchema.safeParse({ currentPassword: 'x', newPassword: 'yeu' }).success).toBe(false);
  expect(deleteAccountBodySchema.safeParse({}).success).toBe(false);
  expect(deleteAccountBodySchema.safeParse({ password: 'x' }).success).toBe(true);
});
