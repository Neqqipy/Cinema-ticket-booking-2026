import { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, QrCode, Search } from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { resolvePaymentCheckoutUrl } from '@/features/booking/checkout-api';
import { formatCurrency, formatDateTime } from '@/lib/intl';
import { PATHS } from '@/routes/paths';

/**
 * Màn hình kết quả sau khi tạo đơn đặt vé thành công (`POST /api/v1/bookings` -> 201):
 * - Hiển thị mã đặt chỗ + nút sao chép, mã QR vé điện tử (lazy-load `qrcode`, không nhúng PII).
 * - Hiển thị liên kết chuyển sang cổng thanh toán giả lập kèm checkout token từ Payment Service.
 */
export function BookingResultCard({ booking, showtime, onStartNewBooking }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const paymentUrl = resolvePaymentCheckoutUrl(booking?.payment?.checkoutUrl);
  const bookingCode = booking?.bookingCode ?? '';

  useEffect(() => {
    let active = true;
    if (!bookingCode) return undefined;

    import('qrcode')
      .then((mod) => {
        const qrApi = mod.default ?? mod;
        return qrApi.toDataURL(bookingCode, {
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
  }, [bookingCode]);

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
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            <CardTitle className="text-lg">Đã tạo đơn đặt vé</CardTitle>
          </div>
          <Badge variant="secondary">
            {booking.status === 'confirmed' ? 'Đã xác nhận' : 'Chờ hoàn tất thanh toán'}
          </Badge>
        </div>
        <CardDescription>
          Vui lòng mở cổng thanh toán để xác nhận giao dịch. Sau khi thanh toán thành công, vé điện tử kèm mã QR có chữ
          ký sẽ được gửi tới email <strong className="text-foreground">{booking.customerEmail}</strong>.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-12">
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border bg-secondary/30 p-4 sm:col-span-5">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Mã QR vé điện tử ${bookingCode}`}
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
            <p className="text-center text-xs text-muted-foreground">Mã QR tham chiếu mã đặt chỗ</p>
          </div>

          <div className="space-y-3 sm:col-span-7">
            <div className="rounded-xl border border-border bg-card p-3">
              <p className="text-xs text-muted-foreground">Mã đặt chỗ</p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono text-xl font-bold tracking-wider text-primary" data-testid="booking-code">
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
              <span className="text-primary">{formatCurrency(booking.totalAmountVnd)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          {paymentUrl ? (
            <Button asChild className="w-full sm:flex-1">
              <a href={paymentUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
                Mở cổng thanh toán ngay
              </a>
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
      </CardContent>
    </Card>
  );
}
