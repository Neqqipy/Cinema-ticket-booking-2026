import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bookingConfirmationBodySchema } from '@cinema/shared-schemas/notification';
import { createDb } from '../src/db/knex.js';
import { loadBookingTicketDetails } from '../src/modules/bookings/booking-ticket-details.js';
import { signQrTicket } from '../src/modules/check-in/qr-signature.js';

const DB_URL = process.env.TEST_CORE_DATABASE_URL;

describe.skipIf(!DB_URL)('loadBookingTicketDetails (PostgreSQL 17)', () => {
  let db;
  let trx;
  let showtime;
  let bookingId;

  beforeAll(async () => {
    db = createDb(DB_URL);
    await db.migrate.rollback(undefined, true);
    await db.migrate.latest();
    await db.seed.run();
  });

  beforeEach(async () => {
    trx = await db.transaction();
    showtime = await trx('showtimes').where({ status: 'on_sale' }).orderBy('starts_at').first();
    [{ id: bookingId }] = await trx('bookings')
      .insert({
        booking_code: 'CVN-VE35TEST',
        showtime_id: showtime.id,
        customer_name: 'Nguyễn Văn An',
        customer_email: 'an@example.com',
        total_amount_vnd: 279000,
        status: 'confirmed',
      })
      .returning('id');
    const seats = await trx('seats')
      .where({ auditorium_id: showtime.auditorium_id })
      .whereIn('row_label', ['A', 'B'])
      .where('seat_number', 2);
    const [extraSeat] = await trx('seats')
      .insert({ auditorium_id: showtime.auditorium_id, row_label: 'AA', seat_number: 1, seat_type: 'standard' })
      .returning('*');
    await trx('booking_seats').insert(
      [extraSeat, ...seats].map((seat) => ({
        booking_id: bookingId,
        showtime_id: showtime.id,
        seat_id: seat.id,
        price_vnd: 95000,
      })),
    );
    // Rollback sau mỗi test để không làm bẩn CSDL.
    return () => trx.rollback();
  });

  afterAll(() => db?.destroy());

  it('trả đủ phim, rạp, phòng, giờ, ghế theo thứ tự hàng và combo, khớp schema của Notification Service', async () => {
    const concession = await trx('concessions').first();
    await trx('booking_concessions').insert({
      booking_id: bookingId,
      concession_id: concession.id,
      quantity: 2,
      unit_price_vnd: concession.price_vnd,
    });
    const movie = await trx('movies').where({ id: showtime.movie_id }).first();
    const cinema = await trx('cinemas').where({ id: showtime.cinema_id }).first();
    const auditorium = await trx('auditoriums').where({ id: showtime.auditorium_id }).first();

    const ticket = await loadBookingTicketDetails(trx, bookingId);

    expect(ticket).toEqual({
      movieTitle: movie.title,
      cinemaName: cinema.name,
      cinemaAddress: cinema.address,
      auditoriumName: auditorium.name,
      startsAt: showtime.starts_at.toISOString(),
      seats: ['A2', 'B2', 'AA1'],
      concessions: [{ name: concession.name, quantity: 2 }],
    });
    const body = {
      to: 'an@example.com',
      customerName: 'Nguyễn Văn An',
      bookingCode: 'CVN-VE35TEST',
      totalAmountVnd: 279000,
      qrPayload: signQrTicket({
        bookingCode: 'CVN-VE35TEST',
        showtimeId: showtime.id,
        secret: 'integration-test-qr-hmac-secret-0123456789abcdef',
      }).qrPayload,
      ticket,
    };
    expect(bookingConfirmationBodySchema.parse(body)).toEqual(body);
  });

  it('vẫn có danh sách ghế sau khi đơn bị hủy và ghế đã nhả', async () => {
    await trx('booking_seats').where({ booking_id: bookingId }).update({ is_active: false });

    const ticket = await loadBookingTicketDetails(trx, bookingId);

    expect(ticket.seats).toEqual(['A2', 'B2', 'AA1']);
    expect(ticket.concessions).toEqual([]);
  });

  it('trả null khi không có đơn', async () => {
    expect(await loadBookingTicketDetails(trx, '00000000-0000-4000-8000-000000000000')).toBeNull();
  });
});
