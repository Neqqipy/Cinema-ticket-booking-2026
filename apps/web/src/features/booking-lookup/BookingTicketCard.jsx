import { useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Film,
  MapPin,
  Maximize2,
  QrCode,
  ShieldCheck,
  Ticket,
  Trash2,
  UserRound,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { getBookingStatusMeta } from '@/features/booking-lookup/booking-lookup-utils';
import { canShowCancelAction } from '@/features/booking-lookup/cancel-booking-api';
import { CancelBookingDialog } from '@/features/booking-lookup/CancelBookingDialog';
import { useQrDataUrl } from '@/features/booking-lookup/use-qr-data-url';
import { formatCurrency, formatDateTime } from '@/lib/intl';

/**
 * Thẻ hiển thị chi tiết vé điện tử tra cứu được (Issue #40).
 * - Che bớt email và số điện thoại (PII masking từ server).
 * - Vẽ ảnh mã QR (lazy-load `qrcode`) từ `qrPayload` đã ký HMAC khi đơn ở trạng thái `confirmed`.
 */
export function BookingTicketCard({ booking, verifiedEmail, onCancelled }) {
  const [copied, setCopied] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const copyTimerRef = useRef(null);

  const canShowQr = booking?.status === 'confirmed' && Boolean(booking?.qrPayload);
  const canCancel = canShowCancelAction(booking) && Boolean(verifiedEmail);
  const qrDataUrl = useQrDataUrl(canShowQr ? booking.qrPayload : '');

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!booking) return null;

  const statusMeta = getBookingStatusMeta(booking.status);
  const { showtime, customer, tickets = [], concessions = [] } = booking;
  const movie = showtime?.movie;
  const cinema = showtime?.cinema;
  const auditorium = showtime?.auditorium;

  async function handleCopyCode() {
    if (!booking.bookingCode || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(booking.bookingCode);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Bỏ qua nếu trình duyệt chặn quyền clipboard
    }
  }

  return (
    <Card className="overflow-hidden border-border/80 bg-card shadow-sm">
      <CardHeader className="space-y-3 border-b border-border/60 bg-secondary/25">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ticket className="h-5 w-5 text-primary" aria-hidden="true" />
            <CardTitle className="text-lg">Thông tin vé điện tử</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={statusMeta.badgeClassName}>
              {statusMeta.label}
            </Badge>
            {booking.checkedInAt ? (
              <Badge
                variant="outline"
                className="border-sky-600/30 bg-sky-600/15 text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-300"
              >
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Đã soát vé
              </Badge>
            ) : null}
          </div>
        </div>
        <CardDescription>{statusMeta.description}</CardDescription>
      </CardHeader>

      <CardContent className="p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cột trái: Phim + Mã QR (khi confirmed) + Mã đặt chỗ + nút sao chép */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-secondary/30 p-4 sm:p-5 lg:col-span-5">
            <div className="flex items-start gap-3.5">
              {movie?.posterUrl ? (
                <img
                  src={movie.posterUrl}
                  alt={`Poster phim ${movie.title}`}
                  width="64"
                  height="96"
                  className="h-24 w-16 shrink-0 rounded-lg border border-border object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-24 w-16 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground"
                >
                  <Film className="h-6 w-6" />
                </div>
              )}

              <div className="min-w-0 space-y-1.5">
                <h2 className="text-base font-bold leading-snug text-foreground">{movie?.title || 'Suất chiếu'}</h2>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {movie?.ageRating ? (
                    <Badge variant="secondary" className="font-semibold">
                      {movie.ageRating}
                    </Badge>
                  ) : null}
                  {showtime?.format ? <Badge variant="outline">{showtime.format}</Badge> : null}
                  {movie?.durationMinutes ? (
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {movie.durationMinutes} phút
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <Separator />

            <div className="space-y-3 text-center">
              {canShowQr ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Mã QR soát vé
                    </span>
                    <Button type="button" variant="outline" size="sm" onClick={() => setQrModalOpen(true)}>
                      <Maximize2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Phóng to QR
                    </Button>
                  </div>

                  <div className="flex justify-center">
                    {qrDataUrl ? (
                      <img
                        data-testid="lookup-qr-image"
                        src={qrDataUrl}
                        alt={`Mã QR vé điện tử ${booking.bookingCode}`}
                        width="192"
                        height="192"
                        className="h-44 w-44 rounded-xl border border-border bg-white p-2 shadow-xs"
                      />
                    ) : (
                      <div
                        aria-label={`Đang tạo mã QR cho đơn ${booking.bookingCode}`}
                        className="flex h-44 w-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card text-muted-foreground"
                      >
                        <QrCode className="h-10 w-10" aria-hidden="true" />
                        <span className="font-mono text-xs">{booking.bookingCode}</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mã đặt chỗ</p>
              )}

              <div className="rounded-xl border-2 border-dashed border-primary/40 bg-card px-3 py-3">
                <p
                  data-testid="lookup-booking-code"
                  className="break-all font-mono text-lg font-extrabold tracking-wider text-primary sm:text-2xl sm:tracking-widest"
                >
                  {booking.bookingCode}
                </p>
              </div>

              <Button type="button" variant="outline" size="sm" className="w-full" onClick={handleCopyCode}>
                {copied ? (
                  <>
                    <Check className="mr-1.5 h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    Đã sao chép mã đặt chỗ
                  </>
                ) : (
                  <>
                    <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Sao chép mã đặt chỗ
                  </>
                )}
              </Button>

              <p className="text-xs text-muted-foreground" aria-live="polite">
                {canShowQr
                  ? 'Xuất trình mã QR này hoặc đọc mã đặt chỗ cho nhân viên soát vé khi vào rạp.'
                  : 'Mã đặt chỗ hiện chưa thể dùng để vào rạp do đơn không ở trạng thái đã xác nhận.'}
              </p>

              {canCancel ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive dark:text-red-400 dark:hover:text-red-300"
                  onClick={() => setCancelDialogOpen(true)}
                >
                  <Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Hủy vé &amp; Hoàn tiền
                </Button>
              ) : null}
            </div>
          </div>

          {/* Cột phải: Chi tiết suất chiếu, ghế, combo & người đặt vé đã che PII */}
          <div className="space-y-5 lg:col-span-7">
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Chi tiết suất chiếu
              </h3>
              <dl className="space-y-2 text-sm">
                <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-start sm:gap-4">
                  <dt className="inline-flex shrink-0 items-center gap-1.5 text-muted-foreground">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                    Cụm rạp
                  </dt>
                  <dd className="text-left font-medium text-foreground sm:text-right">
                    {cinema?.name}
                    {cinema?.address ? (
                      <span className="block text-xs font-normal text-muted-foreground">{cinema.address}</span>
                    ) : null}
                  </dd>
                </div>

                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Phòng chiếu</dt>
                  <dd className="font-medium text-foreground">{auditorium?.name}</dd>
                </div>

                <div className="flex justify-between gap-4">
                  <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <CalendarClock className="h-4 w-4" aria-hidden="true" />
                    Giờ chiếu
                  </dt>
                  <dd className="font-medium text-foreground">{formatDateTime(showtime?.startsAt)}</dd>
                </div>

                {booking.checkedInAt ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Thời điểm soát vé</dt>
                    <dd className="font-medium text-foreground">{formatDateTime(booking.checkedInAt)}</dd>
                  </div>
                ) : null}
              </dl>
            </div>

            <Separator />

            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Ghế &amp; Combo bắp nước
              </h3>
              <dl className="space-y-2 text-sm">
                <div className="flex flex-col justify-between gap-1.5 sm:flex-row sm:items-start sm:gap-4">
                  <dt className="shrink-0 text-muted-foreground">Ghế ({tickets.length})</dt>
                  <dd className="flex flex-wrap gap-1.5 sm:justify-end">
                    {tickets.map((seat) => (
                      <Badge key={seat.seatId} variant="secondary" className="font-mono font-semibold">
                        {seat.seatCode}
                      </Badge>
                    ))}
                  </dd>
                </div>

                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Tiền vé</dt>
                  <dd className="font-medium text-foreground">{formatCurrency(booking.ticketsTotalVnd)}</dd>
                </div>

                {concessions.length > 0 ? (
                  <>
                    <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-start sm:gap-4">
                      <dt className="shrink-0 text-muted-foreground">Bắp nước</dt>
                      <dd className="space-y-1 text-left font-medium text-foreground sm:text-right">
                        {concessions.map((item) => (
                          <div key={item.concessionId}>
                            {item.quantity} x {item.name} ({formatCurrency(item.lineTotalVnd)})
                          </div>
                        ))}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Tiền bắp nước</dt>
                      <dd className="font-medium text-foreground">{formatCurrency(booking.concessionsTotalVnd)}</dd>
                    </div>
                  </>
                ) : null}

                <div className="flex items-center justify-between border-t border-border pt-2.5 text-base font-bold">
                  <dt className="text-foreground">Tổng thanh toán</dt>
                  <dd className="text-primary tabular-nums dark:text-rose-400">
                    {formatCurrency(booking.totalAmountVnd)}
                  </dd>
                </div>
              </dl>
            </div>

            <Separator />

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                  Người nhận vé
                </h3>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  Email và SĐT đã được che bớt
                </span>
              </div>

              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Họ tên</dt>
                  <dd className="font-medium text-foreground">{customer?.name}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Email</dt>
                  <dd data-testid="lookup-masked-email" className="font-mono text-foreground">
                    {customer?.emailMasked}
                  </dd>
                </div>
                {customer?.phoneMasked ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Số điện thoại</dt>
                    <dd data-testid="lookup-masked-phone" className="font-mono text-foreground">
                      {customer.phoneMasked}
                    </dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Thời điểm đặt</dt>
                  <dd className="text-foreground">{formatDateTime(booking.createdAt)}</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </CardContent>

      {canShowQr ? (
        <Dialog open={qrModalOpen} onOpenChange={setQrModalOpen}>
          <DialogContent className="max-w-sm text-center" closeLabel="Đóng hộp thoại mã QR">
            <DialogHeader className="items-center pr-0 text-center">
              <Badge variant="outline" className={statusMeta.badgeClassName}>
                {statusMeta.label}
              </Badge>
              <DialogTitle>{movie?.title || 'Vé điện tử CineVN'}</DialogTitle>
              {showtime?.startsAt ? (
                <DialogDescription>
                  {formatDateTime(showtime.startsAt)} · {showtime.format}
                </DialogDescription>
              ) : null}
            </DialogHeader>

            <div className="flex flex-col items-center gap-3 py-2">
              <div className="rounded-2xl border-2 border-dashed border-primary/40 bg-white p-4 shadow-xs">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Mã QR phóng to ${booking.bookingCode}`}
                    width="224"
                    height="224"
                    className="h-56 w-56"
                  />
                ) : (
                  <div className="flex h-56 w-56 flex-col items-center justify-center gap-2 text-slate-700">
                    <QrCode className="h-16 w-16" aria-hidden="true" />
                    <span className="font-mono text-sm">{booking.bookingCode}</span>
                  </div>
                )}
              </div>
              <p className="font-mono text-xl font-extrabold tracking-widest text-primary">{booking.bookingCode}</p>
              <p className="text-xs text-muted-foreground">
                Ghế: {tickets.map((seat) => seat.seatCode).join(', ')}
                {concessions.length > 0
                  ? ` · ${concessions.map((item) => `${item.quantity}x ${item.name}`).join(', ')}`
                  : ''}
              </p>
            </div>

            <Button type="button" className="w-full" onClick={() => setQrModalOpen(false)}>
              Đóng mã QR
            </Button>
          </DialogContent>
        </Dialog>
      ) : null}
      {canCancel ? (
        <CancelBookingDialog
          open={cancelDialogOpen}
          onOpenChange={setCancelDialogOpen}
          booking={booking}
          email={verifiedEmail}
          onCancelled={onCancelled}
        />
      ) : null}
    </Card>
  );
}
