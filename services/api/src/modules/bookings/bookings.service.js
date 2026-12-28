import { getLogger } from '@cinema/observability';
import { BOOKING_CANCEL_MIN_MINUTES_DEFAULT } from '@cinema/shared-schemas/bookings';
import { BOOKING_CODE_REGEX } from '@cinema/shared-schemas/payment';
import { OrderCalculationError, calculateOrderTotal } from '@cinema/shared-schemas/pricing';
import { DEFAULT_MAX_SEATS_PER_SELECTION, validateSeatSelection } from '@cinema/shared-schemas/seat-rules';
import { HttpError } from '../../http/errors.js';
import { PG_ERROR_CODES, isPgError } from '../../http/pg-errors.js';
import { signQrTicket } from '../check-in/qr-signature.js';
import { generateBookingCode } from './booking-code.js';
import { loadBookingTicketDetails } from './booking-ticket-details.js';
import { toBookingDto, toBookingLookupDto } from './booking.dto.js';

const MAX_BOOKING_CODE_RETRIES = 5;
const DEFAULT_REFUND_RETRY_DELAYS_MS = Object.freeze([300, 700]);
/** Hạn thanh toán của đơn: 15 phút của liên kết thanh toán, cộng 5 phút chờ webhook tới trễ. */
export const UNPAID_BOOKING_TTL_MS = 20 * 60 * 1000;
const EXPIRE_UNPAID_BATCH_SIZE = 100;

function isRetryableRefundError(err) {
  if (!err) return false;
  const status = Number(err.status);
  if (!Number.isFinite(status) || status === 0) return true;
  return status >= 500 || status === 408 || status === 429;
}

function sanitizeRuleMessage(message) {
  return String(message || 'Lựa chọn ghế không hợp lệ')
    .replace(/\s*\(BR-\d+\)\s*/g, ' ')
    .replace(/\bBR-\d+\b/g, '')
    .trim();
}

/**
 * Dịch vụ nghiệp vụ Đặt vé cho cả Khách hàng đăng nhập và Khách vãng lai (Issue #32).
 *
 * @param {object} deps
 * @param {import('knex').Knex} deps.db
 * @param {ReturnType<import('../../clients/payment-client.js').createPaymentClient>} deps.paymentClient
 * @param {ReturnType<import('../../clients/notification-client.js').createNotificationClient>} [deps.notificationClient]
 * @param {import('pino').Logger} [deps.logger]
 * @param {() => Date} [deps.now]
 * @param {() => string} [deps.generateCode]
 * @param {number} [deps.maxSeatsPerSession]
 * @param {string} [deps.qrHmacSecret] Khóa ký HMAC-SHA256 tạo `qrPayload` cho đơn đã xác nhận khi tra cứu
 * @param {number} [deps.cancelMinMinutesBeforeShowtime=120] Ngưỡng phút tối thiểu trước giờ chiếu cho phép hủy vé (BR-05)
 * @param {number[]} [deps.refundRetryDelaysMs=[300, 700]] Thời gian chờ (ms) giữa các lần thử lại hoàn tiền khi Payment lỗi tạm thời
 * @param {(event: { showtimeId: string, reason: string, seatIds?: string[] }) => void} [deps.onSeatsChanged]
 */
