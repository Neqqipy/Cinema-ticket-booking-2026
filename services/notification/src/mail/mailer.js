import nodemailer from 'nodemailer';

/**
 * Tạo mailer dùng Nodemailer SMTP. Khi chạy local/Docker, SMTP trỏ tới Mailpit (không cần TLS, không đăng nhập).
 *
 * @param {object} options
 * @param {string} options.host Máy chủ SMTP (`SMTP_HOST`)
 * @param {number} options.port Cổng SMTP (`SMTP_PORT`)
 * @param {string} options.from Người gửi mặc định (`MAIL_FROM`), ví dụ `"CinemaVN <no-reply@cinemavn.demo>"`
 * @param {object} [options.transport] Transport Nodemailer thay thế (dùng trong test)
 */
export function createMailer({ host, port, from, transport }) {
  const transporter =
    transport ??
    nodemailer.createTransport({
      host,
      port,
      // Cổng 465 dùng TLS ngay từ đầu; các cổng khác (Mailpit 1025) để Nodemailer tự STARTTLS nếu máy chủ hỗ trợ.
      secure: port === 465,
      connectionTimeout: 10_000,
      greetingTimeout: 5_000,
      socketTimeout: 15_000,
    });

  return {
    /**
     * Gửi một email; ném lỗi khi máy chủ SMTP từ chối hoặc không kết nối được.
     *
     * @param {{ to: string, subject: string, html: string, text: string }} message
     * @returns {Promise<{ messageId: string }>}
     */
    async send({ to, subject, html, text }) {
      const info = await transporter.sendMail({ from, to, subject, html, text });
      return { messageId: info.messageId };
    },

    /** Đóng kết nối SMTP (gọi khi tắt dịch vụ). */
    close() {
      transporter.close?.();
    },
  };
}
