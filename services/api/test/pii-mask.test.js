import { describe, expect, it } from 'vitest';
import { maskEmail, maskPhone } from '../src/modules/bookings/pii-mask.js';

describe('maskEmail (#40)', () => {
  it('che email thông thường giữ 2 ký tự đầu, 1 ký tự cuối và hậu tố tên miền', () => {
    expect(maskEmail('nguyenvanan@example.com')).toBe('ng***n@e***.com');
  });

  it('trim khoảng trắng hai đầu và giữ đủ tên miền nhiều cấp', () => {
    expect(maskEmail('  sinhvien@hcmus.edu.vn  ')).toBe('si***n@h***.edu.vn');
  });

  it('xử lý an toàn email có phần tên rất ngắn (1, 2, 3 ký tự)', () => {
    expect(maskEmail('a@example.com')).toBe('*@e***.com');
    expect(maskEmail('an@example.com')).toBe('a*@e***.com');
    expect(maskEmail('anh@example.com')).toBe('a**@e***.com');
  });

  it('xử lý an toàn tên miền không có dấu chấm', () => {
    expect(maskEmail('tester@localhost')).toBe('te***r@l***');
  });

  it('xử lý chuỗi không phải email hợp lệ, rỗng hoặc không phải string', () => {
    expect(maskEmail('khongcoacong')).toBe('k***g');
    expect(maskEmail('ab')).toBe('**');
    expect(maskEmail('   ')).toBe('');
    expect(maskEmail(null)).toBe('');
    expect(maskEmail(undefined)).toBe('');
  });
});

describe('maskPhone (#40)', () => {
  it('che số điện thoại Việt Nam 10 chữ số giữ 3 số đầu và 3 số cuối', () => {
    expect(maskPhone('0901234567')).toBe('090****567');
  });

  it('che số điện thoại có mã quốc gia +84 và bỏ khoảng trắng', () => {
    expect(maskPhone(' +84 901 234 567 ')).toBe('+84******567');
  });

  it('che an toàn số điện thoại ngắn (5-6 ký tự và <= 4 ký tự)', () => {
    expect(maskPhone('123456')).toBe('1****6');
    expect(maskPhone('12345')).toBe('1***5');
    expect(maskPhone('1234')).toBe('****');
  });

  it('trả null khi null, undefined, rỗng hoặc sai kiểu', () => {
    expect(maskPhone(null)).toBeNull();
    expect(maskPhone(undefined)).toBeNull();
    expect(maskPhone('   ')).toBeNull();
    expect(maskPhone(901234567)).toBeNull();
  });
});
