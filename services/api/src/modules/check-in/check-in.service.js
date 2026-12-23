import { HttpError } from '../../http/errors.js';
import { formatVietnamDateTime, toAttendeeItemDto, toAttendeeSummaryDto, toCheckInTicketDto } from './check-in.dto.js';
import { assertValidQrHmacSecret, verifyQrTicketSignature } from './qr-signature.js';

/** Trạng thái suất chiếu được phép soát vé vào rạp. */
export const CHECK_IN_ALLOWED_SHOWTIME_STATUSES = Object.freeze(['on_sale', 'started']);

/** Bảng ánh xạ whitelist cột sắp xếp danh sách khán giả sang cột PostgreSQL. */
const ATTENDEE_SORT_COLUMN_MAP = {
  createdAt: 'b.created_at',
  checkedInAt: 'b.checked_in_at',
  bookingCode: 'b.booking_code',
  customerName: 'b.customer_name',
};

const TICKET_COLUMNS = [
  'b.id',
  'b.booking_code',
  'b.showtime_id',
  's.cinema_id',
  'c.name as cinema_name',
  's.auditorium_id',
  'a.name as auditorium_name',
  's.movie_id',
  'm.title as movie_title',
  's.starts_at as showtime_starts_at',
  's.ends_at as showtime_ends_at',
  's.status as showtime_status',
  'b.customer_name',
  'b.total_amount_vnd',
  'b.status',
  'b.checked_in_at',
  'b.checked_in_by',
  'u.full_name as checked_in_by_name',
];

const ATTENDEE_COLUMNS = [
  'b.id',
  'b.booking_code',
  'b.showtime_id',
  'b.customer_name',
  'b.total_amount_vnd',
  'b.status',
  'b.checked_in_at',
  'b.checked_in_by',
  'u.full_name as checked_in_by_name',
  'b.created_at',
];

const bookingNotFound = () => new HttpError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy vé thuộc cụm rạp này');
const showtimeNotFound = () => new HttpError(404, 'SHOWTIME_NOT_FOUND', 'Không tìm thấy suất chiếu');

