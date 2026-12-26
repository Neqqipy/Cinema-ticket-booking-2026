import {
  BOOKING_ACTIONS,
  BOOKING_CONTACT_MODE,
  BOOKING_STEP,
  BOOKING_STEPS,
} from '@/features/booking/booking-constants';

function toNonNegativeInt(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return 0;
  }
  return Math.round(numeric);
}

function normalizeSeat(seat) {
  const normalized = {
    id: seat.id,
    code: seat.code ?? '',
    seatType: seat.seatType ?? 'standard',
    priceVnd: toNonNegativeInt(seat.priceVnd),
  };
  if (typeof seat.coupleGroup === 'string' && seat.coupleGroup.trim()) {
    normalized.coupleGroup = seat.coupleGroup.trim();
  }
  return normalized;
}

function normalizeConcession(item, quantity) {
  return {
    id: item.id,
    name: item.name ?? '',
    unitPriceVnd: toNonNegativeInt(item.unitPriceVnd),
    quantity,
  };
}

/** Tạo object thông tin liên hệ ban đầu từ phiên đăng nhập (nếu có) hoặc chế độ khách vãng lai. */
export function buildContactFromUser(user) {
  if (user && typeof user === 'object' && user.id) {
    return {
      mode: BOOKING_CONTACT_MODE.CUSTOMER,
      fullName: user.fullName ?? '',
      email: user.email ?? '',
      phone: user.phone ?? '',
    };
  }

  return {
    mode: BOOKING_CONTACT_MODE.GUEST,
    fullName: '',
    email: '',
    phone: '',
  };
}

/** Tạo state khởi tạo cho một phiên đặt vé mới trong bộ nhớ RAM (không lưu localStorage/sessionStorage). */
export function createInitialBookingState(user = null) {
  return {
    step: BOOKING_STEP.SHOWTIME,
    showtime: null,
    selectedSeats: [],
    hold: null,
    concessions: [],
    contact: buildContactFromUser(user),
    contactTouched: false,
    payment: null,
    error: null,
  };
}

export const initialBookingState = Object.freeze(createInitialBookingState());

export function getStepIndex(step) {
  return BOOKING_STEPS.indexOf(step);
}

export function hasRequiredContact(contact) {
  if (!contact || typeof contact !== 'object') {
    return false;
  }
  return (
    typeof contact.fullName === 'string' &&
    contact.fullName.trim().length > 0 &&
    typeof contact.email === 'string' &&
    contact.email.trim().length > 0
  );
}

/**
 * Kiểm tra điều kiện tối thiểu trước khi cho phép chuyển tới `targetStep`:
 * - `seats`: đã chọn suất chiếu
 * - `concessions`, `contact`: đã chọn suất chiếu và ít nhất 1 ghế
 * - `payment`: đã đủ suất chiếu, ghế và thông tin liên hệ tối thiểu
 */
export function canNavigateToStep(state, targetStep) {
  const index = getStepIndex(targetStep);
  if (index === -1) {
    return false;
  }
  if (targetStep === BOOKING_STEP.SHOWTIME) {
    return true;
  }

  const hasShowtime = Boolean(state.showtime?.id);
  if (!hasShowtime) {
    return false;
  }
  if (targetStep === BOOKING_STEP.SEATS) {
    return true;
  }

  const hasSeats = state.selectedSeats.length > 0;
  if (!hasSeats) {
    return false;
  }
  if (targetStep === BOOKING_STEP.CONCESSIONS || targetStep === BOOKING_STEP.CONTACT) {
    return true;
  }

  return hasRequiredContact(state.contact);
}