export function createBookingsService({
  db,
  paymentClient,
  notificationClient,
  logger,
  now = () => new Date(),
  generateCode = generateBookingCode,
  maxSeatsPerSession = DEFAULT_MAX_SEATS_PER_SELECTION,
  qrHmacSecret,
  cancelMinMinutesBeforeShowtime = BOOKING_CANCEL_MIN_MINUTES_DEFAULT,
  refundRetryDelaysMs = DEFAULT_REFUND_RETRY_DELAYS_MS,
  onSeatsChanged,
}) {
  function emitSeatsChanged(event) {
    if (typeof onSeatsChanged !== 'function' || !event?.showtimeId) {
      return;
    }
    try {
      onSeatsChanged(event);
    } catch {
      // Lỗi phát sự kiện realtime không được làm ảnh hưởng giao dịch đặt vé chính
    }
  }
  /** Đơn đặt vé kèm suất chiếu, phim, rạp, phòng; người gọi tự thêm điều kiện lọc. */
  function bookingDetailsQuery() {
    return db('bookings as b')
      .join('showtimes as s', 's.id', 'b.showtime_id')
      .join('movies as m', 'm.id', 's.movie_id')
      .join('cinemas as c', 'c.id', 's.cinema_id')
      .join('auditoriums as a', 'a.id', 's.auditorium_id')
      .select(
        'b.id',
        'b.booking_code',
        'b.showtime_id',
        'b.customer_name',
        'b.customer_email',
        'b.customer_phone',
        'b.total_amount_vnd',
        'b.status',
        'b.checked_in_at',
        'b.created_at',
        's.starts_at as showtime_starts_at',
        's.ends_at as showtime_ends_at',
        's.format as showtime_format',
        's.status as showtime_status',
        'm.id as movie_id',
        'm.slug as movie_slug',
        'm.title as movie_title',
        'm.poster_url as movie_poster_url',
        'm.age_rating as movie_age_rating',
        'm.duration_minutes as movie_duration_minutes',
        'c.id as cinema_id',
        'c.name as cinema_name',
        'c.address as cinema_address',
        'c.city as cinema_city',
        'a.id as auditorium_id',
        'a.name as auditorium_name',
      );
  }

  /** Nạp ghế và combo của nhiều đơn bằng 2 truy vấn (không N+1), giữ nguyên thứ tự đơn, trả DTO đã che PII. */
  async function toDetailedDtos(bookings) {
    if (bookings.length === 0) return [];
    const ids = bookings.map((booking) => booking.id);
    const [tickets, concessions] = await Promise.all([
      db('booking_seats as bs')
        .join('seats as st', 'st.id', 'bs.seat_id')
        .whereIn('bs.booking_id', ids)
        .orderByRaw('length(st.row_label), st.row_label, st.seat_number')
        .select(
          'bs.booking_id as bookingId',
          'st.id as seatId',
          'st.row_label as rowLabel',
          'st.seat_number as seatNumber',
          'st.seat_type as seatType',
          'st.couple_group as coupleGroup',
          'bs.price_vnd as priceVnd',
        ),
      db('booking_concessions as bc')
        .join('concessions as c', 'c.id', 'bc.concession_id')
        .whereIn('bc.booking_id', ids)
        .orderBy('c.name', 'asc')
        .select(
          'bc.booking_id as bookingId',
          'c.id as concessionId',
          'c.code',
          'c.name',
          'bc.quantity',
          'bc.unit_price_vnd as unitPriceVnd',
        ),
    ]);

    return bookings.map((booking) =>
      toBookingLookupDto({
        booking,
        tickets: tickets.filter((item) => item.bookingId === booking.id),
        concessions: concessions.filter((item) => item.bookingId === booking.id),
        qrPayload:
          booking.status === 'confirmed' && qrHmacSecret
            ? signQrTicket({
                bookingCode: booking.booking_code,
                showtimeId: booking.showtime_id,
                secret: qrHmacSecret,
              }).qrPayload
            : null,
      }),
    );
  }

  async function insertBookingWithCodeRetry(trx, baseRecord) {
    for (let attempt = 1; attempt <= MAX_BOOKING_CODE_RETRIES; attempt += 1) {
      const bookingCode = generateCode();
      try {
        // Dùng nested transaction (SAVEPOINT) để lỗi 23505 khi trùng mã không làm hủy giao dịch cha.
        const [inserted] = await trx.transaction((sp) =>
          sp('bookings')
            .insert({ ...baseRecord, booking_code: bookingCode })
            .returning('*'),
        );
        return inserted;
      } catch (err) {
        if (isPgError(err, PG_ERROR_CODES.UNIQUE_VIOLATION, 'uq_bookings_booking_code')) {
          if (attempt === MAX_BOOKING_CODE_RETRIES) {
            throw new HttpError(
              503,
              'BOOKING_CODE_GENERATION_FAILED',
              'Không thể sinh mã đặt chỗ lúc này, vui lòng thử lại',
            );
          }
          continue;
        }
        throw err;
      }
    }
    throw new HttpError(503, 'BOOKING_CODE_GENERATION_FAILED', 'Không thể sinh mã đặt chỗ lúc này, vui lòng thử lại');
  }

  async function queryAuditoriumSeatStates(trx, showtimeId, auditoriumId, holdToken, currentTime) {
    const rows = await trx('seats as s')
      .leftJoin('booking_seats as bs', function joinActiveBookings() {
        this.on('bs.seat_id', '=', 's.id')
          .andOnVal('bs.showtime_id', '=', showtimeId)
          .andOnVal('bs.is_active', '=', true);
      })
      .leftJoin('seat_holds as sh', function joinActiveHolds() {
        this.on('sh.seat_id', '=', 's.id')
          .andOnVal('sh.showtime_id', '=', showtimeId)
          .andOn('sh.expires_at', '>', trx.raw('?', [currentTime]));
      })
      .where('s.auditorium_id', auditoriumId)
      .orderBy([
        { column: 's.row_label', order: 'asc' },
        { column: 's.seat_number', order: 'asc' },
      ])
      .select(
        's.id',
        's.row_label',
        's.seat_number',
        's.seat_type',
        's.couple_group',
        's.is_active',
        'bs.id as booked_seat_id',
        'sh.hold_token',
      );

    return rows.map((row) => {
      let status = 'available';
      if (!row.is_active) {
        status = 'unavailable';
      } else if (row.booked_seat_id) {
        status = 'booked';
      } else if (row.hold_token && row.hold_token !== holdToken) {
        status = 'held';
      }
      return {
        id: row.id,
        rowLabel: row.row_label,
        seatNumber: Number(row.seat_number),
        seatType: row.seat_type,
        coupleGroup: row.couple_group ?? null,
        isActive: Boolean(row.is_active),
        status,
      };
    });
  }

  async function releaseFailedBooking(bookingId, showtimeId) {
    try {
      await db.transaction(async (trx) => {
        const updatedRows = await trx('bookings')
          .where({ id: bookingId, status: 'pending_payment' })
          .update({ status: 'expired' });
        if (updatedRows > 0) {
          await trx('booking_seats').where({ booking_id: bookingId, is_active: true }).update({ is_active: false });
        }
      });
      if (showtimeId) {
        emitSeatsChanged({ showtimeId, reason: 'booking_released' });
      }
    } catch (rollbackErr) {
      getLogger(logger)?.error(
        { bookingId, err: rollbackErr?.message },
        'Lỗi giải phóng ghế bù trừ khi khởi tạo phiên thanh toán thất bại',
      );
    }
  }

  return {
    /**
     * Chuyển các đơn quá hạn thanh toán (khách tạo đơn rồi bỏ ngang) sang `expired` và trả ghế.
     * `SKIP LOCKED` bỏ qua đơn mà webhook thanh toán đang xử lý. Khách trả tiền sau đó đi vào nhánh hoàn tiền Late Payment.
     *
     * @returns {Promise<number>} Số đơn đã chuyển sang `expired`
     */
    async expireUnpaidBookings() {
      const cutoff = new Date(now().getTime() - UNPAID_BOOKING_TTL_MS);
      const expired = await db.transaction(async (trx) => {
        const rows = await trx('bookings')
          .where({ status: 'pending_payment' })
          .andWhere('created_at', '<=', cutoff)
          .orderBy('created_at', 'asc')
          .limit(EXPIRE_UNPAID_BATCH_SIZE)
          .forUpdate()
          .skipLocked()
          .select('id', 'showtime_id');
        if (rows.length === 0) return rows;

        const ids = rows.map((row) => row.id);
        await trx('bookings').whereIn('id', ids).update({ status: 'expired' });
        await trx('booking_seats').whereIn('booking_id', ids).where({ is_active: true }).update({ is_active: false });
        return rows;
      });

      for (const showtimeId of new Set(expired.map((row) => row.showtime_id))) {
        emitSeatsChanged({ showtimeId, reason: 'booking_released' });
      }
      return expired.length;
    },

    /**
     * Tạo đơn đặt vé nguyên tử từ phiên `seat_holds` còn hiệu lực, tự tính toàn bộ tiền ở server
     * và gọi Payment Service khởi tạo phiên thanh toán (kèm rollback bù trừ nếu Payment Service lỗi).
     */
    async createBooking({ showtimeId, holdToken, concessions = [], customer, userId = null }) {
      if (!holdToken) {
        throw new HttpError(422, 'VALIDATION_ERROR', 'Thiếu mã phiên giữ ghế để tạo đơn đặt vé', [
          { field: 'x-hold-token', message: 'Cần cung cấp header X-Hold-Token hoặc trường holdToken' },
        ]);
      }

      if (!userId && (!customer?.name || !customer?.email)) {
        const details = [];
        if (!customer?.name) details.push({ field: 'customer.name', message: 'Vui lòng nhập họ tên người nhận vé' });
        if (!customer?.email) details.push({ field: 'customer.email', message: 'Vui lòng nhập email nhận vé' });
        throw new HttpError(422, 'VALIDATION_ERROR', 'Vui lòng nhập họ tên và email nhận vé', details);
      }

      const currentTime = now();

      let created;
      try {
        created = await db.transaction(async (trx) => {
          // 1. Đọc danh sách ghế đang giữ theo holdToken + quyền sở hữu
          const holdQuery = trx('seat_holds')
            .where({ showtime_id: showtimeId, hold_token: holdToken })
            .andWhere('expires_at', '>', currentTime);
          if (userId) {
            holdQuery.andWhere((qb) => qb.whereNull('user_id').orWhere('user_id', userId));
          } else {
            holdQuery.whereNull('user_id');
          }
          const initialHolds = await holdQuery.select('seat_id');
          if (initialHolds.length === 0) {
            throw new HttpError(
              409,
              'HOLD_EXPIRED_OR_INVALID',
              'Phiên giữ ghế không tồn tại hoặc đã hết hạn, vui lòng chọn lại ghế',
            );
          }

          const targetSeatIds = [...new Set(initialHolds.map((h) => h.seat_id))].sort();

          // 2. Khóa seats theo id ASC trước, sau đó khóa showtimes FOR SHARE (khớp thứ tự khóa của seat-holds chống deadlock)
          const lockedSeats = await trx('seats')
            .whereIn('id', targetSeatIds)
            .orderBy('id', 'asc')
            .forUpdate()
            .select('id', 'auditorium_id', 'row_label', 'seat_number', 'seat_type', 'couple_group', 'is_active');

          const showtime = await trx('showtimes')
            .where({ id: showtimeId })
            .forShare()
            .first('id', 'auditorium_id', 'format', 'starts_at', 'status');

          if (!showtime) {
            throw new HttpError(404, 'SHOWTIME_NOT_FOUND', 'Không tìm thấy suất chiếu');
          }
          if (showtime.status !== 'on_sale' || new Date(showtime.starts_at).getTime() <= currentTime.getTime()) {
            throw new HttpError(409, 'SHOWTIME_NOT_AVAILABLE', 'Suất chiếu không còn mở bán hoặc đã bắt đầu');
          }

          // 3. Xác nhận lại phiên giữ ghế còn nguyên vẹn sau khi đã khóa hàng ghế
          const verifiedHoldsQuery = trx('seat_holds')
            .where({ showtime_id: showtimeId, hold_token: holdToken })
            .whereIn('seat_id', targetSeatIds)
            .andWhere('expires_at', '>', currentTime);
          if (userId) {
            verifiedHoldsQuery.andWhere((qb) => qb.whereNull('user_id').orWhere('user_id', userId));
          } else {
            verifiedHoldsQuery.whereNull('user_id');
          }
          const verifiedHolds = await verifiedHoldsQuery.select('seat_id');
          if (verifiedHolds.length !== targetSeatIds.length) {
            throw new HttpError(
              409,
              'HOLD_EXPIRED_OR_INVALID',
              'Phiên giữ ghế đã hết hạn hoặc bị thay đổi, vui lòng chọn lại ghế',
            );
          }

          const auditoriumSeats = lockedSeats.filter((s) => s.auditorium_id === showtime.auditorium_id);
          if (auditoriumSeats.length !== targetSeatIds.length) {
            throw new HttpError(409, 'SEAT_UNAVAILABLE', 'Có ghế không thuộc phòng chiếu của suất chiếu này');
          }
          if (auditoriumSeats.some((s) => !s.is_active)) {
            throw new HttpError(409, 'SEAT_UNAVAILABLE', 'Có ghế đang bảo trì hoặc ngừng phục vụ');
          }

          // 4. Kiểm tra chưa có ghế nào bị đặt trong booking_seats
          const alreadyBooked = await trx('booking_seats')
            .where({ showtime_id: showtimeId, is_active: true })
            .whereIn('seat_id', targetSeatIds)
            .select('seat_id');
          if (alreadyBooked.length > 0) {
            throw new HttpError(
              409,
              'SEAT_ALREADY_BOOKED',
              'Một hoặc nhiều ghế vừa được người khác đặt, vui lòng chọn lại ghế',
            );
          }

          // 5. Kiểm tra lại quy tắc chọn ghế (ghế lẻ, cặp ghế đôi, giới hạn tối đa)
          const allSeatStates = await queryAuditoriumSeatStates(
            trx,
            showtimeId,
            showtime.auditorium_id,
            holdToken,
            currentTime,
          );
          const ruleCheck = validateSeatSelection(allSeatStates, targetSeatIds, {
            maxSeatsPerSelection: maxSeatsPerSession,
          });
          if (!ruleCheck.valid) {
            throw new HttpError(
              422,
              'SEAT_RULE_VIOLATION',
              sanitizeRuleMessage(ruleCheck.violations[0].message),
              ruleCheck.violations.map((v) => ({ field: 'seatIds', message: sanitizeRuleMessage(v.message) })),
            );
          }

          // 6. Giải quyết thông tin khách đặt vé (Customer từ DB users hoặc Guest từ request)
          let customerName = customer?.name ?? '';
          let customerEmail = customer?.email ?? '';
          let customerPhone = customer?.phone ?? null;

          if (userId) {
            const user = await trx('users')
              .where({ id: userId })
              .whereNull('deleted_at')
              .first('id', 'full_name', 'email', 'phone');
            if (!user) {
              throw new HttpError(401, 'AUTH_REQUIRED', 'Tài khoản không tồn tại hoặc đã bị khóa');
            }
            customerName = customer?.name ?? user.full_name;
            customerEmail = customer?.email ?? user.email;
            customerPhone = customer?.phone ?? user.phone ?? null;
          }

          // 7. Nạp bảng giá vé và combo bắp nước trực tiếp từ DB (tuyệt đối không tin giá từ client)
          const pricingRules = await trx('pricing_rules')
            .where({ format: showtime.format, is_active: true })
            .select(
              'id',
              'format',
              'seat_type',
              'day_type',
              'time_slot',
              'start_time',
              'end_time',
              'price_vnd',
              'priority',
              'is_active',
            );

          const resolvedConcessions = [];
          if (concessions.length > 0) {
            const concessionIds = concessions.map((item) => item.concessionId);
            const dbConcessions = await trx('concessions')
              .whereIn('id', concessionIds)
              .select('id', 'code', 'name', 'price_vnd', 'is_available');
            const concessionMap = new Map(dbConcessions.map((c) => [c.id, c]));

            for (const reqItem of concessions) {
              const found = concessionMap.get(reqItem.concessionId);
              if (!found) {
                throw new HttpError(404, 'CONCESSION_NOT_FOUND', 'Không tìm thấy combo bắp nước đã chọn', [
                  { field: 'concessions', message: `Combo ${reqItem.concessionId} không tồn tại` },
                ]);
              }
              if (!found.is_available) {
                throw new HttpError(409, 'CONCESSION_UNAVAILABLE', `Combo "${found.name}" hiện đã tạm ngưng phục vụ`);
              }
              resolvedConcessions.push({
                concessionId: found.id,
                code: found.code,
                name: found.name,
                priceVnd: Number(found.price_vnd),
                quantity: reqItem.quantity,
              });
            }
          }

          const orderedSeats = [...auditoriumSeats].sort((a, b) => {
            if (a.row_label !== b.row_label) return a.row_label.localeCompare(b.row_label);
            return Number(a.seat_number) - Number(b.seat_number);
          });

          let orderSummary;
          try {
            orderSummary = calculateOrderTotal({
              format: showtime.format,
              startsAt: showtime.starts_at,
              seats: orderedSeats.map((s) => ({
                seatId: s.id,
                seatType: s.seat_type,
                coupleGroup: s.couple_group,
              })),
              concessions: resolvedConcessions,
              pricingRules,
            });
          } catch (err) {
            if (err instanceof OrderCalculationError) {
              throw new HttpError(422, err.code, sanitizeRuleMessage(err.message));
            }
            throw err;
          }

          // 8. Tạo đơn bookings (pending_payment), booking_seats (is_active=true), booking_concessions và xóa seat_holds
          const booking = await insertBookingWithCodeRetry(trx, {
            user_id: userId,
            showtime_id: showtimeId,
            customer_name: customerName,
            customer_email: customerEmail,
            customer_phone: customerPhone,
            total_amount_vnd: orderSummary.totalAmountVnd,
            status: 'pending_payment',
          });

          const seatMetaMap = new Map(orderedSeats.map((s) => [s.id, s]));
          await trx('booking_seats').insert(
            orderSummary.tickets.map((ticket) => ({
              booking_id: booking.id,
              showtime_id: showtimeId,
              seat_id: ticket.seatId,
              price_vnd: ticket.priceVnd,
              is_active: true,
            })),
          );

          if (orderSummary.concessions.length > 0) {
            await trx('booking_concessions').insert(
              orderSummary.concessions.map((item) => ({
                booking_id: booking.id,
                concession_id: item.concessionId,
                quantity: item.quantity,
                unit_price_vnd: item.unitPriceVnd,
              })),
            );
          }

          await trx('seat_holds')
            .where({ showtime_id: showtimeId, hold_token: holdToken })
            .whereIn('seat_id', targetSeatIds)
            .del();

          const tickets = orderSummary.tickets.map((ticket) => {
            const seat = seatMetaMap.get(ticket.seatId);
            return {
              seatId: ticket.seatId,
              rowLabel: seat.row_label,
              seatNumber: Number(seat.seat_number),
              seatType: seat.seat_type,
              coupleGroup: seat.couple_group ?? null,
              priceVnd: ticket.priceVnd,
            };
          });

          return {
            booking,
            tickets,
            concessions: orderSummary.concessions,
            ticketsTotalVnd: orderSummary.ticketsTotalVnd,
            concessionsTotalVnd: orderSummary.concessionsTotalVnd,
          };
        });
      } catch (err) {
        if (isPgError(err, PG_ERROR_CODES.UNIQUE_VIOLATION, 'uq_booking_seats_active_showtime_seat')) {
          throw new HttpError(
            409,
            'SEAT_ALREADY_BOOKED',
            'Một hoặc nhiều ghế vừa được người khác đặt, vui lòng chọn lại ghế',
          );
        }
        throw err;
      }

      // 9. Gọi Payment Service ngoài DB transaction để khởi tạo phiên thanh toán kèm checkoutUrl
      emitSeatsChanged({
        showtimeId,
        reason: 'booking_created',
        seatIds: created.tickets.map((t) => t.seatId),
      });

      let payment;
      try {
        payment = await paymentClient.createSession({
          bookingCode: created.booking.booking_code,
          amountVnd: Number(created.booking.total_amount_vnd),
        });
      } catch (err) {
        getLogger(logger)?.error(
          {
            bookingId: created.booking.id,
            bookingCode: created.booking.booking_code,
            err: err?.message,
          },
          'Khởi tạo phiên thanh toán thất bại, tiến hành giải phóng ghế bù trừ',
        );
        await releaseFailedBooking(created.booking.id, showtimeId);
        throw new HttpError(
          502,
          'PAYMENT_SERVICE_UNAVAILABLE',
          'Không thể kết nối cổng thanh toán lúc này, ghế đã được giải phóng để bạn thử lại',
        );
      }

      return toBookingDto({
        booking: created.booking,
        tickets: created.tickets,
        concessions: created.concessions,
        ticketsTotalVnd: created.ticketsTotalVnd,
        concessionsTotalVnd: created.concessionsTotalVnd,
        payment,
      });
    },

    /**
     * Tra cứu thông tin vé bằng mã đặt chỗ kèm email đặt vé cho khách vãng lai (Issue #40).
     * - Che bớt email/SĐT (PII masking).
     * - Trả 404 thống nhất khi mã sai định dạng, không tồn tại hoặc không khớp email (không phân biệt hoa/thường) để chống IDOR.
     * - Chỉ trả `qrPayload` đã ký HMAC khi đơn ở trạng thái `confirmed`.
     */
    async lookupBookingByCode({ bookingCode, email }) {
      const normalizedCode = String(bookingCode ?? '')
        .trim()
        .toUpperCase();
      const normalizedEmail = String(email ?? '')
        .trim()
        .toLowerCase();

      const notFoundError = () =>
        new HttpError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé phù hợp với mã đặt chỗ và email');

      if (
        normalizedCode.length < 3 ||
        normalizedCode.length > 32 ||
        !BOOKING_CODE_REGEX.test(normalizedCode) ||
        !normalizedEmail
      ) {
        throw notFoundError();
      }

      const booking = await bookingDetailsQuery()
        .where('b.booking_code', normalizedCode)
        .whereRaw('LOWER(b.customer_email) = ?', [normalizedEmail])
        .first();
      if (!booking) {
        throw notFoundError();
      }

      const [dto] = await toDetailedDtos([booking]);
      return dto;
    },

    /**
     * Lịch sử đặt vé của chính người dùng (Issue #31), mới nhất trước. Chỉ lọc theo `user_id` lấy từ Access Token
     * nên không xem được đơn của người khác.
     */
    async listMyBookings({ userId, page, pageSize, status, checkedIn }) {
      const filter = (query) => {
        query.where('b.user_id', userId);
        if (status) query.where('b.status', status);
        if (checkedIn === 'true') query.whereNotNull('b.checked_in_at');
        if (checkedIn === 'false') query.whereNull('b.checked_in_at');
      };
      const [{ total }, bookings] = await Promise.all([
        db('bookings as b').where(filter).count({ total: '*' }).first(),
        bookingDetailsQuery()
          .where(filter)
          .orderBy([
            { column: 'b.created_at', order: 'desc' },
            { column: 'b.id', order: 'desc' },
          ])
          .limit(pageSize)
          .offset((page - 1) * pageSize),
      ]);

      return {
        data: await toDetailedDtos(bookings),
        meta: { page, pageSize, total: Number(total), totalPages: Math.ceil(Number(total) / pageSize) },
      };
    },

    /**
     * Hủy vé theo chính sách thời gian trước giờ chiếu (BR-05, Issue #43):
     * - Bắt buộc xác thực quyền sở hữu (`user_id` của Customer hoặc `bookingCode` + `email` của Guest), sai trả 404 chống IDOR.
     * - Chặn hủy nếu đã soát vé (`checked_in_at`), không ở trạng thái `confirmed` hoặc sát giờ chiếu (< `cancelMinMinutesBeforeShowtime` phút).
     * - Thực hiện atomic `UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'confirmed'` và giải phóng ghế
     *   trước khi gọi `services/payment` hoàn tiền kèm `idempotencyKey` (chống hoàn tiền kép).
     * - Nếu gọi `services/payment` thất bại giữa chừng, ghi log đối soát (`reconciliationRequired: true`) và trả `refunded: false`.
     * - Gửi email xác nhận hủy vé qua `services/notification` (best-effort).
     */
    async cancelBooking({ bookingCode, email, userId = null, reason }) {
      const normalizedCode = String(bookingCode ?? '')
        .trim()
        .toUpperCase();
      const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

      if (!userId && !normalizedEmail) {
        throw new HttpError(422, 'VALIDATION_ERROR', 'Khách vãng lai cần cung cấp email đặt vé để xác minh hủy vé', [
          { field: 'email', message: 'Vui lòng nhập email đã dùng khi đặt vé' },
        ]);
      }

      const notFoundError = () => new HttpError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé phù hợp để hủy');

      if (normalizedCode.length < 3 || normalizedCode.length > 32 || !BOOKING_CODE_REGEX.test(normalizedCode)) {
        throw notFoundError();
      }

      const currentTime = now();
      const minCutoffMs = cancelMinMinutesBeforeShowtime * 60_000;

      const cancelled = await db.transaction(async (trx) => {
        const booking = await trx('bookings as b')
          .join('showtimes as s', 's.id', 'b.showtime_id')
          .where('b.booking_code', normalizedCode)
          .forUpdate('b')
          .first(
            'b.id',
            'b.booking_code',
            'b.user_id',
            'b.showtime_id',
            'b.customer_name',
            'b.customer_email',
            'b.total_amount_vnd',
            'b.status',
            'b.checked_in_at',
            's.starts_at as showtime_starts_at',
          );

        if (!booking) {
          throw notFoundError();
        }

        const emailMatches = normalizedEmail && String(booking.customer_email).trim().toLowerCase() === normalizedEmail;
        const ownerMatches = Boolean(emailMatches || (userId && booking.user_id === userId));

        if (!ownerMatches) {
          throw notFoundError();
        }

        if (booking.checked_in_at) {
          throw new HttpError(409, 'BOOKING_ALREADY_CHECKED_IN', 'Vé đã được soát tại rạp nên không thể hủy');
        }
        if (booking.status === 'cancelled') {
          throw new HttpError(409, 'BOOKING_ALREADY_CANCELLED', 'Đơn đặt vé này đã được hủy trước đó');
        }
        if (booking.status !== 'confirmed') {
          throw new HttpError(409, 'BOOKING_NOT_CANCELLABLE', 'Chỉ có thể hủy các đơn đặt vé đã thanh toán thành công');
        }

        const startsAtMs = new Date(booking.showtime_starts_at).getTime();
        if (startsAtMs - currentTime.getTime() < minCutoffMs) {
          const hoursLabel =
            cancelMinMinutesBeforeShowtime % 60 === 0
              ? `${cancelMinMinutesBeforeShowtime / 60} giờ`
              : `${cancelMinMinutesBeforeShowtime} phút`;
          throw new HttpError(
            409,
            'BOOKING_CANCEL_CUTOFF_PASSED',
            `Chỉ được hủy vé trước giờ chiếu tối thiểu ${hoursLabel}`,
          );
        }

        // Atomic UPDATE chống hoàn tiền kép khi 2 request hủy gửi đồng thời
        const [updated] = await trx('bookings')
          .where({ id: booking.id, status: 'confirmed' })
          .update({ status: 'cancelled' })
          .returning(['id', 'booking_code', 'customer_name', 'customer_email', 'total_amount_vnd', 'updated_at']);

        if (!updated) {
          throw new HttpError(409, 'BOOKING_ALREADY_CANCELLED', 'Đơn đặt vé này đã được hủy trước đó');
        }

        const releasedSeatCount = await trx('booking_seats')
          .where({ booking_id: booking.id, is_active: true })
          .update({ is_active: false });

        return {
          id: updated.id,
          showtimeId: booking.showtime_id,
          bookingCode: updated.booking_code,
          customerName: updated.customer_name,
          customerEmail: updated.customer_email,
          refundAmountVnd: Number(updated.total_amount_vnd),
          releasedSeatCount: Number(releasedSeatCount),
          cancelledAt:
            updated.updated_at instanceof Date ? updated.updated_at.toISOString() : currentTime.toISOString(),
        };
      });

      emitSeatsChanged({ showtimeId: cancelled.showtimeId, reason: 'booking_cancelled' });

      const idempotencyKey = `cancel-booking:${cancelled.id}`;
      let refunded = false;
      let refundStatus = cancelled.refundAmountVnd > 0 ? 'pending_reconciliation' : 'not_applicable';

      if (cancelled.refundAmountVnd > 0) {
        let transactionId = null;
        let lastRefundErr = null;
        const retryDelays = Array.isArray(refundRetryDelaysMs) ? refundRetryDelaysMs : DEFAULT_REFUND_RETRY_DELAYS_MS;

        for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
          try {
            if (
              !paymentClient ||
              typeof paymentClient.listPayments !== 'function' ||
              typeof paymentClient.refund !== 'function'
            ) {
              throw new Error('Payment client chưa hỗ trợ tra cứu và hoàn tiền');
            }
            if (!transactionId) {
              const payments = await paymentClient.listPayments({
                bookingCode: cancelled.bookingCode,
                status: 'succeeded',
              });
              const targetTx = Array.isArray(payments) ? payments[0] : null;
              if (!targetTx?.id) {
                throw new Error(`Không tìm thấy giao dịch thanh toán thành công cho mã ${cancelled.bookingCode}`);
              }
              transactionId = targetTx.id;
            }
            await paymentClient.refund(transactionId, {
              reason: reason || 'Khách hàng hủy vé theo chính sách trước giờ chiếu',
              idempotencyKey,
            });
            refunded = true;
            refundStatus = 'refunded';
            lastRefundErr = null;
            break;
          } catch (err) {
            if (err?.code === 'PAYMENT_ALREADY_REFUNDED') {
              refunded = true;
              refundStatus = 'refunded';
              lastRefundErr = null;
              break;
            }
            lastRefundErr = err;
            const hasMoreAttempts = attempt < retryDelays.length;
            if (!hasMoreAttempts || !isRetryableRefundError(err)) {
              break;
            }
            const delayMs = retryDelays[attempt];
            if (delayMs > 0) {
              await new Promise((resolve) => setTimeout(resolve, delayMs));
            }
          }
        }

        if (!refunded && lastRefundErr) {
          refundStatus = 'pending_reconciliation';
          getLogger(logger)?.error(
            {
              reconciliationRequired: true,
              bookingId: cancelled.id,
              bookingCode: cancelled.bookingCode,
              transactionId,
              refundAmountVnd: cancelled.refundAmountVnd,
              idempotencyKey,
              err: lastRefundErr?.message,
            },
            'Hủy vé đã giải phóng ghế nhưng gọi Payment Service hoàn tiền thất bại - cần đối soát',
          );
        }
      }

      if (notificationClient && typeof notificationClient.sendBookingCancelled === 'function') {
        let ticket;
        try {
          ticket = (await loadBookingTicketDetails(db, cancelled.id)) ?? undefined;
        } catch (err) {
          getLogger(logger)?.error(
            { bookingId: cancelled.id, bookingCode: cancelled.bookingCode, err: err?.message },
            'Không nạp được chi tiết vé cho email xác nhận hủy',
          );
        }

        try {
          await notificationClient.sendBookingCancelled({
            to: cancelled.customerEmail,
            customerName: cancelled.customerName,
            bookingCode: cancelled.bookingCode,
            refundAmountVnd: cancelled.refundAmountVnd,
            refunded,
            ticket,
          });
        } catch (err) {
          getLogger(logger)?.error(
            { bookingId: cancelled.id, bookingCode: cancelled.bookingCode, err: err?.message },
            'Gửi email xác nhận hủy vé thất bại',
          );
        }
      }

      return {
        bookingCode: cancelled.bookingCode,
        status: 'cancelled',
        refundAmountVnd: cancelled.refundAmountVnd,
        refunded,
        refundStatus,
        releasedSeatCount: cancelled.releasedSeatCount,
        cancelledAt: cancelled.cancelledAt,
      };
    },
  };
}
