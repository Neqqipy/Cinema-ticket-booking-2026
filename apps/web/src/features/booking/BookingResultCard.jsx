import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Maximize2,
  QrCode,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { resolvePaymentCheckoutUrl } from '@/features/booking/checkout-api';
import { apiRequest } from '@/lib/api-client';
import { formatCurrency, formatDateTime } from '@/lib/intl';
import { PATHS } from '@/routes/paths';

const PAYMENT_POLL_INTERVAL_MS = 15000;
const RATE_LIMIT_COOLDOWN_MS = 60000;

/**
 * Màn hình kết quả sau khi tạo đơn đặt vé thành công (`POST /api/v1/bookings` -> 201):
 * - Hiển thị mã đặt chỗ + nút sao chép, mã QR vé điện tử (lazy-load `qrcode`, không nhúng PII).
 * - Hiển thị liên kết chuyển sang cổng thanh toán giả lập kèm checkout token từ Payment Service.
 */
export function BookingResultCard({ booking: initialBooking, showtime, onStartNewBooking }) {
  const [polledBooking, setPolledBooking] = useState(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [pollingPaused, setPollingPaused] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const copyTimerRef = useRef(null);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const booking =
    polledBooking && polledBooking.bookingCode === initialBooking?.bookingCode ? polledBooking : initialBooking;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const paymentUrl = resolvePaymentCheckoutUrl(booking?.payment?.checkoutUrl);
  const bookingCode = booking?.bookingCode ?? '';
  const customerEmail = booking?.customerEmail ?? '';
  const isConfirmed = booking?.status === 'confirmed';
  const isPendingPayment = booking?.status === 'pending_payment';
  const isExpired = booking?.status === 'expired';
  const isCancelled = booking?.status === 'cancelled';
  const isClosed = isExpired || isCancelled;
  const qrContent = isClosed ? '' : isConfirmed ? booking?.qrPayload || bookingCode : paymentUrl || bookingCode;
  const qrTitle = isConfirmed ? 'Vé tham dự' : paymentUrl ? 'Mã QR thanh toán' : 'Mã đặt chỗ tạm thời';

  const checkPaymentStatus = useCallback(
    async ({ silent = false } = {}) => {
      if (!bookingCode || !customerEmail || inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent) {
        setIsCheckingStatus(true);
        setCheckError('');
        setPollingPaused(false);
      }
      try {
        const res = await apiRequest('/bookings/lookup', {
          method: 'POST',
          body: { bookingCode, email: customerEmail },
        });
        if (!mountedRef.current) return;
        setCheckError('');
        const updated = res?.data;
        if (updated?.status && updated.status !== 'pending_payment') {
          setPolledBooking({
            ...initialBooking,
            ...updated,
            qrPayload: updated.qrPayload ?? initialBooking?.qrPayload,
            tickets:
              Array.isArray(updated.tickets) && updated.tickets.length > 0 ? updated.tickets : initialBooking?.tickets,
          });
        }
      } catch (err) {
        if (!mountedRef.current) return;
        if (err?.status === 429) {
          setPollingPaused(true);
        }
        if (!silent) {
          setCheckError('Chưa kiểm tra được trạng thái thanh toán, vui lòng thử lại sau ít phút.');
        }
      } finally {
        inFlightRef.current = false;
        if (!silent && mountedRef.current) setIsCheckingStatus(false);
      }
    },
    [bookingCode, customerEmail, initialBooking],
  );

  // Tự động chạy lại polling sau 60 giây khi bị tạm dừng do 429
  useEffect(() => {
    if (!isPendingPayment || !pollingPaused || !bookingCode || !customerEmail) return undefined;
    const resumeTimer = setTimeout(() => {
      setPollingPaused(false);
      checkPaymentStatus({ silent: true });
    }, RATE_LIMIT_COOLDOWN_MS);
    return () => clearTimeout(resumeTimer);
  }, [isPendingPayment, pollingPaused, bookingCode, customerEmail, checkPaymentStatus]);

  // Tự động polling mỗi 15 giây khi đang chờ thanh toán; gọi lại ngay khi quay lại tab
  useEffect(() => {
    if (!isPendingPayment || !bookingCode || !customerEmail) return undefined;

    const timer = pollingPaused
      ? null
      : setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
          checkPaymentStatus({ silent: true });
        }, PAYMENT_POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !pollingPaused) {
        checkPaymentStatus({ silent: true });
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      if (timer) clearInterval(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [isPendingPayment, pollingPaused, bookingCode, customerEmail, checkPaymentStatus]);

  useEffect(() => {
    let active = true;
    if (!qrContent) {
      return undefined;
    }

    import('qrcode')
      .then((mod) => {
        const qrApi = mod.default ?? mod;
        return qrApi.toDataURL(qrContent, {
          width: 192,
          margin: 1,
          errorCorrectionLevel: 'M',
        });
      })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [qrContent]);

  async function handleCopyCode() {
    if (!bookingCode || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(bookingCode);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  }

  return (
    <Card className="mx-auto max-w-3xl">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {isClosed ? (
            <div className="flex items-center gap-2 text-destructive dark:text-red-400">
              <XCircle className="h-5 w-5" aria-hidden="true" />
              <CardTitle className="text-lg">{isExpired ? 'Đơn đặt vé đã hết hạn' : 'Đơn đặt vé đã bị hủy'}</CardTitle>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <CardTitle className="text-lg">{isConfirmed ? 'Thanh toán thành công' : 'Đã tạo đơn đặt vé'}</CardTitle>
            </div>
          )}
          <Badge variant={isClosed ? 'destructive' : isConfirmed ? 'success' : 'secondary'}>
            {isConfirmed
              ? 'Đã xác nhận'
              : isExpired
                ? 'Đã hết hạn'
                : isCancelled
                  ? 'Đã hủy'
                  : 'Chờ hoàn tất thanh toán'}
          </Badge>
        </div>
        <CardDescription>
          {isConfirmed ? (
            <>
              Giao dịch đã được xác nhận. Vé điện tử kèm mã QR có chữ ký đã sẵn sàng và được gửi tới email{' '}
              <strong className="text-foreground">{booking.customerEmail}</strong>.
            </>
          ) : isExpired ? (
            'Thời hạn thanh toán đã kết thúc và các ghế đã được giải phóng. Vui lòng chọn suất chiếu và đặt vé lại.'
          ) : isCancelled ? (
            'Đơn đặt chỗ này đã bị hủy. Vui lòng đặt vé mới nếu bạn vẫn muốn xem phim.'
          ) : (
            <>
              Vui lòng mở cổng thanh toán để xác nhận giao dịch. Sau khi thanh toán thành công, vé điện tử kèm mã QR có
              chữ ký sẽ được gửi tới email <strong className="text-foreground">{booking.customerEmail}</strong>.
            </>
          )}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-12">
          {isClosed ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-center sm:col-span-5">
              <AlertCircle className="h-10 w-10 text-destructive" aria-hidden="true" />
              <p className="text-sm font-semibold text-foreground">
                {isExpired ? 'Mã thanh toán đã hết hiệu lực' : 'Đơn hàng đã bị hủy'}
              </p>
              <p className="text-xs text-muted-foreground">
                {isExpired
                  ? 'Bạn không thể tiếp tục thanh toán cho đơn này. Hãy quay lại chọn ghế để tạo đơn mới.'
                  : 'Mã QR thanh toán và vé điện tử không còn hiệu lực.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-secondary/30 p-4 sm:col-span-5">
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">{qrTitle}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => setQrModalOpen(true)}>
                  <Maximize2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Phóng to QR
                </Button>
              </div>
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={isConfirmed ? `Mã QR vé điện tử ${bookingCode}` : `${qrTitle} cho đơn ${bookingCode}`}
                  width="192"
                  height="192"
                  className="h-44 w-44 rounded-lg bg-white p-2 shadow-xs"
                />
              ) : (
                <div
                  aria-label={`Mã QR cho đơn ${bookingCode}`}
                  className="flex h-44 w-44 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-card text-muted-foreground"
                >
                  <QrCode className="h-12 w-12" aria-hidden="true" />
                  <span className="font-mono text-xs">{bookingCode}</span>
                </div>
              )}
              <p className="text-center text-xs text-muted-foreground">
                {isConfirmed
                  ? 'Xuất trình mã QR tại cổng soát vé'
                  : 'Vui lòng hoàn tất thanh toán để kích hoạt vé điện tử và nhận mã QR có chữ ký qua email'}
              </p>
            </div>
          )}

          <div className="space-y-3 sm:col-span-7">
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="text-xs text-muted-foreground">Mã đặt chỗ</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span
                  className="font-mono text-xl font-bold tracking-wider text-primary dark:text-rose-400"
                  data-testid="booking-code"
                >
                  {bookingCode}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={handleCopyCode}>
                  {copied ? (
                    <>
                      <Check className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Đã sao chép
                    </>
                  ) : (
                    <>
                      <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Sao chép
                    </>
                  )}
                </Button>
              </div>
            </div>

            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Người nhận vé</dt>
                <dd className="font-medium text-foreground">{booking.customerName}</dd>
              </div>
              {showtime?.startsAt ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Suất chiếu</dt>
                  <dd className="font-medium text-foreground">
                    {formatDateTime(showtime.startsAt)} ({showtime.format})
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Ghế ({booking.tickets?.length ?? 0})</dt>
                <dd className="font-mono font-semibold text-foreground">
                  {(booking.tickets ?? []).map((t) => t.seatCode).join(', ')}
                </dd>
              </div>
              {(booking.concessions ?? []).length > 0 ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Bắp nước</dt>
                  <dd className="text-right font-medium text-foreground">
                    {booking.concessions.map((c) => `${c.name} x${c.quantity}`).join(', ')}
                  </dd>
                </div>
              ) : null}
            </dl>

            <Separator />

            <div className="flex items-center justify-between text-base font-bold">
              <span>Tổng thanh toán</span>
              <span className="text-primary tabular-nums dark:text-rose-400">
                {formatCurrency(booking.totalAmountVnd)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {paymentUrl && isPendingPayment ? (
            <Button asChild className="w-full sm:flex-1">
              <a href={paymentUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
                Mở cổng thanh toán ngay
              </a>
            </Button>
          ) : null}

          {isPendingPayment ? (
            <Button
              type="button"
              variant="outline"
              disabled={isCheckingStatus}
              onClick={() => checkPaymentStatus({ silent: false })}
              className="w-full sm:w-auto"
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${isCheckingStatus ? 'animate-spin' : ''}`} aria-hidden="true" />
              {isCheckingStatus ? 'Đang kiểm tra...' : 'Kiểm tra thanh toán'}
            </Button>
          ) : null}

          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link to={PATHS.bookingLookup}>
              <Search className="mr-2 h-4 w-4" aria-hidden="true" />
              Tra cứu vé
            </Link>
          </Button>

          {onStartNewBooking ? (
            <Button type="button" variant="ghost" className="w-full sm:w-auto" onClick={onStartNewBooking}>
              Đặt vé suất khác
            </Button>
          ) : null}
        </div>

        {checkError ? (
          <p role="alert" className="text-xs font-medium text-destructive dark:text-red-400">
            {checkError}
          </p>
        ) : null}
      </CardContent>

      <Dialog open={qrModalOpen} onOpenChange={setQrModalOpen}>
        <DialogContent className="max-w-sm text-center" closeLabel="Đóng hộp thoại mã QR">
          <DialogHeader className="items-center pr-0 text-center">
            <Badge
              variant="secondary"
              className={
                isClosed
                  ? 'mb-1 border-destructive/40 bg-destructive/15 text-destructive dark:text-red-300'
                  : 'mb-1 border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }
            >
              {booking.status === 'confirmed'
                ? 'Vé hợp lệ'
                : booking.status === 'expired'
                  ? 'Đơn đã hết hạn'
                  : booking.status === 'cancelled'
                    ? 'Đơn đã hủy'
                    : 'Chờ hoàn tất thanh toán'}
            </Badge>
            <DialogTitle>{showtime?.movieTitle || 'Vé điện tử CineVN'}</DialogTitle>
            {showtime?.startsAt ? (
              <DialogDescription>
                {formatDateTime(showtime.startsAt)} · {showtime.format}
              </DialogDescription>
            ) : null}
          </DialogHeader>

          <div className="flex flex-col items-center gap-3 py-2">
            <div className="rounded-2xl border-2 border-dashed border-primary/40 bg-white p-4 shadow-xs">
              {qrContent && qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Mã QR phóng to ${bookingCode}`}
                  width="224"
                  height="224"
                  className="h-56 w-56"
                />
              ) : (
                <div className="flex h-56 w-56 flex-col items-center justify-center gap-2 text-slate-700">
                  <QrCode className="h-16 w-16" aria-hidden="true" />
                  <span className="font-mono text-sm">{bookingCode}</span>
                </div>
              )}
            </div>
            <p className="font-mono text-xl font-extrabold tracking-widest text-primary">{bookingCode}</p>
            <p className="text-xs text-muted-foreground">
              Ghế: {(booking.tickets ?? []).map((t) => t.seatCode).join(', ')}
              {(booking.concessions ?? []).length > 0
                ? ` · ${booking.concessions.map((c) => `${c.quantity}x ${c.name}`).join(', ')}`
                : ''}
            </p>
          </div>

          <Button type="button" className="w-full" onClick={() => setQrModalOpen(false)}>
            Đóng mã QR
          </Button>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
