import { parseQrTicketInput } from '@cinema/shared-schemas/check-in';
import { formatDateTime } from '@/lib/intl';

export const CHECK_IN_FEEDBACK_KINDS = Object.freeze({
  SUCCESS: 'success',
  ALREADY_USED: 'already_used',
  WRONG_CINEMA: 'wrong_cinema',
  INVALID: 'invalid',
});

function sanitizeUserMessage(message, fallback) {
  if (typeof message !== 'string' || message.trim().length === 0) {
    return fallback;
  }
  const cleaned = message.replace(/\b[A-Z]{2,4}-\d{2,4}\b/g, '').trim();
  return cleaned || fallback;
}

/**
 * Chuẩn hóa chuỗi nhập tay hoặc dữ liệu quét từ mã QR sang payload cho `POST /api/v1/staff/check-in`.
 *
 * @param {string} rawInput
 * @returns {{ ok: true, method: 'qr' | 'manual', bookingCode: string, body: Record<string, string> } | { ok: false, message: string }}
 */
export function buildCheckInRequestPayload(rawInput) {
  if (typeof rawInput !== 'string') {
    return { ok: false, message: 'Vui lòng nhập mã đặt chỗ hoặc quét mã QR vé.' };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, message: 'Vui lòng nhập mã đặt chỗ hoặc quét mã QR vé.' };
  }

  const parsed = parseQrTicketInput(trimmed);
  if (!parsed.ok) {
    return { ok: false, message: parsed.message };
  }

  const looksLikeSignedPayload = trimmed.startsWith('{') || trimmed.includes('.');
  if (looksLikeSignedPayload && !parsed.signature) {
    return { ok: false, message: 'Mã QR thiếu chữ ký xác thực HMAC.' };
  }

  if (parsed.signature) {
    return {
      ok: true,
      method: 'qr',
      bookingCode: parsed.bookingCode,
      body: { qrPayload: trimmed },
    };
  }

  return {
    ok: true,
    method: 'manual',
    bookingCode: parsed.bookingCode,
    body: { bookingCode: parsed.bookingCode },
  };
}

function findDetailValue(details, fieldName) {
  if (!Array.isArray(details)) {
    return null;
  }
  const matched = details.find((item) => item && item.field === fieldName && typeof item.message === 'string');
  return matched ? matched.message : null;
}

/**
 * Phân loại lỗi API check-in thành 4 nhóm phản hồi trực quan cho nhân viên tại quầy.
 *
 * @param {unknown} error
 * @param {object} [options]
 * @param {string | null} [options.assignedCinemaName]
 * @param {string} [options.inputValue]
 */
