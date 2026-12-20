import { layout, markup } from './html.js';

export const EMAIL_VERIFICATION_SUBJECT = 'Xác thực địa chỉ email tài khoản CinemaVN';

/**
 * Dựng email xác thực tài khoản (HTML + bản text thuần cho trình đọc mail không hiển thị HTML).
 * `fullName` và `verifyUrl` đều được escape; `verifyUrl` đã được schema giới hạn ở http(s).
 *
 * @param {{ fullName: string, verifyUrl: string }} data
 * @returns {{ subject: string, html: string, text: string }}
 */
export function renderEmailVerification({ fullName, verifyUrl }) {
  const body = markup`<p style="margin:0 0 16px;">Xin chào <strong>${fullName}</strong>,</p>
<p style="margin:0 0 16px;">Cảm ơn bạn đã đăng ký tài khoản CinemaVN. Vui lòng bấm nút bên dưới để xác thực địa chỉ email và kích hoạt tài khoản.</p>
<p style="margin:24px 0;text-align:center;">
<a href="${verifyUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;background:#b91c1c;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;">Xác thực email</a>
</p>
<p style="margin:0 0 8px;">Nếu nút không hoạt động, hãy sao chép liên kết sau vào trình duyệt:</p>
<p style="margin:0 0 16px;word-break:break-all;"><a href="${verifyUrl}" target="_blank" rel="noopener noreferrer" style="color:#b91c1c;">${verifyUrl}</a></p>
<p style="margin:0;color:#71717a;">Liên kết chỉ dùng được một lần và có thời hạn. Nếu bạn không đăng ký tài khoản, hãy bỏ qua email này.</p>`;

  const text = [
    `Xin chào ${fullName},`,
    '',
    'Cảm ơn bạn đã đăng ký tài khoản CinemaVN. Mở liên kết sau để xác thực địa chỉ email và kích hoạt tài khoản:',
    verifyUrl,
    '',
    'Liên kết chỉ dùng được một lần và có thời hạn. Nếu bạn không đăng ký tài khoản, hãy bỏ qua email này.',
  ].join('\n');

  return {
    subject: EMAIL_VERIFICATION_SUBJECT,
    html: layout({
      title: EMAIL_VERIFICATION_SUBJECT,
      preheader: 'Bấm liên kết để kích hoạt tài khoản CinemaVN',
      body,
    }),
    text,
  };
}
