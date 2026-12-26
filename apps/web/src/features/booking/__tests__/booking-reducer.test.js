import { describe, expect, it } from 'vitest';
import {
  BOOKING_ACTIONS,
  BOOKING_CONTACT_MODE,
  BOOKING_STEP,
  BOOKING_STEPS,
} from '@/features/booking/booking-constants';
import {
  bookingReducer,
  canNavigateToStep,
  createInitialBookingState,
  getConcessionsSubtotalVnd,
  getSeatsSubtotalVnd,
  getTotalAmountVnd,
  getTotalConcessionsCount,
  initialBookingState,
} from '@/features/booking/booking-reducer';

const sampleShowtime = {
  id: 'st-01',
  movieTitle: 'Mai',
  cinemaName: 'CineVN Nguyễn Văn Cừ',
  auditoriumName: 'Phòng 01',
  startsAt: '2026-12-20T12:30:00Z',
  format: '2D',
};

const seatA1 = { id: 'seat-a1', code: 'A1', seatType: 'standard', priceVnd: 95000 };
const seatB5 = { id: 'seat-b5', code: 'B5', seatType: 'vip', priceVnd: 120000 };
const combo1 = { id: 'combo-1', name: 'Combo Bắp Nước Đôi', unitPriceVnd: 89000 };
const combo2 = { id: 'combo-2', name: 'Nước Ngọt Lớn', unitPriceVnd: 35000 };

