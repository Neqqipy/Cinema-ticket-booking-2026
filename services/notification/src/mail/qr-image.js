import QRCode from 'qrcode';

/** Content-ID của ảnh QR; HTML tham chiếu bằng `src="cid:ticket-qr"`. */
export const TICKET_QR_CID = 'ticket-qr';

/**
 * Dựng ảnh PNG mã QR và bọc thành attachment inline (CID) cho Nodemailer.
 * Dùng CID thay cho data URI vì Gmail chặn ảnh data URI trong email.
 *
 * @param {string} qrPayload Payload đã ký HMAC do Core API gửi sang
 */
export async function createQrAttachment(qrPayload) {
  const content = await QRCode.toBuffer(qrPayload, {
    type: 'png',
    errorCorrectionLevel: 'M',
    // Viền trắng 4 ô theo chuẩn QR, cần cho máy quét khi email hiển thị ở nền tối.
    margin: 4,
    width: 480,
  });
  return {
    filename: 've-dien-tu-qr.png',
    content,
    contentType: 'image/png',
    contentDisposition: 'inline',
    cid: TICKET_QR_CID,
  };
}
