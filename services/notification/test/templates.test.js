import { describe, expect, it } from 'vitest';
import { escapeHtml, markup, safe } from '../src/templates/html.js';
import { EMAIL_VERIFICATION_SUBJECT, renderEmailVerification } from '../src/templates/email-verification.js';

describe('escapeHtml / markup', () => {
  it('escape đủ 5 ký tự đặc biệt của HTML', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });

  it('giữ nguyên chữ tiếng Việt có dấu', () => {
    expect(escapeHtml('Nguyễn Thị Ánh Dương')).toBe('Nguyễn Thị Ánh Dương');
  });

  it('markup`` tự escape giá trị chèn vào, trừ đoạn bọc safe()', () => {
    const name = '<b>An</b>';

    expect(markup`<p>${name}</p>${safe('<hr>')}`).toBe('<p>&lt;b&gt;An&lt;/b&gt;</p><hr>');
  });
});

describe('renderEmailVerification', () => {
  const verifyUrl = 'http://localhost:5173/verify-email?token=abc&lang=vi';

  it('dựng email tiếng Việt có tiêu đề, lời chào, nút và liên kết dự phòng', () => {
    const mail = renderEmailVerification({ fullName: 'Nguyễn An', verifyUrl });

    expect(mail.subject).toBe(EMAIL_VERIFICATION_SUBJECT);
    expect(mail.html).toMatch(/^<!DOCTYPE html>/);
    expect(mail.html).toContain('<html lang="vi">');
    expect(mail.html).toContain('Xin chào <strong>Nguyễn An</strong>');
    expect(mail.html).toContain('Xác thực email');
    // `&` trong query được escape thành `&amp;` (trình đọc mail giải mã lại khi mở liên kết).
    expect(mail.html.match(/href="http:\/\/localhost:5173\/verify-email\?token=abc&amp;lang=vi"/g)).toHaveLength(2);
    expect(mail.text).toContain('Xin chào Nguyễn An,');
    expect(mail.text).toContain(verifyUrl);
  });

  it('escape họ tên chứa mã HTML/JS, không để lọt thẻ <script> hay thuộc tính sự kiện', () => {
    const fullName = `<script>alert("xss")</script><img src=x onerror='alert(1)'>`;

    const mail = renderEmailVerification({ fullName, verifyUrl });

    expect(mail.html).not.toContain('<script>');
    expect(mail.html).not.toContain('<img');
    expect(mail.html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(mail.html).toContain('onerror=&#39;alert(1)&#39;');
  });

  it('escape dấu nháy trong URL để không thoát khỏi thuộc tính href', () => {
    const mail = renderEmailVerification({
      fullName: 'An',
      verifyUrl: 'http://localhost:5173/verify-email?token="onmouseover="alert(1)',
    });

    expect(mail.html).not.toContain('"onmouseover="');
    expect(mail.html).toContain('token=&quot;onmouseover=&quot;alert(1)');
  });
});
