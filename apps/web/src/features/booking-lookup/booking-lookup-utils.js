/**
 * Tiện ích thuần JS cho trang Tra cứu vé khách vãng lai (Issue #40).
 * Không import `zod` để giữ bundle SPA nhẹ (<= 250 KB gzip).
 */

export const BOOKING_CODE_PATTERN = /^[A-Z0-9-]{3,32}$/;
const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Chuẩn hóa mã đặt chỗ người dùng nhập (xóa khoảng trắng hai đầu, chuyển chữ in hoa).
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeBookingCodeInput(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase();
}

/**
 * Chuẩn hóa email đặt vé người dùng nhập (xóa khoảng trắng hai đầu, chuyển chữ thường).
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeEmailInput(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

/**
 * Kiểm tra sơ bộ mã đặt chỗ và email đặt vé phía client trước khi gọi API POST.
 *
 * @param {{ bookingCode: unknown, email: unknown }} input
 * @returns {{ valid: true, bookingCode: string, email: string } | { valid: false, field: 'bookingCode' | 'email', message: string }}
 */
export function validateLookupFormInput({ bookingCode: rawCode, email: rawEmail }) {
  const bookingCode = normalizeBookingCodeInput(rawCode);
  if (!bookingCode) {
    return { valid: false, field: 'bookingCode', message: 'Vui lòng nhập mã đặt chỗ để tra cứu vé' };
  }
  if (bookingCode.length > 64) {
    return { valid: false, field: 'bookingCode', message: 'Mã đặt chỗ không vượt quá 64 ký tự' };
  }

  const email = normalizeEmailInput(rawEmail);
  if (!email) {
    return { valid: false, field: 'email', message: 'Vui lòng nhập email đã dùng khi đặt vé' };
  }
  if (email.length > 254 || !SIMPLE_EMAIL_PATTERN.test(email)) {
    return { valid: false, field: 'email', message: 'Địa chỉ email không đúng định dạng' };
  }

  return { valid: true, bookingCode, email };
}

const BOOKING_STATUS_META = Object.freeze({
  confirmed: {
    label: 'Đã xác nhận',
    description: 'Vé hợp lệ và sẵn sàng để xuất trình mã QR tại quầy soát vé.',
    badgeClassName:
      'border-emerald-600/30 bg-emerald-600/15 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  pending_payment: {
    label: 'Chờ thanh toán',
    description: 'Đơn đặt vé chưa hoàn tất thanh toán. Vé chỉ có hiệu lực sau khi giao dịch thành công.',
    badgeClassName:
      'border-amber-600/30 bg-amber-500/15 text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300',
  },
  cancelled: {
    label: 'Đã hủy',
    description: 'Đơn đặt vé đã bị hủy và không còn hiệu lực sử dụng để vào rạp.',
    badgeClassName:
      'border-destructive/30 bg-destructive/15 text-destructive dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-300',
  },
  expired: {
    label: 'Đã hết hạn',
    description: 'Phiên thanh toán của đơn đặt vé đã hết hạn và ghế đã được giải phóng.',
    badgeClassName: 'border-border bg-secondary text-muted-foreground',
  },
});

/**
 * Trả về nhãn và kiểu hiển thị WCAG AA cho trạng thái đơn đặt vé.
 *
 * @param {string} status
 */
export function getBookingStatusMeta(status) {
  return (
    BOOKING_STATUS_META[status] ?? {
      label: status || 'Không xác định',
      description: 'Vui lòng liên hệ quầy hỗ trợ rạp nếu cần kiểm tra thêm.',
      badgeClassName: 'border-border bg-secondary text-foreground',
    }
  );
}
