/**
 * Tiện ích thuần JS cho trang Tra cứu vé khách vãng lai (Issue #40).
 * Không import `zod` để giữ bundle SPA nhẹ (<= 250 KB gzip).
 */

export const BOOKING_CODE_PATTERN = /^[A-Z0-9-]{3,32}$/;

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
 * Kiểm tra sơ bộ mã đặt chỗ phía client trước khi gọi API.
 *
 * @param {unknown} raw
 * @returns {{ valid: true, bookingCode: string } | { valid: false, message: string }}
 */
export function validateBookingCodeInput(raw) {
  const bookingCode = normalizeBookingCodeInput(raw);
  if (!bookingCode) {
    return { valid: false, message: 'Vui lòng nhập mã đặt chỗ để tra cứu vé' };
  }
  if (bookingCode.length < 3 || bookingCode.length > 32) {
    return { valid: false, message: 'Mã đặt chỗ phải có từ 3 đến 32 ký tự' };
  }
  if (!BOOKING_CODE_PATTERN.test(bookingCode)) {
    return {
      valid: false,
      message: 'Mã đặt chỗ chỉ gồm chữ in hoa, chữ số và dấu gạch ngang (ví dụ: CVN-ABCD2345)',
    };
  }
  return { valid: true, bookingCode };
}

const BOOKING_STATUS_META = Object.freeze({
  confirmed: {
    label: 'Đã xác nhận',
    description: 'Vé hợp lệ và sẵn sàng để xuất trình tại quầy soát vé.',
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