/** Lùi bước hiện tại về bước hợp lệ cao nhất nếu dữ liệu vừa đổi làm bước đang đứng không còn hợp lệ. */
function ensureValidStep(nextState) {
  let index = getStepIndex(nextState.step);
  if (index === -1) {
    return { ...nextState, step: BOOKING_STEP.SHOWTIME };
  }
  while (index > 0 && !canNavigateToStep(nextState, BOOKING_STEPS[index])) {
    index -= 1;
  }
  const safeStep = BOOKING_STEPS[index];
  return safeStep === nextState.step ? nextState : { ...nextState, step: safeStep };
}

/** Tổng tiền vé (số nguyên VND). */
export function getSeatsSubtotalVnd(state) {
  return state.selectedSeats.reduce((sum, seat) => sum + toNonNegativeInt(seat.priceVnd), 0);
}

/** Tổng tiền combo bắp nước (số nguyên VND). */
export function getConcessionsSubtotalVnd(state) {
  return state.concessions.reduce((sum, item) => sum + toNonNegativeInt(item.unitPriceVnd) * item.quantity, 0);
}

/** Tổng cộng đơn đặt vé (số nguyên VND). */
export function getTotalAmountVnd(state) {
  return getSeatsSubtotalVnd(state) + getConcessionsSubtotalVnd(state);
}

/** Tổng số lượng món bắp nước đã chọn. */
export function getTotalConcessionsCount(state) {
  return state.concessions.reduce((sum, item) => sum + item.quantity, 0);
}