export function classifyCheckInError(error, { assignedCinemaName = null, inputValue = '' } = {}) {
  const status = typeof error?.status === 'number' ? error.status : 0;
  const code = typeof error?.code === 'string' ? error.code : 'UNKNOWN_ERROR';
  const serverMessage = sanitizeUserMessage(error?.message, 'Không thể xác thực vé lúc này. Vui lòng thử lại.');

  if (code === 'ALREADY_CHECKED_IN') {
    const checkedInAtIso = findDetailValue(error?.details, 'checkedInAt');
    const checkedInAtLabel = checkedInAtIso ? formatDateTime(checkedInAtIso) : null;
    return {
      kind: CHECK_IN_FEEDBACK_KINDS.ALREADY_USED,
      title: 'Vé đã được sử dụng',
      description: checkedInAtLabel
        ? `Vé đã được soát vào rạp lúc ${checkedInAtLabel}. Không cho phép quét lại.`
        : serverMessage,
      checkedInAtLabel,
      code,
      inputValue,
    };
  }

  if (status === 404 || code === 'BOOKING_NOT_FOUND') {
    const cinemaScopeNote = assignedCinemaName
      ? `Không tìm thấy vé hợp lệ tại cụm rạp ${assignedCinemaName}. Vé có thể sai mã hoặc thuộc cụm rạp khác.`
      : 'Không tìm thấy vé thuộc cụm rạp bạn phụ trách. Vé có thể sai mã hoặc thuộc cụm rạp khác.';
    return {
      kind: CHECK_IN_FEEDBACK_KINDS.WRONG_CINEMA,
      title: 'Sai cụm rạp hoặc không tìm thấy vé',
      description: cinemaScopeNote,
      checkedInAtLabel: null,
      code,
      inputValue,
    };
  }

  if (code === 'BOOKING_NOT_PAID') {
    return {
      kind: CHECK_IN_FEEDBACK_KINDS.INVALID,
      title: 'Vé chưa thanh toán',
      description: serverMessage,
      checkedInAtLabel: null,
      code,
      inputValue,
    };
  }

  if (code === 'BOOKING_CANCELLED' || code === 'BOOKING_EXPIRED') {
    return {
      kind: CHECK_IN_FEEDBACK_KINDS.INVALID,
      title: 'Vé đã hủy hoặc hết hạn',
      description: serverMessage,
      checkedInAtLabel: null,
      code,
      inputValue,
    };
  }

  if (code === 'SHOWTIME_CANCELLED' || code === 'SHOWTIME_NOT_OPEN_FOR_CHECK_IN') {
    return {
      kind: CHECK_IN_FEEDBACK_KINDS.INVALID,
      title: 'Suất chiếu không hợp lệ để soát vé',
      description: serverMessage,
      checkedInAtLabel: null,
      code,
      inputValue,
    };
  }

  if (code === 'INVALID_QR_SIGNATURE' || status === 422) {
    return {
      kind: CHECK_IN_FEEDBACK_KINDS.INVALID,
      title: 'Mã QR hoặc mã đặt chỗ không hợp lệ',
      description: serverMessage,
      checkedInAtLabel: null,
      code,
      inputValue,
    };
  }

  if (status === 429 || code === 'CHECK_IN_RATE_LIMITED') {
    return {
      kind: CHECK_IN_FEEDBACK_KINDS.INVALID,
      title: 'Thao tác quá nhanh',
      description: serverMessage,
      checkedInAtLabel: null,
      code,
      inputValue,
    };
  }

  if (status === 403 || code === 'CINEMA_SCOPE_REQUIRED' || code === 'FORBIDDEN') {
    return {
      kind: CHECK_IN_FEEDBACK_KINDS.INVALID,
      title: 'Không đủ quyền soát vé',
      description: serverMessage,
      checkedInAtLabel: null,
      code,
      inputValue,
    };
  }

  return {
    kind: CHECK_IN_FEEDBACK_KINDS.INVALID,
    title: 'Soát vé không thành công',
    description: serverMessage,
    checkedInAtLabel: null,
    code,
    inputValue,
  };
}

/**
 * Phát âm báo ngắn bằng Web Audio API cho kết quả soát vé.
 * Tự động bỏ qua an toàn khi tắt âm hoặc môi trường không hỗ trợ AudioContext.
 *
 * @param {'success' | 'already_used' | 'wrong_cinema' | 'invalid'} kind
 * @param {{ enabled?: boolean }} [options]
 */
export function playCheckInTone(kind, { enabled = true } = {}) {
  if (!enabled || typeof window === 'undefined') {
    return;
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (typeof AudioCtx !== 'function') {
    return;
  }

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const scheduleBeep = (frequency, startOffset, duration, type = 'sine', peakGain = 0.14) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === CHECK_IN_FEEDBACK_KINDS.SUCCESS) {
      scheduleBeep(880, 0, 0.1, 'sine', 0.12);
      scheduleBeep(1174.66, 0.1, 0.16, 'sine', 0.14);
    } else if (kind === CHECK_IN_FEEDBACK_KINDS.ALREADY_USED) {
      scheduleBeep(523.25, 0, 0.11, 'triangle', 0.14);
      scheduleBeep(440, 0.14, 0.14, 'triangle', 0.14);
    } else {
      scheduleBeep(240, 0, 0.14, 'sawtooth', 0.09);
      scheduleBeep(185, 0.16, 0.18, 'sawtooth', 0.09);
    }

    setTimeout(() => {
      if (typeof ctx.close === 'function') {
        ctx.close().catch(() => {});
      }
    }, 600);
  } catch {
    // Trình duyệt chưa cho phép phát âm thanh hoặc không có thiết bị audio.
  }
}
