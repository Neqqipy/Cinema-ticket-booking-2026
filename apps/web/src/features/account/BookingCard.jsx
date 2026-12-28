import { useState } from 'react';
import { CalendarClock, MapPin, QrCode, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TicketQrDialog } from '@/features/account/TicketQrDialog';
import { canShowCancelAction } from '@/features/booking-lookup/cancel-booking-api';
import { CancelBookingDialog } from '@/features/booking-lookup/CancelBookingDialog';
import { formatCurrency, formatDateTime } from '@/lib/intl';

const STATUS_BADGES = {
  confirmed: { label: 'Đã thanh toán', variant: 'success' },
  pending_payment: { label: 'Chờ thanh toán', variant: 'warning' },
  cancelled: { label: 'Đã hủy', variant: 'secondary' },
  expired: { label: 'Hết hạn', variant: 'secondary' },
};
const CHECKED_IN_BADGE = { label: 'Đã soát vé', variant: 'accent' };

function Detail({ label, children }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-xs font-semibold text-foreground">{children}</dd>
    </div>
  );
}

/** Một đơn trong trang Vé của tôi: thông tin suất chiếu bên trái, số tiền và mã QR bên phải. */
export function BookingCard({ booking, onCancelled }) {
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const { showtime, tickets, concessions } = booking;
  const badge = booking.checkedInAt ? CHECKED_IN_BADGE : (STATUS_BADGES[booking.status] ?? STATUS_BADGES.expired);
  const isPaid = booking.status === 'confirmed';
  const canCancel = canShowCancelAction(booking);

  return (
    <Card className="grid overflow-hidden rounded-xl p-0 md:grid-cols-[1fr_14rem]">
      <div className="flex min-w-0 gap-4 p-4 sm:p-5">
        {showtime.movie.posterUrl ? (
          <img
            src={showtime.movie.posterUrl}
            alt={showtime.movie.title}
            className="hidden h-28 w-[74px] shrink-0 rounded-lg border border-primary/30 object-cover sm:block"
          />
        ) : null}
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-xs text-muted-foreground">#{booking.bookingCode}</p>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono">
                {showtime.format}
              </Badge>
              <Badge variant={badge.variant}>{badge.label}</Badge>
            </div>
          </div>
          <div className="space-y-1">
            <h2 className="text-base leading-snug font-extrabold text-foreground sm:text-lg">
              {showtime.movie.title} ({showtime.movie.ageRating})
            </h2>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>
                {showtime.cinema.name} · {showtime.auditorium.name}
              </span>
            </p>
          </div>
          <dl className="grid grid-cols-1 gap-3 rounded-lg bg-secondary/50 p-3 sm:grid-cols-3">
            <Detail label="Suất chiếu">
              <span className="flex items-center gap-1 font-mono">
                <CalendarClock className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                {formatDateTime(showtime.startsAt)}
              </span>
            </Detail>
            <Detail label="Ghế">
              <span className="font-mono">{tickets.map((ticket) => ticket.seatCode).join(', ') || 'Không có'}</span>
            </Detail>
            <Detail label="Bắp nước">
              {concessions.map((item) => `${item.quantity}x ${item.name}`).join(', ') || 'Không có'}
            </Detail>
          </dl>
        </div>
      </div>

      <div className="flex flex-row items-center justify-between gap-4 border-t border-dashed border-border bg-secondary/25 px-5 py-4 md:flex-col md:justify-center md:border-t-0 md:border-l md:text-center">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-muted-foreground">Tổng tiền</p>
          <p className="font-mono text-xl font-extrabold text-warning tabular-nums sm:text-2xl">
            {formatCurrency(booking.totalAmountVnd)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-2 md:w-full">
          {isPaid && booking.qrPayload ? (
            <Button
              type="button"
              size="sm"
              className="h-9 w-full rounded-lg"
              aria-label={`Xem mã QR vé ${booking.bookingCode}`}
              onClick={() => setIsQrOpen(true)}
            >
              <QrCode className="size-4" aria-hidden="true" />
              <span>Xem mã QR</span>
            </Button>
          ) : null}
          {canCancel ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 w-full rounded-lg border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive dark:text-red-400 dark:hover:text-red-300"
              aria-label={`Hủy vé ${booking.bookingCode}`}
              onClick={() => setIsCancelOpen(true)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              <span>Hủy vé</span>
            </Button>
          ) : null}
        </div>
      </div>
      {isQrOpen ? <TicketQrDialog booking={booking} onClose={() => setIsQrOpen(false)} /> : null}
      {canCancel ? (
        <CancelBookingDialog
          open={isCancelOpen}
          onOpenChange={setIsCancelOpen}
          booking={booking}
          onCancelled={onCancelled}
        />
      ) : null}
    </Card>
  );
}
