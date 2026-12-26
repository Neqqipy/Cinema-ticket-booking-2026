import nodemailer from 'nodemailer';

/**
 * Tạo mailer dùng Nodemailer SMTP. Khi chạy local/Docker, SMTP trỏ tới Mailpit (không cần TLS, không đăng nhập);
 * trên Cloud dùng SMTP có đăng nhập qua `user`/`pass`, hoặc truyền `transport` Gmail API (`gmail-transport.js`).
 *
 * @param {object} options
 * @param {string} options.host Máy chủ SMTP (`SMTP_HOST`)
 * @param {number} options.port Cổng SMTP (`SMTP_PORT`)
 * @param {string} options.from Người gửi mặc định (`MAIL_FROM`), ví dụ `"CinemaVN <no-reply@cinemavn.demo>"`
 * @param {boolean} [options.secure] TLS ngay từ đầu (`SMTP_SECURE`); mặc định chỉ bật với cổng 465
 * @param {string} [options.user] Tài khoản SMTP (`SMTP_USER`); bỏ trống thì không đăng nhập
 * @param {string} [options.pass] Mật khẩu SMTP (`SMTP_PASS`)
 * @param {object} [options.transport] Transport thay thế SMTP (Gmail API, hoặc transport giả trong test)
 */
export function createMailer({ host, port, from, secure, user, pass, transport }) {
  const transporter =
    transport ??
    nodemailer.createTransport({
      host,
      port,
      // Cổng 465 dùng TLS ngay từ đầu; các cổng khác (Mailpit 1025, SMTP Cloud 2525) để Nodemailer tự STARTTLS nếu máy chủ hỗ trợ.
      secure: secure || port === 465,
      ...(user ? { auth: { user, pass } } : {}),
      connectionTimeout: 10_000,
      greetingTimeout: 5_000,
      socketTimeout: 15_000,
    });

  return {
    /**
     * Gửi một email; ném lỗi khi máy chủ SMTP từ chối hoặc không kết nối được.
     *
     * @param {{ to: string, subject: string, html: string, text: string, attachments?: object[] }} message
     * @returns {Promise<{ messageId: string }>}
     */
    async send({ to, subject, html, text, attachments }) {
      const info = await transporter.sendMail({ from, to, subject, html, text, attachments });
      return { messageId: info.messageId };
    },

    /** Đóng kết nối SMTP (gọi khi tắt dịch vụ). */
    close() {
      transporter.close?.();
    },
  };
}
