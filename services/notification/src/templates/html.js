const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escape chuỗi trước khi chèn vào HTML (nội dung thẻ lẫn giá trị thuộc tính trong dấu nháy).
 * Mọi dữ liệu đến từ người dùng (họ tên, URL...) phải đi qua hàm này để chống XSS trong email.
 */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/**
 * Tagged template tự escape mọi giá trị chèn vào; giá trị đã bọc bằng `safe()` giữ nguyên.
 * (Cố ý không đặt tên `html` để Prettier không định dạng lại mã HTML của email.)
 *
 * @example markup`<p>Xin chào ${fullName}</p>`
 */
export function markup(strings, ...values) {
  return strings.reduce((out, chunk, i) => {
    if (i === 0) return chunk;
    const value = values[i - 1];
    return out + (value instanceof SafeHtml ? value.value : escapeHtml(value)) + chunk;
  }, '');
}

class SafeHtml {
  constructor(value) {
    this.value = value;
  }
}

/** Đánh dấu một đoạn HTML do chính mã nguồn dựng (đã escape) để `markup` không escape lần nữa. */
export function safe(value) {
  return new SafeHtml(value);
}

/**
 * Khung HTML chung cho email (inline CSS vì đa số trình đọc mail bỏ thẻ `<style>`).
 *
 * @param {{ title: string, preheader: string, body: string }} parts `body` là HTML đã dựng bằng `markup`
 */
export function layout({ title, preheader, body }) {
  return markup`<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
<div style="display:none;max-height:0;overflow:hidden;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 0;">
<tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:8px;">
<tr><td style="padding:24px 32px;background:#b91c1c;border-radius:8px 8px 0 0;color:#ffffff;font-size:20px;font-weight:bold;">CinemaVN</td></tr>
<tr><td style="padding:32px;font-size:15px;line-height:1.6;">${safe(body)}</td></tr>
<tr><td style="padding:16px 32px;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a;">Đây là email tự động từ hệ thống đặt vé CinemaVN, vui lòng không trả lời email này.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
