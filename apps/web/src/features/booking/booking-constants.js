export const BOOKING_STEP = Object.freeze({
  SHOWTIME: 'showtime',
  SEATS: 'seats',
  CONCESSIONS: 'concessions',
  CONTACT: 'contact',
  PAYMENT: 'payment',
});

/** Thứ tự cố định 5 bước của luồng đặt vé theo mẫu Flux. */
export const BOOKING_STEPS = Object.freeze([
  BOOKING_STEP.SHOWTIME,
  BOOKING_STEP.SEATS,
  BOOKING_STEP.CONCESSIONS,
  BOOKING_STEP.CONTACT,
  BOOKING_STEP.PAYMENT,
]);

export const BOOKING_STEP_LABELS = Object.freeze({
  [BOOKING_STEP.SHOWTIME]: 'Chọn suất chiếu',
  [BOOKING_STEP.SEATS]: 'Chọn ghế',
  [BOOKING_STEP.CONCESSIONS]: 'Bắp nước',
  [BOOKING_STEP.CONTACT]: 'Thông tin người đặt',
  [BOOKING_STEP.PAYMENT]: 'Thanh toán',
});

export const BOOKING_CONTACT_MODE = Object.freeze({
  GUEST: 'guest',
  CUSTOMER: 'customer',
});

export const BOOKING_ACTIONS = Object.freeze({
  SELECT_SHOWTIME: 'booking/selectShowtime',
  TOGGLE_SEAT: 'booking/toggleSeat',
  SET_SEATS: 'booking/setSeats',
  SET_HOLD: 'booking/setHold',
  CLEAR_HOLD: 'booking/clearHold',
  SET_CONCESSION_QTY: 'booking/setConcessionQty',
  SET_CONTACT: 'booking/setContact',
  SYNC_USER_CONTACT: 'booking/syncUserContact',
  SET_PAYMENT: 'booking/setPayment',
  SET_ERROR: 'booking/setError',
  CLEAR_ERROR: 'booking/clearError',
  GO_TO_STEP: 'booking/goToStep',
  NEXT_STEP: 'booking/nextStep',
  PREV_STEP: 'booking/prevStep',
  RESET_BOOKING: 'booking/resetBooking',
});
