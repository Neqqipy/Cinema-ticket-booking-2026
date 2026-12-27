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
    <Card className="grid overflow-hidden rounded-2xl p-0 md:grid-cols-[2fr_1fr]">
      <div className="min-w-0 space-y-3 p-5">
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
          <h2 className="text-lg leading-snug font-extrabold text-foreground">
            {showtime.movie.title} ({showtime.movie.ageRating})
          </h2>
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>
              {showtime.cinema.name} · {showtime.auditorium.name}
            </span>
          </p>
        </div>
        <dl className="grid grid-cols-1 gap-3 rounded-xl bg-secondary/50 p-3 sm:grid-cols-3">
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

      <div className="flex flex-col justify-between gap-4 border-t border-dashed border-border bg-secondary/25 p-5 md:border-t-0 md:border-l">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Tổng tiền</p>
          <p className="font-mono text-xl font-bold text-foreground tabular-nums">
            {formatCurrency(booking.totalAmountVnd)}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {isPaid && booking.qrPayload ? (
            <Button
              type="button"
              size="sm"
              className="w-full rounded-lg"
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
              className="w-full rounded-lg border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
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
