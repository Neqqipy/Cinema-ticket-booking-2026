import { useEffect, useMemo, useReducer, useRef } from 'react';
import { BOOKING_ACTIONS } from '@/features/booking/booking-constants';
import { BookingContext } from '@/features/booking/booking-context';
import {
  bookingReducer,
  canNavigateToStep,
  createInitialBookingState,
  getConcessionsSubtotalVnd,
  getSeatsSubtotalVnd,
  getTotalAmountVnd,
  getTotalConcessionsCount,
} from '@/features/booking/booking-reducer';

/**
 * Provider quản lý trạng thái luồng đặt vé theo mẫu Flux (`Context` + `useReducer`).
 * - Giữ state thuần trong bộ nhớ RAM (không lưu localStorage/sessionStorage).
 * - Tự điền sẵn thông tin liên hệ khi người dùng đã đăng nhập.
 * - Tự reset phiên đặt vé khi người dùng đăng xuất hoặc chuyển sang tài khoản khác
 *   để tránh lọt thông tin cá nhân giữa hai phiên trên cùng trình duyệt.
 */
export function BookingProvider({ user = null, initialState, children }) {
  const [state, dispatch] = useReducer(bookingReducer, initialState ?? user, (arg) =>
    initialState ? { ...createInitialBookingState(user), ...initialState } : createInitialBookingState(arg),
  );

  const previousUserIdRef = useRef(user?.id ?? null);

  useEffect(() => {
    const currentUserId = user?.id ?? null;
    const previousUserId = previousUserIdRef.current;

    if (previousUserId !== null && currentUserId !== previousUserId) {
      dispatch({ type: BOOKING_ACTIONS.RESET_BOOKING, payload: user });
    } else if (previousUserId === null && currentUserId !== null) {
      dispatch({ type: BOOKING_ACTIONS.SYNC_USER_CONTACT, payload: user });
    }

    previousUserIdRef.current = currentUserId;
  }, [user]);

  const actions = useMemo(
    () => ({
      selectShowtime: (showtime) => dispatch({ type: BOOKING_ACTIONS.SELECT_SHOWTIME, payload: showtime }),
      toggleSeat: (seat) => dispatch({ type: BOOKING_ACTIONS.TOGGLE_SEAT, payload: seat }),
      setSeats: (seats) => dispatch({ type: BOOKING_ACTIONS.SET_SEATS, payload: seats }),
      setHold: (hold) => dispatch({ type: BOOKING_ACTIONS.SET_HOLD, payload: hold }),
      clearHold: () => dispatch({ type: BOOKING_ACTIONS.CLEAR_HOLD }),
      setConcessionQty: (item) => dispatch({ type: BOOKING_ACTIONS.SET_CONCESSION_QTY, payload: item }),
      setContact: (patch) => dispatch({ type: BOOKING_ACTIONS.SET_CONTACT, payload: patch }),
      setPayment: (payment) => dispatch({ type: BOOKING_ACTIONS.SET_PAYMENT, payload: payment }),
      setError: (error) => dispatch({ type: BOOKING_ACTIONS.SET_ERROR, payload: error }),
      clearError: () => dispatch({ type: BOOKING_ACTIONS.CLEAR_ERROR }),
      goToStep: (step) => dispatch({ type: BOOKING_ACTIONS.GO_TO_STEP, payload: step }),
      nextStep: () => dispatch({ type: BOOKING_ACTIONS.NEXT_STEP }),
      prevStep: () => dispatch({ type: BOOKING_ACTIONS.PREV_STEP }),
      resetBooking: () => dispatch({ type: BOOKING_ACTIONS.RESET_BOOKING, payload: user }),
    }),
    [user],
  );

  const value = useMemo(() => {
    const seatsSubtotalVnd = getSeatsSubtotalVnd(state);
    const concessionsSubtotalVnd = getConcessionsSubtotalVnd(state);

    return {
      state,
      dispatch,
      ...actions,
      seatsSubtotalVnd,
      concessionsSubtotalVnd,
      totalAmountVnd: getTotalAmountVnd(state),
      totalConcessionsCount: getTotalConcessionsCount(state),
      canNavigateToStep: (targetStep) => canNavigateToStep(state, targetStep),
    };
  }, [state, actions]);

  return <BookingContext.Provider value={value}>{children}</BookingContext.Provider>;
}