describe('bookingReducer (hàm thuần khiết Flux)', () => {
  it('khởi tạo đúng state mặc định cho khách vãng lai và cho tài khoản đã đăng nhập', () => {
    expect(BOOKING_STEPS).toEqual(['showtime', 'seats', 'concessions', 'contact', 'payment']);
    expect(initialBookingState).toMatchObject({
      step: BOOKING_STEP.SHOWTIME,
      showtime: null,
      selectedSeats: [],
      concessions: [],
      contact: { mode: BOOKING_CONTACT_MODE.GUEST, fullName: '', email: '', phone: '' },
      contactTouched: false,
      payment: null,
      error: null,
    });

    const customerState = createInitialBookingState({
      id: 'u-1',
      fullName: 'Nguyễn Văn An',
      email: 'customer01@cinemavn.demo',
      phone: '0901000004',
    });
    expect(customerState.contact).toEqual({
      mode: BOOKING_CONTACT_MODE.CUSTOMER,
      fullName: 'Nguyễn Văn An',
      email: 'customer01@cinemavn.demo',
      phone: '0901000004',
    });
  });

  it('SELECT_SHOWTIME cập nhật suất chiếu, sang bước seats và reset dữ liệu cũ khi đổi suất', () => {
    let state = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });
    state = bookingReducer(state, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatA1 });
    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONCESSION_QTY,
      payload: { ...combo1, quantity: 2 },
    });
    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_PAYMENT,
      payload: { paymentId: 'pay-1', status: 'pending' },
    });

    const nextShowtime = { ...sampleShowtime, id: 'st-02', startsAt: '2026-12-20T15:00:00Z' };
    const updated = bookingReducer(state, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: nextShowtime,
    });

    expect(updated.step).toBe(BOOKING_STEP.SEATS);
    expect(updated.showtime.id).toBe('st-02');
    expect(updated.selectedSeats).toEqual([]);
    expect(updated.concessions).toEqual([]);
    expect(updated.payment).toBeNull();
    expect(state.selectedSeats).toHaveLength(1);
  });

  it('SELECT_SHOWTIME với đúng id đang chọn thì giữ nguyên ghế và combo, chuyển về bước seats', () => {
    let state = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });
    state = bookingReducer(state, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatA1 });
    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONCESSION_QTY,
      payload: { ...combo1, quantity: 2 },
    });
    state = bookingReducer(state, { type: BOOKING_ACTIONS.GO_TO_STEP, payload: BOOKING_STEP.SHOWTIME });

    const reselected = bookingReducer(state, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: { ...sampleShowtime },
    });

    expect(reselected.step).toBe(BOOKING_STEP.SEATS);
    expect(reselected.selectedSeats).toEqual([seatA1]);
    expect(reselected.concessions).toEqual([{ ...combo1, quantity: 2 }]);
  });

  it('TOGGLE_SEAT thêm ghế mới và bỏ ghế đã chọn mà không mutate state cũ', () => {
    const start = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });

    const added = bookingReducer(start, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatA1 });
    const addedTwo = bookingReducer(added, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatB5 });
    const removedOne = bookingReducer(addedTwo, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatA1 });

    expect(start.selectedSeats).toEqual([]);
    expect(added.selectedSeats).toEqual([seatA1]);
    expect(addedTwo.selectedSeats).toEqual([seatA1, seatB5]);
    expect(removedOne.selectedSeats).toEqual([seatB5]);
  });

  it('SET_SEATS thay thế danh sách ghế và loại bỏ ghế trùng id', () => {
    const start = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });
    const updated = bookingReducer(start, {
      type: BOOKING_ACTIONS.SET_SEATS,
      payload: [seatA1, seatB5, seatA1, { code: 'INVALID' }],
    });

    expect(updated.selectedSeats).toEqual([seatA1, seatB5]);
  });

  it('bỏ hết ghế (TOGGLE_SEAT / SET_SEATS) ở bước sau sẽ tự lùi về bước seats', () => {
    let state = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });
    state = bookingReducer(state, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatA1 });
    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONTACT,
      payload: { fullName: 'Nguyễn Văn An', email: 'an@example.com' },
    });
    state = bookingReducer(state, { type: BOOKING_ACTIONS.GO_TO_STEP, payload: BOOKING_STEP.PAYMENT });
    expect(state.step).toBe(BOOKING_STEP.PAYMENT);

    const afterToggleOut = bookingReducer(state, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatA1 });
    expect(afterToggleOut.selectedSeats).toEqual([]);
    expect(afterToggleOut.step).toBe(BOOKING_STEP.SEATS);

    const afterClearSeats = bookingReducer(state, { type: BOOKING_ACTIONS.SET_SEATS, payload: [] });
    expect(afterClearSeats.selectedSeats).toEqual([]);
    expect(afterClearSeats.step).toBe(BOOKING_STEP.SEATS);

    // Xóa trắng thông tin liên hệ khi đang ở bước payment sẽ lùi về bước contact
    const afterEmptyContact = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONTACT,
      payload: { email: '' },
    });
    expect(afterEmptyContact.step).toBe(BOOKING_STEP.CONTACT);
  });

  it('bỏ qua TOGGLE_SEAT, SET_SEATS và SET_CONCESSION_QTY khi chưa chọn suất chiếu', () => {
    expect(bookingReducer(initialBookingState, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatA1 })).toBe(
      initialBookingState,
    );
    expect(bookingReducer(initialBookingState, { type: BOOKING_ACTIONS.SET_SEATS, payload: [seatA1] })).toBe(
      initialBookingState,
    );
    expect(
      bookingReducer(initialBookingState, {
        type: BOOKING_ACTIONS.SET_CONCESSION_QTY,
        payload: { ...combo1, quantity: 1 },
      }),
    ).toBe(initialBookingState);
  });

  it('SET_CONCESSION_QTY thêm, cập nhật và xóa combo khi số lượng <= 0', () => {
    const start = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });
    let state = bookingReducer(start, {
      type: BOOKING_ACTIONS.SET_CONCESSION_QTY,
      payload: { ...combo1, quantity: 2 },
    });
    expect(state.concessions).toEqual([{ ...combo1, quantity: 2 }]);

    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONCESSION_QTY,
      payload: { id: combo1.id, quantity: 3 },
    });
    expect(state.concessions).toEqual([{ ...combo1, quantity: 3 }]);

    const cleared = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONCESSION_QTY,
      payload: { id: combo1.id, quantity: 0 },
    });
    expect(cleared.concessions).toEqual([]);

    const negative = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONCESSION_QTY,
      payload: { id: combo1.id, quantity: -2 },
    });
    expect(negative.concessions).toEqual([]);
  });

  it('SET_CONTACT đánh dấu contactTouched; SYNC_USER_CONTACT giữ thông tin đã nhập và đổi mode sang customer', () => {
    const edited = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SET_CONTACT,
      payload: { fullName: 'Trần Khách', email: 'khach@example.com', phone: '0912345678' },
    });

    expect(edited.contact).toEqual({
      mode: BOOKING_CONTACT_MODE.GUEST,
      fullName: 'Trần Khách',
      email: 'khach@example.com',
      phone: '0912345678',
    });
    expect(edited.contactTouched).toBe(true);

    const afterSync = bookingReducer(edited, {
      type: BOOKING_ACTIONS.SYNC_USER_CONTACT,
      payload: { id: 'u-1', fullName: 'Tài khoản khác', email: 'other@example.com' },
    });
    expect(afterSync.contact).toEqual({
      mode: BOOKING_CONTACT_MODE.CUSTOMER,
      fullName: 'Trần Khách',
      email: 'khach@example.com',
      phone: '0912345678',
    });
  });

  it('SYNC_USER_CONTACT tự điền thông tin người dùng khi form chưa bị chỉnh tay', () => {
    const synced = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SYNC_USER_CONTACT,
      payload: { id: 'u-2', fullName: 'Phạm Thị Bình', email: 'customer02@cinemavn.demo', phone: '0901000005' },
    });

    expect(synced.contact).toEqual({
      mode: BOOKING_CONTACT_MODE.CUSTOMER,
      fullName: 'Phạm Thị Bình',
      email: 'customer02@cinemavn.demo',
      phone: '0901000005',
    });
  });

  it('chặn chuyển bước (NEXT_STEP / GO_TO_STEP) khi chưa đủ điều kiện tiên quyết', () => {
    expect(canNavigateToStep(initialBookingState, BOOKING_STEP.SEATS)).toBe(false);
    expect(bookingReducer(initialBookingState, { type: BOOKING_ACTIONS.NEXT_STEP })).toBe(initialBookingState);

    const withShowtime = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });
    expect(canNavigateToStep(withShowtime, BOOKING_STEP.CONCESSIONS)).toBe(false);
    expect(bookingReducer(withShowtime, { type: BOOKING_ACTIONS.NEXT_STEP })).toBe(withShowtime);

    const withSeat = bookingReducer(withShowtime, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatA1 });
    expect(canNavigateToStep(withSeat, BOOKING_STEP.CONCESSIONS)).toBe(true);
    expect(canNavigateToStep(withSeat, BOOKING_STEP.PAYMENT)).toBe(false);

    const blockedPayment = bookingReducer(withSeat, {
      type: BOOKING_ACTIONS.GO_TO_STEP,
      payload: BOOKING_STEP.PAYMENT,
    });
    expect(blockedPayment).toBe(withSeat);
  });

  it('đi trọn 5 bước hợp lệ theo thứ tự và PREV_STEP lùi bước an toàn', () => {
    let state = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });
    expect(state.step).toBe(BOOKING_STEP.SEATS);

    state = bookingReducer(state, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seatA1 });
    state = bookingReducer(state, { type: BOOKING_ACTIONS.NEXT_STEP });
    expect(state.step).toBe(BOOKING_STEP.CONCESSIONS);

    state = bookingReducer(state, { type: BOOKING_ACTIONS.NEXT_STEP });
    expect(state.step).toBe(BOOKING_STEP.CONTACT);

    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONTACT,
      payload: { fullName: 'Nguyễn Văn An', email: 'an@example.com' },
    });
    state = bookingReducer(state, { type: BOOKING_ACTIONS.NEXT_STEP });
    expect(state.step).toBe(BOOKING_STEP.PAYMENT);

    // Đang ở bước cuối thì NEXT_STEP giữ nguyên state
    expect(bookingReducer(state, { type: BOOKING_ACTIONS.NEXT_STEP })).toBe(state);

    state = bookingReducer(state, { type: BOOKING_ACTIONS.PREV_STEP });
    expect(state.step).toBe(BOOKING_STEP.CONTACT);

    // Đang ở bước đầu thì PREV_STEP giữ nguyên state
    expect(bookingReducer(initialBookingState, { type: BOOKING_ACTIONS.PREV_STEP })).toBe(initialBookingState);
  });

  it('tính chính xác tiền ghế, tiền bắp nước và tổng đơn theo số nguyên VND', () => {
    let state = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });
    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_SEATS,
      payload: [seatA1, seatB5],
    });
    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONCESSION_QTY,
      payload: { ...combo1, quantity: 2 },
    });
    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_CONCESSION_QTY,
      payload: { ...combo2, quantity: 1 },
    });

    expect(getSeatsSubtotalVnd(state)).toBe(215000);
    expect(getConcessionsSubtotalVnd(state)).toBe(213000);
    expect(getTotalAmountVnd(state)).toBe(428000);
    expect(getTotalConcessionsCount(state)).toBe(3);
  });

  it('SET_PAYMENT, SET_ERROR, CLEAR_ERROR và RESET_BOOKING hoạt động đúng', () => {
    let state = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SET_ERROR,
      payload: 'Ghế A1 vừa được người khác giữ',
    });
    expect(state.error).toBe('Ghế A1 vừa được người khác giữ');

    state = bookingReducer(state, { type: BOOKING_ACTIONS.CLEAR_ERROR });
    expect(state.error).toBeNull();

    state = bookingReducer(state, {
      type: BOOKING_ACTIONS.SET_PAYMENT,
      payload: { paymentId: 'pay-99', status: 'paid', bookingCode: 'CVN-8821' },
    });
    expect(state.payment).toEqual({ paymentId: 'pay-99', status: 'paid', bookingCode: 'CVN-8821' });

    const reset = bookingReducer(state, { type: BOOKING_ACTIONS.RESET_BOOKING });
    expect(reset).toEqual(createInitialBookingState());
  });

  it('bỏ qua action lạ hoặc payload thiếu dữ liệu bắt buộc', () => {
    expect(bookingReducer(initialBookingState, { type: 'booking/unknown' })).toBe(initialBookingState);
    expect(bookingReducer(initialBookingState, null)).toBe(initialBookingState);
    expect(bookingReducer(initialBookingState, { type: BOOKING_ACTIONS.SELECT_SHOWTIME, payload: {} })).toBe(
      initialBookingState,
    );
    expect(bookingReducer(initialBookingState, { type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: null })).toBe(
      initialBookingState,
    );
  });

  it('SET_HOLD và CLEAR_HOLD quản lý phiên giữ ghế trong RAM và tự xóa khi đổi suất chiếu', () => {
    const selected = bookingReducer(initialBookingState, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: sampleShowtime,
    });
    const held = bookingReducer(selected, {
      type: BOOKING_ACTIONS.SET_HOLD,
      payload: {
        holdToken: 'token-1234567890123456',
        expiresAt: '2026-12-26T12:07:00.000Z',
        seatIds: [seatA1.id],
      },
    });
    expect(held.hold).toEqual({
      holdToken: 'token-1234567890123456',
      expiresAt: '2026-12-26T12:07:00.000Z',
      showtimeId: sampleShowtime.id,
      seatIds: [seatA1.id],
    });

    const switched = bookingReducer(held, {
      type: BOOKING_ACTIONS.SELECT_SHOWTIME,
      payload: { ...sampleShowtime, id: 'st-other' },
    });
    expect(switched.hold).toBeNull();

    const cleared = bookingReducer(held, { type: BOOKING_ACTIONS.CLEAR_HOLD });
    expect(cleared.hold).toBeNull();
  });
});
