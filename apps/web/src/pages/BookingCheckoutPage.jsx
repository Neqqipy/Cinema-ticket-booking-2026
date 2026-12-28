import { useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { calculateOrderTotal } from '@cinema/shared-schemas/pricing';
import { AlertCircle, ArrowLeft, CheckCircle2, Clock } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast-context';
import { AuthStoreContext } from '@/features/auth/auth-context';
import { authStore as defaultAuthStore } from '@/features/auth/auth-store';
import { useBooking } from '@/features/booking/booking-context';
import { BookingResultCard } from '@/features/booking/BookingResultCard';
import { BookingSummaryCard } from '@/features/booking/BookingSummaryCard';
import {
  sanitizeBookingErrorMessage,
  useAvailableConcessionsQuery,
  useCreateBookingMutation,
  useShowtimePricingRulesQuery,
} from '@/features/booking/checkout-api';
import { CheckoutContactForm } from '@/features/booking/CheckoutContactForm';
import { ConcessionSelector } from '@/features/booking/ConcessionSelector';
import { formatCurrency } from '@/lib/intl';
import { buildShowtimeSeatsPath, PATHS } from '@/routes/paths';

const FORM_ID = 'booking-checkout-contact-form';
const INVALIDATING_HOLD_CODES = new Set([
  'PAYMENT_SERVICE_UNAVAILABLE',
  'HOLD_EXPIRED_OR_INVALID',
  'SEAT_ALREADY_BOOKED',
  'SEAT_UNAVAILABLE',
  'SHOWTIME_NOT_AVAILABLE',
]);

/**
 * Trang hoàn tất đặt vé (`/showtimes/:showtimeId/checkout`):
 * - Bước 3-5 của luồng đặt vé SPA: chọn combo bắp nước, nhập thông tin Customer/Guest, tạo đơn thanh toán và hiện vé QR.
 * - Xử lý sạch các trạng thái biên: F5 mất state RAM, hết hạn TTL giữ ghế và lỗi từ server (409/422/429/502).
 */
export function BookingCheckoutPage({ showtimeId: propShowtimeId }) {
  const params = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const showtimeId = propShowtimeId ?? params.showtimeId ?? '';

  const {
    state: bookingState,
    concessionsSubtotalVnd,
    setConcessionQty,
    setContact,
    setPayment,
    clearHold,
    resetBooking,
  } = useBooking();

  const activeAuthStore = useContext(AuthStoreContext) ?? defaultAuthStore;
  const authSession = useSyncExternalStore(
    activeAuthStore.subscribe,
    activeAuthStore.getSession,
    activeAuthStore.getSession,
  );
  const currentUser = authSession?.user ?? null;
  const currentAccessToken = authSession?.accessToken ?? null;
  const isCustomer = Boolean(currentUser?.id);

  const [completedBooking, setCompletedBooking] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [pendingCustomer, setPendingCustomer] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const showtime = bookingState.showtime?.id === showtimeId ? bookingState.showtime : null;
  const selectedSeats = useMemo(
    () => (showtime ? bookingState.selectedSeats : []),
    [showtime, bookingState.selectedSeats],
  );
  const hold = bookingState.hold?.showtimeId === showtimeId ? bookingState.hold : null;
  const holdExpiresAt = hold?.expiresAt ?? null;

  const hasValidHoldSession = Boolean(showtime && selectedSeats.length > 0 && hold?.holdToken);
  const remainingSeconds = holdExpiresAt
    ? Math.max(0, Math.ceil((new Date(holdExpiresAt).getTime() - nowMs) / 1000))
    : 0;
  const isHoldExpired = hasValidHoldSession && Boolean(holdExpiresAt) && remainingSeconds === 0;

  useEffect(() => {
    if (!holdExpiresAt || completedBooking) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [holdExpiresAt, completedBooking]);

  const concessionsQuery = useAvailableConcessionsQuery({ enabled: hasValidHoldSession && !completedBooking });
  const pricingRulesQuery = useShowtimePricingRulesQuery(showtime?.format, {
    enabled: hasValidHoldSession && !completedBooking && Boolean(showtime?.format),
  });
  const createBookingMutation = useCreateBookingMutation();

  const estimatedTicketsTotalVnd = useMemo(() => {
    if (!showtime?.format || !showtime?.startsAt || selectedSeats.length === 0) {
      return 0;
    }
    const rules = pricingRulesQuery.data ?? [];
    if (rules.length === 0) {
      return selectedSeats.reduce((sum, seat) => sum + (Number(seat.priceVnd) || 0), 0);
    }
    try {
      const calc = calculateOrderTotal({
        format: showtime.format,
        startsAt: showtime.startsAt,
        seats: selectedSeats.map((seat) => ({
          seatId: seat.id,
          seatType: seat.seatType,
          coupleGroup: seat.coupleGroup ?? null,
        })),
        pricingRules: rules,
      });
      return calc.ticketsTotalVnd;
    } catch {
      return selectedSeats.reduce((sum, seat) => sum + (Number(seat.priceVnd) || 0), 0);
    }
  }, [showtime, selectedSeats, pricingRulesQuery.data]);

  const isPricingReady = !pricingRulesQuery.isLoading;
  const isPricingUnavailable =
    isPricingReady && selectedSeats.length > 0 && (pricingRulesQuery.isError || estimatedTicketsTotalVnd <= 0);
  const estimatedTotalAmountVnd = estimatedTicketsTotalVnd + concessionsSubtotalVnd;

  const contactDefaults = useMemo(
    () => ({
      name: bookingState.contact.fullName || currentUser?.fullName || '',
      email: bookingState.contact.email || currentUser?.email || '',
      phone: bookingState.contact.phone || currentUser?.phone || '',
    }),
    [bookingState.contact, currentUser],
  );

  const handleContactValuesChange = useCallback(
    (patch) => {
      setContact(patch);
    },
    [setContact],
  );

  function handleCheckoutSubmit(formValues) {
    if (!hasValidHoldSession || isHoldExpired) {
      return;
    }

    setSubmitError(null);
    const trimmedPhone = typeof formValues.phone === 'string' ? formValues.phone.trim() : '';
    const customerPayload = {
      name: formValues.name.trim(),
      email: formValues.email.trim(),
      ...(trimmedPhone ? { phone: trimmedPhone } : {}),
    };
    setPendingCustomer(customerPayload);
  }

  async function handleConfirmPayment() {
    if (!pendingCustomer || !hasValidHoldSession || isHoldExpired) {
      setPendingCustomer(null);
      return;
    }

    setSubmitError(null);
    const customerPayload = pendingCustomer;

    try {
      const booking = await createBookingMutation.mutateAsync({
        showtimeId,
        holdToken: hold.holdToken,
        accessToken: currentAccessToken,
        concessions: bookingState.concessions,
        customer: customerPayload,
      });
      setPendingCustomer(null);
      setCompletedBooking(booking);
      setPayment(booking.payment);
      clearHold();
      toast.success('Đã tạo đơn đặt vé', `Mã đặt chỗ ${booking.bookingCode}`);
    } catch (err) {
      setPendingCustomer(null);
      const message = sanitizeBookingErrorMessage(
        err?.message,
        'Không thể tạo đơn đặt vé lúc này, vui lòng thử lại sau.',
      );
      const shouldClearHold =
        err?.status === 502 ||
        (err?.status === 409 && INVALIDATING_HOLD_CODES.has(err?.code)) ||
        INVALIDATING_HOLD_CODES.has(err?.code);
      if (shouldClearHold) {
        clearHold();
      }
      setSubmitError({
        status: err?.status ?? 500,
        code: err?.code ?? 'BOOKING_ERROR',
        message,
      });
      toast.error('Đặt vé chưa thành công', message);
    }
  }

  const seatsPath = buildShowtimeSeatsPath(showtimeId);

  const renderStepper = (activeStep) => (
    <nav aria-label="Tiến trình đặt vé" className="flex flex-wrap items-center gap-2 text-xs font-semibold">
      {activeStep >= 2 ? (
        <Link
          to={seatsPath}
          className="rounded-full border border-border bg-card px-3 py-1.5 text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
        >
          1. Chọn ghế
        </Link>
      ) : (
        <span className="rounded-full border border-border bg-card px-3 py-1.5 text-muted-foreground">1. Chọn ghế</span>
      )}
      <span
        aria-current={activeStep === 2 ? 'step' : undefined}
        className={
          activeStep === 2
            ? 'rounded-full bg-primary px-3 py-1.5 text-primary-foreground shadow-xs'
            : 'rounded-full border border-border bg-card px-3 py-1.5 text-muted-foreground'
        }
      >
        2. Thông tin &amp; Thanh toán
      </span>
      <span
        aria-current={activeStep === 3 ? 'step' : undefined}
        className={
          activeStep === 3
            ? 'rounded-full bg-primary px-3 py-1.5 text-primary-foreground shadow-xs'
            : 'rounded-full border border-border bg-card px-3 py-1.5 text-muted-foreground'
        }
      >
        3. Vé QR
      </span>
    </nav>
  );

  if (completedBooking) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-6 px-3 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400">
              THANH TOÁN AN TOÀN
            </p>
            <h1 className="text-xl font-bold tracking-tight text-balance text-foreground sm:text-2xl">
              Hoàn tất thanh toán vé
            </h1>
          </div>
          {renderStepper(3)}
        </div>

        <BookingResultCard
          booking={completedBooking}
          showtime={showtime}
          onStartNewBooking={() => {
            resetBooking();
            navigate(PATHS.showtimes);
          }}
        />
      </div>
    );
  }

  if (!hasValidHoldSession) {
    const isPaymentUnavailable = submitError?.code === 'PAYMENT_SERVICE_UNAVAILABLE' || submitError?.status === 502;
    const emptyTitle = isPaymentUnavailable
      ? 'Không thể kết nối cổng thanh toán'
      : 'Phiên giữ ghế đã hết hạn hoặc bị làm mới';
    return (
      <div className="mx-auto w-full max-w-2xl px-3 py-10 sm:px-6">
        <Card>
          <CardHeader>
            <h1 className="flex items-center gap-2 text-lg leading-snug font-bold tracking-tight text-balance text-card-foreground">
              {isPaymentUnavailable ? (
                <AlertCircle className="h-5 w-5 text-destructive" aria-hidden="true" />
              ) : (
                <Clock className="h-5 w-5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              )}
              <span>{emptyTitle}</span>
            </h1>
            <CardDescription role={submitError ? 'alert' : undefined}>
              {submitError?.message ||
                'Vì lý do bảo mật, trạng thái chọn ghế và mã giữ ghế chỉ lưu trong phiên trình duyệt hiện tại. Vui lòng quay lại sơ đồ ghế để chọn và giữ ghế lại.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 sm:flex-row">
            {showtimeId ? (
              <Button asChild className="w-full sm:w-auto">
                <Link to={seatsPath}>
                  <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                  Quay lại sơ đồ ghế
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link to={PATHS.showtimes}>Xem lịch chiếu khác</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-3 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wider text-amber-700 uppercase dark:text-amber-400">
            THANH TOÁN AN TOÀN
          </p>
          <h1 className="text-xl font-bold tracking-tight text-balance text-foreground sm:text-2xl">Xác nhận đặt vé</h1>
        </div>

        {renderStepper(2)}
      </div>

      {isHoldExpired ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
        >
          <div className="flex items-start gap-2">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>Hết thời gian giữ ghế. Nút thanh toán đã bị khóa, vui lòng quay lại sơ đồ ghế để giữ ghế mới.</p>
          </div>
          <Button asChild size="sm">
            <Link to={seatsPath}>Chọn lại ghế</Link>
          </Button>
        </div>
      ) : null}

      {submitError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive dark:text-red-300"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{submitError.message}</p>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <ConcessionSelector
            items={concessionsQuery.data ?? []}
            selectedConcessions={bookingState.concessions}
            onQuantityChange={setConcessionQty}
            isLoading={concessionsQuery.isLoading}
            isError={concessionsQuery.isError}
            errorMessage={sanitizeBookingErrorMessage(concessionsQuery.error?.message, '')}
            onRetry={() => concessionsQuery.refetch()}
            disabled={isHoldExpired || createBookingMutation.isPending}
          />

          <CheckoutContactForm
            formId={FORM_ID}
            syncKey={currentUser?.id ?? 'guest'}
            isCustomer={isCustomer}
            defaultValues={contactDefaults}
            onValuesChange={handleContactValuesChange}
            onSubmit={handleCheckoutSubmit}
            disabled={isHoldExpired || createBookingMutation.isPending}
          />
        </div>

        <div className="lg:col-span-4">
          <BookingSummaryCard
            formId={FORM_ID}
            showtime={showtime}
            selectedSeats={selectedSeats}
            concessions={bookingState.concessions}
            ticketsTotalVnd={estimatedTicketsTotalVnd}
            concessionsTotalVnd={concessionsSubtotalVnd}
            totalAmountVnd={estimatedTotalAmountVnd}
            isPricingReady={isPricingReady}
            isPricingUnavailable={isPricingUnavailable}
            onRetryPricing={() => pricingRulesQuery.refetch()}
            remainingSeconds={remainingSeconds}
            isHoldExpired={isHoldExpired}
            isSubmitting={createBookingMutation.isPending}
            backToSeatsPath={seatsPath}
          />
        </div>
      </div>

      <Dialog
        open={Boolean(pendingCustomer)}
        onOpenChange={(open) => {
          if (!open && !createBookingMutation.isPending) {
            setPendingCustomer(null);
          }
        }}
      >
        <DialogContent className="max-w-md text-center" closeLabel="Đóng hộp thoại xác nhận thanh toán">
          <DialogHeader className="items-center pr-0 text-center">
            <span className="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </span>
            <DialogTitle>Xác nhận thanh toán?</DialogTitle>
            <DialogDescription>
              Hệ thống sẽ tạo giao dịch{' '}
              <strong className="text-foreground tabular-nums">
                {isPricingReady && !isPricingUnavailable
                  ? formatCurrency(estimatedTotalAmountVnd)
                  : 'theo bảng giá rạp'}
              </strong>{' '}
              và gửi vé QR tới <strong className="text-foreground">{pendingCustomer?.email}</strong>.
            </DialogDescription>
          </DialogHeader>
          {isHoldExpired ? (
            <p
              role="alert"
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
            >
              Hết thời gian giữ ghế. Vui lòng đóng hộp thoại này và quay lại sơ đồ ghế để giữ ghế mới.
            </p>
          ) : null}
          <DialogFooter className="grid grid-cols-2 gap-3 pt-2 sm:justify-stretch">
            <Button
              type="button"
              variant="outline"
              disabled={createBookingMutation.isPending}
              onClick={() => setPendingCustomer(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              disabled={createBookingMutation.isPending || isHoldExpired}
              onClick={handleConfirmPayment}
            >
              {createBookingMutation.isPending ? 'Đang xử lý...' : 'Đồng ý thanh toán'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