/** Hàm reducer thuần khiết quản lý toàn bộ luồng đặt vé theo mẫu Flux. */
export function bookingReducer(state, action) {
  if (!action || typeof action.type !== 'string') {
    return state;
  }

  switch (action.type) {
    case BOOKING_ACTIONS.SELECT_SHOWTIME: {
      const showtime = action.payload;
      if (!showtime || typeof showtime !== 'object' || !showtime.id) {
        return state;
      }
      if (state.showtime?.id === showtime.id) {
        return {
          ...state,
          step: BOOKING_STEP.SEATS,
          showtime: { ...showtime },
          error: null,
        };
      }
      return {
        ...state,
        step: BOOKING_STEP.SEATS,
        showtime: { ...showtime },
        selectedSeats: [],
        hold: null,
        concessions: [],
        payment: null,
        error: null,
      };
    }

    case BOOKING_ACTIONS.TOGGLE_SEAT: {
      if (!state.showtime?.id) {
        return state;
      }
      const seat = action.payload;
      if (!seat || typeof seat !== 'object' || !seat.id) {
        return state;
      }
      const exists = state.selectedSeats.some((item) => item.id === seat.id);
      const selectedSeats = exists
        ? state.selectedSeats.filter((item) => item.id !== seat.id)
        : [...state.selectedSeats, normalizeSeat(seat)];

      return ensureValidStep({
        ...state,
        selectedSeats,
        error: null,
      });
    }

    case BOOKING_ACTIONS.SET_SEATS: {
      if (!state.showtime?.id) {
        return state;
      }
      const incoming = Array.isArray(action.payload) ? action.payload : [];
      const seen = new Set();
      const selectedSeats = [];
      for (const seat of incoming) {
        if (seat && typeof seat === 'object' && seat.id && !seen.has(seat.id)) {
          seen.add(seat.id);
          selectedSeats.push(normalizeSeat(seat));
        }
      }
      return ensureValidStep({
        ...state,
        selectedSeats,
        error: null,
      });
    }

    case BOOKING_ACTIONS.SET_HOLD: {
      const hold = action.payload;
      if (!hold || typeof hold !== 'object' || !hold.holdToken) {
        return state;
      }
      return {
        ...state,
        hold: {
          holdToken: hold.holdToken,
          expiresAt: hold.expiresAt ?? null,
          showtimeId: hold.showtimeId ?? state.showtime?.id ?? null,
          seatIds: Array.isArray(hold.seatIds) ? [...hold.seatIds] : [],
        },
        error: null,
      };
    }

    case BOOKING_ACTIONS.CLEAR_HOLD: {
      if (state.hold === null) {
        return state;
      }
      return {
        ...state,
        hold: null,
      };
    }

    case BOOKING_ACTIONS.SET_CONCESSION_QTY: {
      if (!state.showtime?.id) {
        return state;
      }
      const item = action.payload;
      if (!item || typeof item !== 'object' || !item.id) {
        return state;
      }
      const quantity = Math.trunc(Number(item.quantity));
      if (!Number.isFinite(quantity) || quantity <= 0) {
        const concessions = state.concessions.filter((entry) => entry.id !== item.id);
        return concessions.length === state.concessions.length ? state : { ...state, concessions, error: null };
      }

      const exists = state.concessions.some((entry) => entry.id === item.id);
      const concessions = exists
        ? state.concessions.map((entry) =>
            entry.id === item.id
              ? normalizeConcession(
                  {
                    ...entry,
                    name: item.name ?? entry.name,
                    unitPriceVnd: item.unitPriceVnd ?? entry.unitPriceVnd,
                  },
                  quantity,
                )
              : entry,
          )
        : [...state.concessions, normalizeConcession(item, quantity)];

      return {
        ...state,
        concessions,
        error: null,
      };
    }

    case BOOKING_ACTIONS.SET_CONTACT: {
      const patch = action.payload;
      if (!patch || typeof patch !== 'object') {
        return state;
      }
      const nextMode =
        patch.mode === BOOKING_CONTACT_MODE.CUSTOMER || patch.mode === BOOKING_CONTACT_MODE.GUEST
          ? patch.mode
          : state.contact.mode;

      return ensureValidStep({
        ...state,
        contact: {
          ...state.contact,
          ...patch,
          mode: nextMode,
        },
        contactTouched: true,
        error: null,
      });
    }

    case BOOKING_ACTIONS.SYNC_USER_CONTACT: {
      const user = action.payload ?? null;
      if (state.contactTouched) {
        if (user?.id && state.contact.mode !== BOOKING_CONTACT_MODE.CUSTOMER) {
          return {
            ...state,
            contact: {
              ...state.contact,
              mode: BOOKING_CONTACT_MODE.CUSTOMER,
            },
          };
        }
        return state;
      }
      return {
        ...state,
        contact: buildContactFromUser(user),
      };
    }

    case BOOKING_ACTIONS.SET_PAYMENT: {
      const payment = action.payload;
      return {
        ...state,
        payment: payment && typeof payment === 'object' ? { ...payment } : null,
        error: null,
      };
    }

    case BOOKING_ACTIONS.SET_ERROR: {
      return {
        ...state,
        error: action.payload ?? null,
      };
    }

    case BOOKING_ACTIONS.CLEAR_ERROR: {
      if (state.error === null) {
        return state;
      }
      return {
        ...state,
        error: null,
      };
    }

    case BOOKING_ACTIONS.GO_TO_STEP: {
      const targetStep = action.payload;
      if (targetStep === state.step || !canNavigateToStep(state, targetStep)) {
        return state;
      }
      return {
        ...state,
        step: targetStep,
        error: null,
      };
    }

    case BOOKING_ACTIONS.NEXT_STEP: {
      const currentIndex = getStepIndex(state.step);
      const nextStep = BOOKING_STEPS[currentIndex + 1];
      if (!nextStep || !canNavigateToStep(state, nextStep)) {
        return state;
      }
      return {
        ...state,
        step: nextStep,
        error: null,
      };
    }

    case BOOKING_ACTIONS.PREV_STEP: {
      const currentIndex = getStepIndex(state.step);
      const prevStep = BOOKING_STEPS[currentIndex - 1];
      if (!prevStep) {
        return state;
      }
      return {
        ...state,
        step: prevStep,
        error: null,
      };
    }

    case BOOKING_ACTIONS.RESET_BOOKING: {
      return createInitialBookingState(action.payload ?? null);
    }

    default:
      return state;
  }
}
