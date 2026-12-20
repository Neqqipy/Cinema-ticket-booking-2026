import { describe, expect, it } from 'vitest';
import { URL_MAX_LENGTH, emailVerificationBodySchema } from '../src/notification.js';

const valid = {
  to: 'an@example.com',
  fullName: 'Nguyễn An',
  verifyUrl: 'http://localhost:5173/verify-email?token=abc',
};

const fieldsOf = (result) => result.error.issues.map((issue) => issue.path.join('.'));

describe('emailVerificationBodySchema', () => {
  it('chuẩn hóa email, trim họ tên và bỏ trường lạ', () => {
    const data = emailVerificationBodySchema.parse({
      ...valid,
      to: ' An@Example.COM ',
      fullName: '  Nguyễn An ',
      html: '<b>chèn nội dung</b>',
    });

    expect(data).toEqual(valid);
  });

  it('báo lỗi từng trường khi thiếu dữ liệu', () => {
    expect(fieldsOf(emailVerificationBodySchema.safeParse({}))).toEqual(['to', 'fullName', 'verifyUrl']);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://example.com/verify',
    '/verify-email?token=abc',
    'khong phai url',
  ])('từ chối verifyUrl không phải URL http(s) tuyệt đối: %s', (verifyUrl) => {
    expect(fieldsOf(emailVerificationBodySchema.safeParse({ ...valid, verifyUrl }))).toEqual(['verifyUrl']);
  });

  it(`từ chối verifyUrl dài quá ${URL_MAX_LENGTH} ký tự`, () => {
    const verifyUrl = `https://example.com/verify-email?token=${'a'.repeat(URL_MAX_LENGTH)}`;

    expect(fieldsOf(emailVerificationBodySchema.safeParse({ ...valid, verifyUrl }))).toEqual(['verifyUrl']);
  });

  it('nhận URL https có cổng và query', () => {
    const verifyUrl = 'https://cinemavn.demo:8443/verify-email?token=abc&lang=vi';

    expect(emailVerificationBodySchema.parse({ ...valid, verifyUrl }).verifyUrl).toBe(verifyUrl);
  });
});
