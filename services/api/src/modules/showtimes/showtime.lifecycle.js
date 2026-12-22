import { HttpError } from '../../http/errors.js';

/**
 * Bảng chuyển trạng thái hợp lệ cho vòng đời suất chiếu:
 * `draft -> on_sale -> started -> completed`, kèm nhánh hủy `draft/on_sale -> cancelled`.
 * `completed` và `cancelled` là trạng thái kết thúc (terminal), không thể chuyển tiếp hay chuyển ngược.
 */
export const SHOWTIME_ALLOWED_TRANSITIONS = Object.freeze({
  draft: Object.freeze(['on_sale', 'cancelled']),
  on_sale: Object.freeze(['started', 'cancelled']),
  started: Object.freeze(['completed']),
  completed: Object.freeze([]),
  cancelled: Object.freeze([]),
});

/**
 * Trả về danh sách trạng thái kế tiếp hợp lệ từ trạng thái hiện tại.
 *
 * @param {string} currentStatus
 * @returns {readonly string[]}
 */
export function getAllowedNextStatuses(currentStatus) {
  return SHOWTIME_ALLOWED_TRANSITIONS[currentStatus] ?? Object.freeze([]);
}

/**
 * Kiểm tra bước chuyển trạng thái `fromStatus -> toStatus` có hợp lệ hay không.
 *
 * @param {string} fromStatus
 * @param {string} toStatus
 * @returns {boolean}
 */
export function canTransitionShowtimeStatus(fromStatus, toStatus) {
  return getAllowedNextStatuses(fromStatus).includes(toStatus);
}

/**
 * Chặn chuyển trạng thái ngược, nhảy cóc, trùng trạng thái hoặc từ trạng thái kết thúc bằng lỗi `422`.
 *
 * @param {string} fromStatus
 * @param {string} toStatus
 */
export function assertValidShowtimeTransition(fromStatus, toStatus) {
  if (!canTransitionShowtimeStatus(fromStatus, toStatus)) {
    throw new HttpError(
      422,
      'INVALID_SHOWTIME_STATUS_TRANSITION',
      `Không thể chuyển trạng thái suất chiếu từ "${fromStatus}" sang "${toStatus}"`,
    );
  }
}

/**
 * Kiểm tra suất chiếu có đang mở bán vé (`on_sale`) hay không.
 *
 * @param {string | { status?: string } | null | undefined} showtimeOrStatus
 * @returns {boolean}
 */
export function isShowtimeBookable(showtimeOrStatus) {
  const status = typeof showtimeOrStatus === 'string' ? showtimeOrStatus : showtimeOrStatus?.status;
  return status === 'on_sale';
}

/**
 * Chặn giữ ghế hoặc tạo đơn đặt vé nếu suất chiếu không ở trạng thái `on_sale` (`422`).
 * Dùng làm nguồn kiểm tra thống nhất giữa module Showtimes (TV4) và module Booking/SeatHolds (TV3).
 *
 * @param {string | { status?: string } | null | undefined} showtimeOrStatus
 */
export function assertShowtimeBookable(showtimeOrStatus) {
  if (!isShowtimeBookable(showtimeOrStatus)) {
    throw new HttpError(422, 'SHOWTIME_NOT_ON_SALE', 'Suất chiếu hiện không ở trạng thái mở bán vé');
  }
}

/**
 * Xác định các trạng thái đích cần giải phóng toàn bộ `seat_holds` đang giữ tạm cho suất chiếu.
 *
 * @param {string} targetStatus
 * @returns {boolean}
 */
export function shouldReleaseSeatHoldsOnTransition(targetStatus) {
  return targetStatus === 'started' || targetStatus === 'cancelled';
}