function escapeLikePattern(value) {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

/**
 * Chuyển trạng thái thực tế của vé/suất chiếu khi UPDATE nguyên tử trả 0 dòng thành lỗi nghiệp vụ cụ thể.
 *
 * @param {Record<string, any> | undefined} row
 */
export function resolveCheckInRejectionError(row) {
  if (!row) return bookingNotFound();

  if (row.status === 'pending_payment') {
    return new HttpError(409, 'BOOKING_NOT_PAID', 'Vé chưa hoàn tất thanh toán nên không thể soát vào rạp');
  }
  if (row.status === 'cancelled') {
    return new HttpError(409, 'BOOKING_CANCELLED', 'Vé đã bị hủy nên không thể soát vào rạp');
  }
  if (row.status === 'expired') {
    return new HttpError(409, 'BOOKING_EXPIRED', 'Vé đã hết hạn thanh toán nên không thể soát vào rạp');
  }
  if (row.checked_in_at) {
    const checkedInAtIso =
      row.checked_in_at instanceof Date ? row.checked_in_at.toISOString() : new Date(row.checked_in_at).toISOString();
    const details = [{ field: 'checkedInAt', message: checkedInAtIso }];
    if (row.checked_in_by) {
      details.push({ field: 'checkedInBy', message: row.checked_in_by });
    }
    return new HttpError(
      409,
      'ALREADY_CHECKED_IN',
      `Vé đã được soát lúc ${formatVietnamDateTime(checkedInAtIso)}`,
      details,
    );
  }
  if (row.showtime_status === 'cancelled') {
    return new HttpError(409, 'SHOWTIME_CANCELLED', 'Suất chiếu đã bị hủy nên không thể soát vé');
  }
  if (!CHECK_IN_ALLOWED_SHOWTIME_STATUSES.includes(row.showtime_status)) {
    return new HttpError(
      409,
      'SHOWTIME_NOT_OPEN_FOR_CHECK_IN',
      'Suất chiếu chưa mở bán hoặc đã kết thúc nên không thể soát vé',
    );
  }

  return new HttpError(409, 'CHECK_IN_CONFLICT', 'Không thể soát vé vào thời điểm hiện tại, vui lòng thử lại');
}

function applyAttendeeFilters(query, filters) {
  if (filters.status) {
    query.where('b.status', filters.status);
  }
  if (filters.checkedIn === true) {
    query.whereNotNull('b.checked_in_at');
  } else if (filters.checkedIn === false) {
    query.whereNull('b.checked_in_at');
  }
  if (filters.bookingCode) {
    const escapedPrefix = `${escapeLikePattern(filters.bookingCode.trim().toUpperCase())}%`;
    query.whereRaw("b.booking_code ILIKE ? ESCAPE '\\'", [escapedPrefix]);
  }
  return query;
}

/**
 * Nghiệp vụ Nhân viên rạp soát vé (Check-in) và xem danh sách khán giả theo suất chiếu.
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {string} deps.qrHmacSecret Khóa bí mật HMAC-SHA256 (>= 32 byte) để xác thực chữ ký mã QR
 */
export function createCheckInService({ db, qrHmacSecret }) {
  assertValidQrHmacSecret(qrHmacSecret);

  async function loadSeatsByBookingIds(executor, bookingIds) {
    if (bookingIds.length === 0) return new Map();

    const seatRows = await executor('booking_seats as bs')
      .join('seats as st', 'st.id', 'bs.seat_id')
      .whereIn('bs.booking_id', bookingIds)
      .andWhere('bs.is_active', true)
      .orderBy('st.row_label', 'asc')
      .orderBy('st.seat_number', 'asc')
      .select('bs.booking_id', 'st.row_label', 'st.seat_number');

    const map = new Map();
    for (const seatRow of seatRows) {
      const list = map.get(seatRow.booking_id) ?? [];
      list.push(`${seatRow.row_label}${seatRow.seat_number}`);
      map.set(seatRow.booking_id, list);
    }
    return map;
  }

  async function loadConcessionsForBooking(executor, bookingId) {
    return executor('booking_concessions as bc')
      .join('concessions as co', 'co.id', 'bc.concession_id')
      .where('bc.booking_id', bookingId)
      .orderBy('co.name', 'asc')
      .select('co.name', 'bc.quantity');
  }

  return {
    /**
     * Thực hiện soát vé nguyên tử:
     * - Nhánh quét QR (`method: 'qr'`, mặc định) hoặc khi có truyền `signature`: bắt buộc xác thực
     *   chữ ký HMAC-SHA256 bằng `crypto.timingSafeEqual` trước khi truy vấn CSDL (sai -> `422 INVALID_QR_SIGNATURE`).
     * - Nhánh nhập tay (`method: 'manual'`, không kèm `signature`): dùng làm phương án dự phòng khi camera
     *   không đọc được QR; yêu cầu đã qua `authenticate + authorize + scopeToCinema` và rate limit.
     * - Dùng `UPDATE ... FROM showtimes ... WHERE checked_in_at IS NULL` để chặn tuyệt đối race condition
     *   khi 2 cổng quét cùng 1 mã vé đồng thời (chỉ đúng 1 request nhận `200`, request còn lại nhận `409`).
     * - Lọc cứng `s.cinema_id = scopedCinemaId` để nhân viên rạp khác luôn nhận `404` (chống dò IDOR theo #25).
     *
     * @param {object} params
     * @param {string} params.bookingCode Mã đặt chỗ đã chuẩn hóa (chữ hoa, 3-32 ký tự)
     * @param {string | null} [params.showtimeId] Mã suất chiếu đính kèm trong QR JSON (nếu có)
     * @param {string | null} [params.signature] Chữ ký HMAC-SHA256 hex (64 ký tự)
     * @param {'qr' | 'manual'} [params.method='qr'] Nguồn soát vé để phục vụ ghi log kiểm toán
     * @param {string} params.staffUserId UUID nhân viên/quản lý/admin thực hiện soát vé
     * @param {string} [params.scopedCinemaId] Cụm rạp từ `scopeToCinema` (`undefined` với Admin)
     */
    async checkIn({ bookingCode, showtimeId = null, signature = null, method = 'qr', staffUserId, scopedCinemaId }) {
      const requiresSignature = method !== 'manual' || signature !== null;
      if (requiresSignature) {
        const signatureValid = verifyQrTicketSignature({
          bookingCode,
          showtimeId,
          signature,
          secret: qrHmacSecret,
        });
        if (!signatureValid) {
          throw new HttpError(422, 'INVALID_QR_SIGNATURE', 'Chữ ký mã QR không hợp lệ');
        }
      }

      return db.transaction(async (trx) => {
        const conditions = [];
        const params = [staffUserId, bookingCode];
        if (showtimeId) {
          conditions.push('AND b.showtime_id = ?');
          params.push(showtimeId);
        }
        if (scopedCinemaId) {
          conditions.push('AND s.cinema_id = ?');
          params.push(scopedCinemaId);
        }

        const updateResult = await trx.raw(
          `
          UPDATE bookings AS b
          SET checked_in_at = NOW(),
              checked_in_by = ?
          FROM showtimes AS s
          WHERE b.showtime_id = s.id
            AND b.booking_code = ?
            AND b.status = 'confirmed'
            AND b.checked_in_at IS NULL
            AND s.status IN ('on_sale', 'started')
            ${conditions.join('\n            ')}
          RETURNING b.id
          `,
          params,
        );

        const updatedId = updateResult?.rows?.[0]?.id;
        if (!updatedId) {
          const existingQuery = trx('bookings as b')
            .join('showtimes as s', 's.id', 'b.showtime_id')
            .where('b.booking_code', bookingCode);

          if (scopedCinemaId) {
            existingQuery.andWhere('s.cinema_id', scopedCinemaId);
          }

          const existing = await existingQuery.first(
            'b.id',
            'b.showtime_id',
            'b.status',
            'b.checked_in_at',
            'b.checked_in_by',
            's.status as showtime_status',
          );
          if (existing && showtimeId && existing.showtime_id !== showtimeId) {
            throw new HttpError(422, 'INVALID_QR_SIGNATURE', 'Thông tin suất chiếu trong mã QR không khớp với vé');
          }
          throw resolveCheckInRejectionError(existing);
        }

        const ticketRow = await trx('bookings as b')
          .join('showtimes as s', 's.id', 'b.showtime_id')
          .join('cinemas as c', 'c.id', 's.cinema_id')
          .join('auditoriums as a', 'a.id', 's.auditorium_id')
          .join('movies as m', 'm.id', 's.movie_id')
          .leftJoin('users as u', 'u.id', 'b.checked_in_by')
          .where('b.id', updatedId)
          .first(TICKET_COLUMNS);

        const [seatsByBookingId, concessions] = await Promise.all([
          loadSeatsByBookingIds(trx, [updatedId]),
          loadConcessionsForBooking(trx, updatedId),
        ]);

        return toCheckInTicketDto(ticketRow, seatsByBookingId.get(updatedId) ?? [], concessions);
      });
    },

    /**
     * Lấy danh sách khán giả phân trang kèm thống kê check-in của một suất chiếu.
     * Trả `404` nếu suất chiếu không tồn tại hoặc nằm ngoài `scopedCinemaId` của Staff/Manager.
     *
     * @param {string} showtimeId
     * @param {object} filters
     * @param {object} [options]
     * @param {string} [options.scopedCinemaId]
     */
    async listAttendees(showtimeId, filters, { scopedCinemaId } = {}) {
      const showtimeQuery = db('showtimes').where({ id: showtimeId });
      if (scopedCinemaId) {
        showtimeQuery.andWhere({ cinema_id: scopedCinemaId });
      }
      const showtime = await showtimeQuery.first('id', 'cinema_id');
      if (!showtime) throw showtimeNotFound();

      const { page, pageSize, sortBy, sortDir } = filters;
      const sortColumn = Object.hasOwn(ATTENDEE_SORT_COLUMN_MAP, sortBy)
        ? ATTENDEE_SORT_COLUMN_MAP[sortBy]
        : 'b.created_at';
      const offset = (page - 1) * pageSize;

      const seatCountSubquery = db('booking_seats')
        .where({ showtime_id: showtime.id, is_active: true })
        .groupBy('booking_id')
        .select('booking_id')
        .count({ seat_count: '*' })
        .as('sc');

      const [summaryRow, countRow] = await Promise.all([
        db('bookings as b')
          .leftJoin(seatCountSubquery, 'sc.booking_id', 'b.id')
          .where('b.showtime_id', showtime.id)
          .first(
            db.raw('COUNT(*)::int AS total_bookings'),
            db.raw("COUNT(*) FILTER (WHERE b.status = 'confirmed')::int AS total_confirmed"),
            db.raw(
              "COUNT(*) FILTER (WHERE b.status = 'confirmed' AND b.checked_in_at IS NOT NULL)::int AS checked_in_count",
            ),
            db.raw(
              "COUNT(*) FILTER (WHERE b.status = 'confirmed' AND b.checked_in_at IS NULL)::int AS pending_check_in_count",
            ),
            db.raw(
              "COALESCE(SUM(sc.seat_count) FILTER (WHERE b.status = 'confirmed'), 0)::int AS total_seats_confirmed",
            ),
            db.raw(
              "COALESCE(SUM(sc.seat_count) FILTER (WHERE b.status = 'confirmed' AND b.checked_in_at IS NOT NULL), 0)::int AS checked_in_seats_count",
            ),
          ),
        applyAttendeeFilters(db('bookings as b').where('b.showtime_id', showtime.id), filters)
          .count({ total: 'b.id' })
          .first(),
      ]);

      const summary = toAttendeeSummaryDto(summaryRow);
      const total = Number(countRow?.total ?? 0);
      const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);

      if (total === 0) {
        return {
          data: [],
          summary,
          meta: { page, pageSize, total: 0, totalPages: 0 },
        };
      }

      const rows = await applyAttendeeFilters(
        db('bookings as b').leftJoin('users as u', 'u.id', 'b.checked_in_by').where('b.showtime_id', showtime.id),
        filters,
      )
        .select(ATTENDEE_COLUMNS)
        .orderBy(sortColumn, sortDir)
        .orderBy('b.id', 'asc')
        .limit(pageSize)
        .offset(offset);

      const seatsByBookingId = await loadSeatsByBookingIds(
        db,
        rows.map((row) => row.id),
      );

      return {
        data: rows.map((row) => toAttendeeItemDto(row, seatsByBookingId.get(row.id) ?? [])),
        summary,
        meta: { page, pageSize, total, totalPages },
      };
    },
  };
}
